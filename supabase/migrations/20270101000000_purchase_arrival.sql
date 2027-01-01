-- #113, part A: the day the goods arrived puts an invoice in a period
-- (modules/purchases/README.md, section 3).
--
-- The invoice date stays what is written on the paper: the repeated-invoice
-- check, the price history, the last purchase of a recipe and the XML import
-- use it. The stock uses stock_date: the day the goods arrived, or the invoice
-- date when they came that day. Every function that puts a purchase on a day
-- of the stock reads stock_date, straight or through purchase_line_costs.

-- ---------------------------------------------------------------------------
-- The columns
-- ---------------------------------------------------------------------------

-- Empty: the same day as the invoice. More than 31 days away is a typing
-- mistake. The day in the future is refused by the app, with the day of São
-- Paulo, as the invoice date is.
alter table public.purchases
  add column arrival_date date,
  add constraint purchases_arrival_date_check
    check (arrival_date <> invoice_date and arrival_date between invoice_date - 31 and invoice_date + 31);

alter table public.purchases
  add column stock_date date not null generated always as (coalesce(arrival_date, invoice_date)) stored;

comment on column public.purchases.arrival_date is
  'The day the goods arrived, when it is not the invoice date. Empty: the same day.';
comment on column public.purchases.stock_date is
  'The day the invoice counts in the stock. Written only by the database.';

create index purchases_company_id_stock_date_idx
  on public.purchases (company_id, stock_date);

-- Equal to the invoice date is the same day, whoever writes it: a later change
-- of the invoice date must not leave an old arrival behind.
create function public.purchases_same_day_arrival()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.arrival_date := nullif(new.arrival_date, new.invoice_date);
  return new;
end;
$$;

create trigger purchases_same_day_arrival
before insert or update of arrival_date, invoice_date on public.purchases
for each row execute function public.purchases_same_day_arrival();

revoke all on function public.purchases_same_day_arrival() from public, anon, authenticated, service_role;

-- Written as the invoice date is. stock_date is not granted: nobody writes it.
grant insert (arrival_date) on table public.purchases to authenticated;
grant update (arrival_date) on table public.purchases to authenticated;

-- ---------------------------------------------------------------------------
-- Saving: the arrival goes with the rest of the paper
-- ---------------------------------------------------------------------------

create or replace function public.save_purchase(
  company_id uuid,
  draft_id uuid,
  seen_version integer,
  purchase jsonb,
  lines jsonb
)
returns text
language plpgsql
volatile
security invoker
set search_path = ''
as $$
#variable_conflict use_column
declare
  wanted public.purchases%rowtype;
  stored public.purchases%rowtype;
  bought uuid;
begin
  if lines is null or lines in ('null', '[]') then
    raise exception using errcode = 'check_violation', message = 'an invoice has at least one line';
  end if;
  if pg_catalog.jsonb_array_length(lines) > 200 then
    raise exception using errcode = 'check_violation', message = 'too many lines';
  end if;

  wanted := pg_catalog.jsonb_populate_record(null::public.purchases, purchase);
  wanted.freight := coalesce(wanted.freight, 0);
  wanted.charges := coalesce(wanted.charges, 0);
  wanted.discount := coalesce(wanted.discount, 0);
  wanted.repeat_confirmed := coalesce(wanted.repeat_confirmed, false);
  wanted.arrival_date := nullif(wanted.arrival_date, wanted.invoice_date);

  -- The lock of every item, always in the same order and before any row: two
  -- invoices with the same items wait for each other instead of colliding.
  for bought in
    select distinct s.item_id
    from pg_catalog.jsonb_array_elements(lines) as sent
    join public.supplier_items s on s.id = (sent.value ->> 'supplier_item_id')::uuid
    order by s.item_id
  loop
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended('item_packages:' || bought::text, 0)
    );
  end loop;

  if seen_version is null then
    insert into public.purchases (
      id, company_id, supplier_id, invoice_date, arrival_date, number, total,
      freight, charges, discount, state, repeat_confirmed
    )
    values (
      draft_id, save_purchase.company_id, wanted.supplier_id, wanted.invoice_date, wanted.arrival_date,
      wanted.number, wanted.total, wanted.freight, wanted.charges,
      wanted.discount, wanted.state, wanted.repeat_confirmed
    )
    on conflict (id) do nothing;

    if found then
      insert into public.purchase_lines (
        id, company_id, purchase_id, supplier_id, position, supplier_item_id,
        description, quantity, value, discount,
        price_confirmed, quantity_confirmed, in_doubt
      )
      select
        w.id, save_purchase.company_id, draft_id, wanted.supplier_id, sent.ordinality,
        w.supplier_item_id, w.description, w.quantity, w.value, coalesce(w.discount, 0),
        coalesce(w.price_confirmed, false), coalesce(w.quantity_confirmed, false),
        coalesce(w.in_doubt, false)
      from pg_catalog.jsonb_array_elements(lines) with ordinality as sent
      cross join lateral pg_catalog.jsonb_populate_record(null::public.purchase_lines, sent.value) as w;
      return 'created';
    end if;
  end if;

  select * into stored
  from public.purchases p
  where p.id = draft_id and p.company_id = save_purchase.company_id
  for no key update;
  if not found then
    return 'taken';
  end if;

  if stored.cancelled_at is null
    and (
      stored.supplier_id, stored.invoice_date, stored.arrival_date, stored.number, stored.total,
      stored.freight, stored.charges, stored.discount, stored.state, stored.repeat_confirmed
    ) is not distinct from (
      wanted.supplier_id, wanted.invoice_date, wanted.arrival_date, wanted.number, wanted.total,
      wanted.freight, wanted.charges, wanted.discount, wanted.state, wanted.repeat_confirmed
    )
    and not exists (
      with wanted_lines as (
        select
          w.id, sent.ordinality as position, w.supplier_item_id, w.description,
          w.quantity, w.value, coalesce(w.discount, 0) as discount,
          coalesce(w.price_confirmed, false) as price_confirmed,
          coalesce(w.quantity_confirmed, false) as quantity_confirmed,
          coalesce(w.in_doubt, false) as in_doubt
        from pg_catalog.jsonb_array_elements(lines) with ordinality as sent
        cross join lateral pg_catalog.jsonb_populate_record(null::public.purchase_lines, sent.value) as w
      ),
      stored_lines as (
        select
          l.id, l.position::bigint, l.supplier_item_id, l.description,
          l.quantity, l.value, l.discount,
          l.price_confirmed, l.quantity_confirmed, l.in_doubt
        from public.purchase_lines l
        where l.purchase_id = draft_id and l.removed_at is null
      )
      (table wanted_lines except table stored_lines)
      union all
      (table stored_lines except table wanted_lines)
    )
  then
    return 'same';
  end if;

  if seen_version is null then
    return 'different';
  end if;
  if stored.cancelled_at is not null or stored.version <> seen_version then
    return 'conflict';
  end if;

  -- The supplier and the product of a line are part of what it is.
  if stored.supplier_id is distinct from wanted.supplier_id or exists (
    select 1
    from pg_catalog.jsonb_array_elements(lines) as sent
    join public.purchase_lines l
      on l.id = (sent.value ->> 'id')::uuid and l.purchase_id = draft_id
    where l.supplier_item_id is distinct from (sent.value ->> 'supplier_item_id')::uuid
  ) then
    raise exception using
      errcode = 'check_violation',
      message = 'the supplier and the product of a line cannot change';
  end if;

  update public.purchases p
  set invoice_date = wanted.invoice_date,
    arrival_date = wanted.arrival_date,
    number = wanted.number,
    total = wanted.total,
    freight = wanted.freight,
    charges = wanted.charges,
    discount = wanted.discount,
    state = wanted.state,
    repeat_confirmed = wanted.repeat_confirmed
  where p.id = draft_id;

  update public.purchase_lines l
  set removed_at = pg_catalog.now()
  where l.purchase_id = draft_id and l.removed_at is null
    and not exists (
      select 1 from pg_catalog.jsonb_array_elements(lines) as sent
      where (sent.value ->> 'id')::uuid = l.id
    );

  -- A line that comes back, as in an undo, keeps the quantity it had.
  update public.purchase_lines l
  set position = sent.ordinality,
    description = w.description,
    value = w.value,
    discount = coalesce(w.discount, 0),
    price_confirmed = coalesce(w.price_confirmed, false),
    quantity_confirmed = coalesce(w.quantity_confirmed, false),
    in_doubt = coalesce(w.in_doubt, false),
    removed_at = null
  from pg_catalog.jsonb_array_elements(lines) with ordinality as sent
  cross join lateral pg_catalog.jsonb_populate_record(null::public.purchase_lines, sent.value) as w
  where l.id = w.id and l.purchase_id = draft_id;

  -- Apart, because writing the quantity calculates it again with the packages
  -- of now: only the ones that changed.
  update public.purchase_lines l
  set quantity = (sent.value ->> 'quantity')::numeric
  from pg_catalog.jsonb_array_elements(lines) as sent
  where l.id = (sent.value ->> 'id')::uuid and l.purchase_id = draft_id
    and l.quantity is distinct from (sent.value ->> 'quantity')::numeric;

  insert into public.purchase_lines (
    id, company_id, purchase_id, supplier_id, position, supplier_item_id,
    description, quantity, value, discount,
    price_confirmed, quantity_confirmed, in_doubt
  )
  select
    w.id, save_purchase.company_id, draft_id, stored.supplier_id, sent.ordinality,
    w.supplier_item_id, w.description, w.quantity, w.value, coalesce(w.discount, 0),
    coalesce(w.price_confirmed, false), coalesce(w.quantity_confirmed, false),
    coalesce(w.in_doubt, false)
  from pg_catalog.jsonb_array_elements(lines) with ordinality as sent
  cross join lateral pg_catalog.jsonb_populate_record(null::public.purchase_lines, sent.value) as w
  where not exists (
    select 1 from public.purchase_lines l
    where l.id = w.id and l.purchase_id = draft_id
  );

  return 'corrected';
end;
$$;

-- ---------------------------------------------------------------------------
-- The stock reads the day the goods arrived
-- ---------------------------------------------------------------------------

-- The same as before, with stock_date at the end.
create or replace view public.purchase_line_costs with (security_invoker = true) as
select
  s.line_id, s.company_id, s.purchase_id, s.supplier_item_id, s.net_total,
  s.adds_up, s.extra_share, s.net_total + s.extra_share as cost_total,
  s.invoice_date, s.state, s.in_doubt, s.base_quantity, s.base_quantity_status,
  s.stock_date
from (
  select
    r.*,
    r.rounded + case when r.size_order = 1
      then r.extras - sum(r.rounded) over (partition by r.purchase_id)
      else 0 end as extra_share
  from (
    select
      i.line_id, i.company_id, i.purchase_id, i.supplier_item_id, i.net_total,
      i.size_order, i.adds_up,
      i.invoice_date, i.stock_date, i.state, i.in_doubt, i.base_quantity, i.base_quantity_status,
      case when i.is_shared then i.extras else 0 end as extras,
      case when i.is_shared
        then round(i.extras * i.net_total / i.lines_total, 2)
        else 0 end as rounded
    from (
      select
        l.*,
        l.lines_total + l.extras = l.total as adds_up,
        l.lines_total + l.extras = l.total and l.lines_total > 0 as is_shared
      from (
        select
          pl.id as line_id, pl.company_id, pl.purchase_id, pl.supplier_item_id,
          pl.net_total, p.total, p.freight + p.charges - p.discount as extras,
          p.invoice_date, p.stock_date, p.state, pl.in_doubt, pl.base_quantity, pl.base_quantity_status,
          sum(pl.net_total) over (partition by pl.purchase_id) as lines_total,
          row_number() over (
            partition by pl.purchase_id order by pl.net_total desc, pl.position, pl.id
          ) as size_order
        from public.purchase_lines pl
        join public.purchases p on p.id = pl.purchase_id
        where pl.removed_at is null and p.cancelled_at is null
      ) as l
    ) as i
  ) as r
) as s;

comment on column public.purchase_line_costs.stock_date is
  'The day the line counts in the stock: the arrival, or the invoice date.';

-- The weighted average cost: the invoices since the last certain count, and
-- each purchase in the count of the day it arrived.
create or replace function public.stock_bought_costs(company_id uuid, count_id uuid, item_ids uuid[])
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
#variable_conflict use_column
declare
  company constant uuid := stock_bought_costs.company_id;
  counted constant uuid := stock_bought_costs.count_id;
  bought constant uuid[] := stock_bought_costs.item_ids;
  count_day date;
  -- What each closed count before this one had, from the last certain one on:
  -- one array for each column.
  h_items uuid[];
  h_days date[];
  h_quantities numeric[];
  h_quantity_statuses public.data_status[];
  h_costs numeric[];
  h_statuses public.data_status[];
  h_starts boolean[];
  first_day date;
  invoices uuid[];
  costs jsonb;
begin
  select c.count_date into count_day from public.stock_counts c where c.id = counted;

  with had as (
    select
      k.item_id, c.count_date,
      (k.entry ->> 'quantity')::numeric as quantity,
      (k.entry ->> 'quantity_status')::public.data_status as quantity_status,
      (k.entry ->> 'unit_cost')::numeric as unit_cost,
      (k.entry ->> 'status')::public.data_status as status
    from public.stock_counts c
    cross join lateral public.stock_count_kept(c.id) as k
    where c.company_id = company and c.count_date < count_day
      and c.finished_at is not null and c.cancelled_at is null
      and k.item_id = any (bought) and k.entry ->> 'quantity' is not null
  ),
  certain as (
    select h.item_id, max(h.count_date) as count_date
    from had h where h.status in ('real', 'informed')
    group by h.item_id
  )
  select
    array_agg(h.item_id), array_agg(h.count_date), array_agg(h.quantity),
    array_agg(h.quantity_status), array_agg(h.unit_cost), array_agg(h.status),
    array_agg(h.count_date is not distinct from s.count_date)
  into h_items, h_days, h_quantities, h_quantity_statuses, h_costs, h_statuses, h_starts
  from had h
  left join certain s on s.item_id = h.item_id
  where h.count_date >= coalesce(s.count_date, '-infinity');

  -- Only the invoices since then are shared out: every one is slow.
  select case when count(*) filter (where e.is_start) = cardinality(bought)
    then min(e.count_date) else '-infinity' end
  into first_day
  from unnest(h_days, h_starts) as e (count_date, is_start);
  if cardinality(bought) > 20 then
    select coalesce(array_agg(p.id), '{}') into invoices
    from public.purchases p
    where p.company_id = company and p.cancelled_at is null and p.stock_date > first_day;
  else
    select coalesce(array_agg(distinct p.id), '{}') into invoices
    from public.supplier_items i
    join public.purchase_lines l on l.supplier_item_id = i.id
    join public.purchases p on p.id = l.purchase_id
    where i.company_id = company and i.item_id = any (bought)
      and p.cancelled_at is null and l.removed_at is null and p.stock_date > first_day;
  end if;

  with recursive had as materialized (
    select e.*
    from unnest(h_items, h_days, h_quantities, h_quantity_statuses, h_costs, h_statuses, h_starts)
      as e (item_id, count_date, quantity, quantity_status, unit_cost, status, is_start)
  ),
  starts as (
    select b.id, h.count_date, coalesce(h.quantity, 0) as quantity, h.quantity_status, h.unit_cost, h.status
    from unnest(bought) as b (id)
    left join had h on h.item_id = b.id and h.is_start
  ),
  lines as materialized (
    select
      i.item_id, c.stock_date, c.in_doubt, c.cost_total, c.base_quantity,
      greatest(
        c.base_quantity_status,
        case when c.state = 'checked' then 'real' else 'informed' end::public.data_status
      ) as status
    from public.purchase_line_costs c
    join public.supplier_items i on i.id = c.supplier_item_id
    join starts s on s.id = i.item_id
    where c.purchase_id = any (invoices)
      and c.stock_date > coalesce(s.count_date, '-infinity')
  ),
  -- What was paid on each day. Free goods say nothing about the price.
  prices as materialized (
    select l.item_id, l.stock_date, sum(l.cost_total) / sum(l.base_quantity) as unit_cost
    from lines l
    where not l.in_doubt and l.cost_total > 0 and l.base_quantity is not null
    group by l.item_id, l.stock_date
  ),
  points as (
    select h.item_id, h.count_date, h.quantity as base_quantity, h.quantity_status as base_quantity_status
    from had h where not h.is_start
    union all
    select s.id, count_day, t.base_quantity, t.base_quantity_status
    from starts s
    left join public.stock_count_item_totals t on t.count_id = counted and t.item_id = s.id
  ),
  -- Each purchase belongs to the first count on its day or after it. Counting
  -- the counts before it does that in one pass.
  events as (
    select
      e.*,
      count(*) filter (where e.is_count) over (
        partition by e.item_id order by e.day, e.is_count
        rows between unbounded preceding and 1 preceding
      ) + 1 as n
    from (
      select p.item_id, p.count_date as day, true as is_count, p.base_quantity, p.base_quantity_status,
        null::numeric as cost_total, null::public.data_status as status, null::boolean as in_doubt
      from points p
      union all
      select l.item_id, l.stock_date, false, l.base_quantity, null, l.cost_total, l.status, l.in_doubt
      from lines l where l.stock_date <= count_day
    ) as e
  ),
  -- Each count with the purchases since the one before it. A line in doubt is
  -- left out of the numbers, and says so.
  periods as (
    select
      e.item_id, e.n,
      max(e.day) filter (where e.is_count) as count_date,
      max(e.base_quantity) filter (where e.is_count) as base_quantity,
      max(e.base_quantity_status) filter (where e.is_count) as base_quantity_status,
      coalesce(sum(e.cost_total) filter (where not e.in_doubt), 0) as paid,
      coalesce(sum(e.base_quantity) filter (where not e.in_doubt), 0) as came,
      max(e.status) filter (where not e.in_doubt) as came_status,
      coalesce(bool_or(e.base_quantity is null) filter (where not e.in_doubt), false) as size_unknown,
      coalesce(bool_or(e.in_doubt), false) as in_doubt
    from events e
    group by e.item_id, e.n
  ),
  -- One row for each item, so the steps below do not read every count again.
  histories as materialized (
    select
      p.item_id, count(*) as counts,
      array_agg(p.count_date order by p.n) as count_date,
      array_agg(p.base_quantity order by p.n) as base_quantity,
      array_agg(p.base_quantity_status order by p.n) as base_quantity_status,
      array_agg(p.paid order by p.n) as paid,
      array_agg(p.came order by p.n) as came,
      array_agg(p.came_status order by p.n) as came_status,
      array_agg(p.size_unknown order by p.n) as size_unknown,
      array_agg(p.in_doubt order by p.n) as in_doubt
    from periods p
    group by p.item_id
  ),
  run (item_id, n, quantity, quantity_status, cost, status, reason) as (
    select
      s.id, 0::bigint, s.quantity, s.quantity_status, s.unit_cost, s.status,
      null::public.stock_value_reason
    from starts s
    union all
    select
      p.item_id, p.n, p.base_quantity, p.base_quantity_status, final.cost, final.status,
      case
        when final.status = 'missing' then least(
          case when p.size_unknown then 'purchase_size' end::public.stock_value_reason,
          case when p.in_doubt then 'in_doubt' end::public.stock_value_reason,
          r.reason,
          'no_purchase'
        )
        when final.status = 'simulated' then least(
          case when p.in_doubt then 'in_doubt' end::public.stock_value_reason,
          case when basis.too_much and known.cost is not null then 'more_than_bought' end::public.stock_value_reason,
          case when known.cost is null then 'later_price' end::public.stock_value_reason,
          case when basis.uses_before then r.reason end,
          'guess'
        )
      end
    from run r
    join histories h on h.item_id = r.item_id and r.n < h.counts
    cross join lateral (
      select
        h.item_id, r.n + 1 as n, h.count_date[r.n + 1] as count_date,
        h.base_quantity[r.n + 1] as base_quantity, h.base_quantity_status[r.n + 1] as base_quantity_status,
        h.paid[r.n + 1] as paid, h.came[r.n + 1] as came, h.came_status[r.n + 1] as came_status,
        h.size_unknown[r.n + 1] as size_unknown, h.in_doubt[r.n + 1] as in_doubt
    ) as p
    cross join lateral (
      select
        r.quantity + p.came as there,
        -- With nothing there and nothing bought, the last known cost stays.
        r.quantity > 0 or p.came = 0 as uses_before,
        -- Also in the first count, where most invoices are missing.
        coalesce(p.base_quantity > r.quantity + p.came, false) as too_much
    ) as basis
    cross join lateral (
      -- 20 decimals at each count, or the digits would only grow.
      select case
        when p.size_unknown then null
        -- Free goods say nothing about the price of what came with no invoice:
        -- the last known cost, or the later price below.
        when basis.too_much and p.paid = 0 and (r.quantity = 0 or r.cost = 0)
          then nullif(r.cost, 0)
        when basis.there = 0 then r.cost
        when r.quantity = 0 then round(p.paid / p.came, 20)
        else round((r.quantity * r.cost + p.paid) / basis.there, 20)
      end as cost
      -- Calculated once for each step, and not at every mention below.
      offset 0
    ) as known
    cross join lateral (
      -- A size that nobody knows has an answer: it is asked for, not estimated.
      select coalesce(known.cost, case
        when not p.size_unknown and r.reason is distinct from 'purchase_size' then (
          select round(l.unit_cost, 20) from prices l
          where l.item_id = p.item_id and l.stock_date > p.count_date
          order by l.stock_date limit 1
        )
      end) as cost
      offset 0
    ) as priced
    cross join lateral (
      select
        priced.cost,
        case
          when priced.cost is null then 'missing'
          when known.cost is null or p.in_doubt or basis.too_much then 'simulated'
          else greatest(
            case when basis.uses_before then r.status end,
            p.came_status,
            -- How much was there matters only when it is mixed with purchases.
            case when r.quantity > 0 and p.came > 0 then r.quantity_status end
          )
        end::public.data_status as status
    ) as final
  )
  select coalesce(
    jsonb_object_agg(r.item_id, jsonb_build_object(
      'unit_cost', r.cost, 'status', r.status, 'reason', r.reason,
      'reason_item_id', case when r.reason is not null then r.item_id end
    )),
    '{}'
  )
  into costs
  from (select distinct on (run.item_id) run.* from run order by run.item_id, run.n desc) as r;

  return costs;
end;
$$;

-- What came in between two counts, for the usage of #73.
create or replace function public.stock_count_period(company_id uuid, count_id uuid)
returns table (
  opening_id uuid,
  opening_date date,
  closing_date date,
  item_id uuid,
  opening_quantity numeric,
  bought_quantity numeric,
  closing_quantity numeric,
  used_quantity numeric,
  used_status public.data_status,
  unit_cost numeric,
  value numeric,
  value_status public.data_status,
  reason public.stock_value_reason,
  reason_item_id uuid
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
#variable_conflict use_column
declare
  company constant uuid := stock_count_period.company_id;
  closing constant uuid := stock_count_period.count_id;
  closing_day date;
  opening uuid;
  opening_day date;
  invoices uuid[];
begin
  select c.count_date into closing_day
  from public.stock_counts c
  where c.id = closing and c.company_id = company
    and c.finished_at is not null and c.cancelled_at is null;
  if not found then
    return;
  end if;

  select c.id, c.count_date into opening, opening_day
  from public.stock_counts c
  where c.company_id = company and c.count_date < closing_day
    and c.finished_at is not null and c.cancelled_at is null
  order by c.count_date desc
  limit 1;
  if not found then
    return;
  end if;

  -- An invoice on the day of a count came before it (R23). Only these invoices
  -- are shared out: every one is slow.
  select coalesce(array_agg(p.id), '{}') into invoices
  from public.purchases p
  where p.company_id = company and p.cancelled_at is null
    and p.stock_date > opening_day and p.stock_date <= closing_day;

  return query
  with bought as (
    -- A line in doubt did come in: it counts, and makes the result an estimate.
    select
      s.item_id,
      sum(c.base_quantity) as quantity,
      bool_or(c.base_quantity is null) as size_unknown,
      bool_or(c.in_doubt) as in_doubt,
      max(greatest(
        c.base_quantity_status,
        case when c.state = 'checked' then 'real' else 'informed' end::public.data_status
      )) as status
    from public.purchase_line_costs c
    join public.supplier_items s on s.id = c.supplier_item_id
    where c.purchase_id = any (invoices)
    group by s.item_id
  ),
  inside as (
    select t.item_id from public.stock_count_item_totals t
    where t.count_id in (opening, closing)
    union
    select b.item_id from bought b
  ),
  one as (
    select
      n.item_id, i.kind,
      o.base_quantity as opening_quantity, o.base_quantity_status as opening_status,
      -- One size not known: empty, never the smaller sum of the others.
      case when not coalesce(b.size_unknown, false) then coalesce(b.quantity, 0) end as bought_quantity,
      b.status as bought_status,
      coalesce(b.in_doubt, false) as in_doubt,
      t.base_quantity as closing_quantity, t.base_quantity_status as closing_status,
      (k.entry ->> 'unit_cost')::numeric as unit_cost,
      coalesce(k.entry ->> 'status', 'missing')::public.data_status as cost_status,
      (k.entry ->> 'reason')::public.stock_value_reason as cost_reason,
      (k.entry ->> 'reason_item_id')::uuid as cost_reason_item_id,
      case
        when not coalesce(o.is_counted, false) or not coalesce(t.is_counted, false) then 'not_counted'
        when o.base_quantity is null or t.base_quantity is null then 'count_size'
        when coalesce(b.size_unknown, false) then 'purchase_size'
      end::public.stock_value_reason as no_quantity
    from inside n
    join public.items i on i.id = n.item_id
    left join public.stock_count_item_totals o on o.count_id = opening and o.item_id = n.item_id
    left join public.stock_count_item_totals t on t.count_id = closing and t.item_id = n.item_id
    left join bought b on b.item_id = n.item_id
    left join public.stock_count_kept(closing) k on k.item_id = n.item_id
  ),
  used as (
    select
      one.*,
      u.quantity as used_quantity,
      -- More on the shelf than could be there: an invoice is missing, or a count
      -- is wrong. A preparation is made in the house, so more of it is normal.
      coalesce(one.kind = 'purchased' and u.quantity < 0, false) as too_much,
      coalesce(one.opening_status = 'simulated' or one.closing_status = 'simulated'
        or one.bought_status = 'simulated', false) as guessed
    from one
    cross join lateral (
      select case when one.no_quantity is null
        then one.opening_quantity + one.bought_quantity - one.closing_quantity end as quantity
    ) as u
  ),
  statuses as (
    select
      used.*,
      s.quantity_status,
      case
        when s.quantity_status = 'missing' then 'missing'
        when used.used_quantity = 0 then s.quantity_status
        else greatest(s.quantity_status, used.cost_status)
      end::public.data_status as value_status
    from used
    cross join lateral (
      select case when used.no_quantity is not null then 'missing' else greatest(
        used.opening_status, used.closing_status, used.bought_status,
        case when used.in_doubt or used.too_much then 'simulated' end::public.data_status
      ) end::public.data_status as quantity_status
    ) as s
  )
  select
    opening, opening_day, closing_day, s.item_id,
    s.opening_quantity, s.bought_quantity, s.closing_quantity,
    s.used_quantity, s.quantity_status,
    s.unit_cost,
    -- 10 decimals first, as in stock_count_values.
    case
      when s.used_quantity = 0 then 0.00
      else round(round(s.used_quantity * s.unit_cost, 10), 2)
    end,
    s.value_status,
    why.reason, why.reason_item_id
  from statuses s
  -- With several reasons, the first one of stock_value_reason among the
  -- weakest, as in R24.
  left join lateral (
    select r.reason, r.reason_item_id
    from (values
      (s.no_quantity, s.item_id),
      (case when s.value_status = 'missing' and s.no_quantity is null then s.cost_reason end, s.cost_reason_item_id),
      (case when s.value_status = 'simulated' and s.in_doubt then 'in_doubt' end::public.stock_value_reason, s.item_id),
      (case when s.value_status = 'simulated' and s.too_much then 'more_than_bought' end::public.stock_value_reason, s.item_id),
      (case when s.value_status = 'simulated' and s.used_quantity <> 0 and s.cost_status = 'simulated'
        then s.cost_reason end, s.cost_reason_item_id),
      (case when s.value_status = 'simulated' and s.guessed then 'guess' end::public.stock_value_reason, s.item_id)
    ) as r (reason, reason_item_id)
    where r.reason is not null
    order by r.reason
    limit 1
  ) as why on true;
end;
$$;

-- The invoice lines of the period of the food cost (#72).
create or replace function public.food_cost_purchases(company_id uuid, count_id uuid)
returns table (
  line_id uuid,
  item_id uuid,
  cost_total numeric,
  adds_up boolean,
  in_doubt boolean,
  base_quantity numeric,
  state public.purchase_state
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
#variable_conflict use_column
declare
  invoices uuid[];
begin
  -- Only these invoices are shared out: every one is slow.
  select coalesce(array_agg(p.id), '{}') into invoices
  from public.food_cost_days(food_cost_purchases.company_id, food_cost_purchases.count_id) d
  join public.purchases p on p.company_id = food_cost_purchases.company_id
    and p.cancelled_at is null
    and p.stock_date > d.opening_date and p.stock_date <= d.closing_date;

  return query
  select c.line_id, s.item_id, c.cost_total, c.adds_up, c.in_doubt, c.base_quantity, c.state
  from public.purchase_line_costs c
  left join public.supplier_items s on s.id = c.supplier_item_id
  where c.purchase_id = any (invoices);
end;
$$;
