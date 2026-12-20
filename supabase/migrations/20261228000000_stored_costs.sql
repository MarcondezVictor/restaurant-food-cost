-- #70, part 1: a closed count keeps its unit costs (modules/inventory/README.md,
-- section 5; ADR 0012, rule 10).
--
-- Closing stores what each item cost. From then on nothing changes by itself:
-- stock_count_cost_changes says what would be different today, and a person
-- stores it. What was there before stays, and can come back.
--
-- No security definer: everything runs with the rights of the person, and
-- nobody has a grant to write a cost. A trigger does, as with base_quantity.

-- ---------------------------------------------------------------------------
-- Table
-- ---------------------------------------------------------------------------

create type public.stock_valuation_kind as enum (
  'closing', -- the first one
  'day', -- the count is of another day: other invoices come into it
  'quantity', -- a quantity changed after closing: the cost of what changed
  'update', -- a person accepted the costs of today
  'recipe' -- a person accepted the recipe of today, for one preparation
);

create table public.stock_valuations (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id),
  count_id uuid not null,
  item_id uuid,
  kind public.stock_valuation_kind not null,
  count_date date not null,
  costs jsonb not null,
  created_at timestamptz not null default clock_timestamp(),
  created_by uuid default auth.uid() references auth.users (id),
  undone_at timestamptz,
  constraint stock_valuations_count_fkey
    foreign key (company_id, count_id) references public.stock_counts (company_id, id),
  constraint stock_valuations_item_fkey
    foreign key (company_id, item_id) references public.items (company_id, id)
);

create index stock_valuations_count_id_created_at_idx
  on public.stock_valuations (count_id, created_at desc);

comment on table public.stock_valuations is
  'The unit costs of a closed count at one moment. For each item, the newest one that was not undone is worth.';
comment on column public.stock_valuations.item_id is
  'Asked for by the person: this preparation, with the recipe of today. Empty: the whole count.';
comment on column public.stock_valuations.costs is
  'Written only by a trigger. Item id → unit_cost, status, reason, reason_item_id, the quantity it was calculated for, and the recipe of a preparation: yield and uses in base units, and its own status.';

alter table public.stock_counts
  add column finished_by uuid references auth.users (id);
comment on column public.stock_counts.finished_by is
  'Who closed it. Written only by a trigger. Empty in the counts from before #70.';

revoke all on table public.stock_valuations from public, anon, authenticated, service_role;
grant select on table public.stock_valuations to authenticated;
grant insert (company_id, count_id, item_id) on table public.stock_valuations to authenticated;
grant update (undone_at) on table public.stock_valuations to authenticated;

alter table public.stock_valuations enable row level security;

create policy stock_valuations_select_member
on public.stock_valuations for select to authenticated
using (access.is_member(company_id));

create policy stock_valuations_insert_owner_admin
on public.stock_valuations for insert to authenticated
with check (access.has_role(company_id, 'owner', 'admin'));

create policy stock_valuations_update_owner_admin
on public.stock_valuations for update to authenticated
using (access.has_role(company_id, 'owner', 'admin'))
with check (access.has_role(company_id, 'owner', 'admin'));

-- ---------------------------------------------------------------------------
-- What is stored
-- ---------------------------------------------------------------------------

-- The cost of each item of one count that is worth now. `without` leaves one
-- valuation out: what would be there if it were undone.
create function public.stock_count_kept(count_id uuid, without uuid default null)
returns table (item_id uuid, entry jsonb)
language sql
stable
security invoker
set search_path = ''
as $$
  select distinct on (e.key) e.key::uuid, e.value
  from public.stock_valuations v
  cross join lateral pg_catalog.jsonb_each(v.costs) as e
  where v.count_id = stock_count_kept.count_id and v.undone_at is null
    and v.id is distinct from stock_count_kept.without
  order by e.key, v.created_at desc;
$$;

-- The items whose quantity is not the one their cost was calculated for. The
-- cost depends on it: 100 L on the shelf with 10 L bought is an estimate.
-- `one_item` looks only at that one.
create function public.stock_count_stale(
  count_id uuid,
  without uuid default null,
  one_item uuid default null
)
returns uuid[]
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(array_agg(t.item_id), '{}')
  from public.stock_count_item_totals t
  left join public.stock_count_kept(stock_count_stale.count_id, stock_count_stale.without) k
    on k.item_id = t.item_id
  where t.count_id = stock_count_stale.count_id
    and t.item_id = coalesce(stock_count_stale.one_item, t.item_id)
    and (
      t.base_quantity is distinct from (k.entry ->> 'quantity')::numeric
      or t.base_quantity is not null
        and t.base_quantity_status::text is distinct from k.entry ->> 'quantity_status'
    );
$$;

-- ---------------------------------------------------------------------------
-- Calculating: what is bought
-- ---------------------------------------------------------------------------

-- The same as in #69, and the rest of the line too, so the average cost reads
-- each line once: the access rule runs on every line that is read.
create or replace view public.purchase_line_costs with (security_invoker = true) as
select
  s.line_id, s.company_id, s.purchase_id, s.supplier_item_id, s.net_total,
  s.adds_up, s.extra_share, s.net_total + s.extra_share as cost_total,
  s.invoice_date, s.state, s.in_doubt, s.base_quantity, s.base_quantity_status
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
      i.invoice_date, i.state, i.in_doubt, i.base_quantity, i.base_quantity_status,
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
          p.invoice_date, p.state, pl.in_doubt, pl.base_quantity, pl.base_quantity_status,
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

-- The weighted average cost of one base unit on the day of a count, for the
-- items asked for: item id → unit_cost, status, reason, reason_item_id. The
-- rules are the ones of R24 (ADR 0012, rule 9). It starts from the last count
-- before this one whose stored cost is certain, so the closing value of a
-- period is the opening value of the next. A stored cost that is an estimate,
-- or missing, is calculated again: an old invoice may have the answer by now.
create function public.stock_bought_costs(company_id uuid, count_id uuid, item_ids uuid[])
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
    where p.company_id = company and p.cancelled_at is null and p.invoice_date > first_day;
  else
    select coalesce(array_agg(distinct p.id), '{}') into invoices
    from public.supplier_items i
    join public.purchase_lines l on l.supplier_item_id = i.id
    join public.purchases p on p.id = l.purchase_id
    where i.company_id = company and i.item_id = any (bought)
      and p.cancelled_at is null and l.removed_at is null and p.invoice_date > first_day;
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
      i.item_id, c.invoice_date, c.in_doubt, c.cost_total, c.base_quantity,
      greatest(
        c.base_quantity_status,
        case when c.state = 'checked' then 'real' else 'informed' end::public.data_status
      ) as status
    from public.purchase_line_costs c
    join public.supplier_items i on i.id = c.supplier_item_id
    join starts s on s.id = i.item_id
    where c.purchase_id = any (invoices)
      and c.invoice_date > coalesce(s.count_date, '-infinity')
  ),
  -- What was paid on each day. Free goods say nothing about the price.
  prices as materialized (
    select l.item_id, l.invoice_date, sum(l.cost_total) / sum(l.base_quantity) as unit_cost
    from lines l
    where not l.in_doubt and l.cost_total > 0 and l.base_quantity is not null
    group by l.item_id, l.invoice_date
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
      select l.item_id, l.invoice_date, false, l.base_quantity, null, l.cost_total, l.status, l.in_doubt
      from lines l where l.invoice_date <= count_day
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
          where l.item_id = p.item_id and l.invoice_date > p.count_date
          order by l.invoice_date limit 1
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

-- ---------------------------------------------------------------------------
-- Calculating: what is made in the house
-- ---------------------------------------------------------------------------

-- The recipes of today, of the preparations asked for: item id → yield and
-- uses in base units, with the packages of today (ADR 0012, rule 3), and how
-- certain the recipe itself is. What its ingredients cost is not in it.
create function public.stock_recipes_today(company_id uuid, item_ids uuid[])
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with made as (
    select i.id, r.id as recipe_id, r.yield_quantity, r.yield_status, size.quantity as size, size.status as size_status
    from public.items i
    left join public.recipes r on r.company_id = i.company_id and r.item_id = i.id
    cross join lateral (
      with recursive inner_size (package_id, quantity, status) as (
        select r.yield_package_id, 1::numeric, 'real'::public.data_status
        union all
        select k.of_package_id, s.quantity * k.quantity, greatest(s.status, k.quantity_status)
        from inner_size s
        join public.item_packages k on k.id = s.package_id
      )
      select s.quantity, s.status from inner_size s where s.package_id is null
    ) as size
    where i.company_id = stock_recipes_today.company_id
      and i.id = any (stock_recipes_today.item_ids) and i.kind = 'prepared'
  ),
  ingredients as (
    select
      m.id, l.position, l.item_id, l.quantity, l.quantity_status,
      -- Weighed before cleaning, the loss is already in the yield (rule 2).
      case when l.before_cleaning then 0 else i.loss_percent end as loss_percent,
      case when l.before_cleaning then 'real' else i.loss_status end::public.data_status as loss_status
    from made m
    join public.recipe_lines l on l.recipe_id = m.recipe_id and l.removed_at is null
    join public.items i on i.id = l.item_id
  ),
  -- Everything the recipe depends on, each with its status. One that is
  -- missing leaves no cost, never a smaller one.
  inputs (id, position, status, reason, reason_item_id) as (
    select m.id, 0, 'missing'::public.data_status, 'no_recipe'::public.stock_value_reason, m.id
    from made m where not exists (select 1 from ingredients g where g.id = m.id)
    union all
    select m.id, 0, coalesce(m.yield_status, 'missing'),
      case coalesce(m.yield_status, 'missing')
        when 'missing' then 'no_yield' when 'simulated' then 'guess' end::public.stock_value_reason,
      m.id
    from made m
    union all
    select m.id, 0, m.size_status,
      case m.size_status
        when 'missing' then 'yield_size' when 'simulated' then 'guess' end::public.stock_value_reason,
      m.id
    from made m
    union all
    select g.id, g.position, g.quantity_status,
      case g.quantity_status
        when 'missing' then 'recipe_quantity' when 'simulated' then 'guess' end::public.stock_value_reason,
      g.id
    from ingredients g
    union all
    select g.id, g.position, g.loss_status,
      case g.loss_status
        when 'missing' then 'loss' when 'simulated' then 'guess' end::public.stock_value_reason,
      g.item_id
    from ingredients g
  ),
  weakest as (
    select distinct on (n.id) n.id, n.status, n.reason, n.reason_item_id
    from inputs n
    order by n.id, n.status desc, n.reason, n.position, n.reason_item_id
  )
  select coalesce(jsonb_object_agg(m.id, jsonb_build_object(
    'status', w.status, 'reason', w.reason,
    'reason_item_id', case when w.reason is not null then w.reason_item_id end,
    'yield', m.yield_quantity * m.size,
    'uses', (
      select coalesce(jsonb_agg(
        jsonb_build_object('item_id', g.item_id, 'quantity', g.quantity, 'loss_percent', g.loss_percent)
        order by g.position, g.item_id
      ), '[]')
      from ingredients g where g.id = m.id
    )
  )), '{}')
  from made m
  join weakest w on w.id = m.id;
$$;

-- Adds to `costs` the preparations of `recipes`: the ones whose ingredients are
-- all known, until there are none left.
create function public.stock_made_costs(costs jsonb, recipes jsonb)
returns jsonb
language plpgsql
immutable
security invoker
set search_path = ''
as $$
declare
  known jsonb := costs;
  made jsonb;
begin
  loop
    with ready as (
      select r.key as id, r.value as recipe
      from jsonb_each(recipes) as r
      where not known ? r.key and not exists (
        select 1 from jsonb_array_elements(r.value -> 'uses') as u
        where not known ? (u.value ->> 'item_id')
      )
    ),
    uses as (
      select
        ready.id, u.position, known -> (u.value ->> 'item_id') as cost,
        (u.value ->> 'quantity')::numeric as quantity,
        (u.value ->> 'loss_percent')::numeric as loss_percent
      from ready
      cross join lateral jsonb_array_elements(ready.recipe -> 'uses') with ordinality as u (value, position)
    ),
    inputs as (
      select ready.id, 0 as position, ready.recipe as input from ready
      union all
      select uses.id, uses.position, uses.cost from uses
    ),
    weakest as (
      select distinct on (n.id)
        n.id, n.input ->> 'status' as status, n.input -> 'reason' as reason,
        n.input -> 'reason_item_id' as reason_item_id
      from inputs n
      order by n.id, (n.input ->> 'status')::public.data_status desc,
        (n.input ->> 'reason')::public.stock_value_reason, n.position
    ),
    batches as (
      select uses.id,
        sum(uses.quantity * (uses.cost ->> 'unit_cost')::numeric * 100 / (100 - uses.loss_percent)) as cost
      from uses
      group by uses.id
    )
    select jsonb_object_agg(w.id, jsonb_build_object(
      'unit_cost', case when w.status <> 'missing'
        then round(b.cost / (ready.recipe ->> 'yield')::numeric, 20) end,
      'status', w.status, 'reason', w.reason, 'reason_item_id', w.reason_item_id
    ))
    into made
    from weakest w
    join ready on ready.id = w.id
    left join batches b on b.id = w.id;

    exit when made is null;
    known := known || made;
  end loop;

  -- The database refuses a recipe inside itself, but a stored recipe and one of
  -- today may still meet in a circle. No cost, and never out of the list.
  select jsonb_object_agg(r.key, jsonb_build_object(
    'unit_cost', null, 'status', 'missing', 'reason', 'no_recipe', 'reason_item_id', r.key
  ))
  into made
  from jsonb_each(recipes) as r where not known ? r.key;

  return known || coalesce(made, '{}');
end;
$$;

-- ---------------------------------------------------------------------------
-- Calculating: a whole count
-- ---------------------------------------------------------------------------

-- What would be stored for a count: each item of it and what goes in its
-- recipes, in the form of stock_valuations.costs.
--
-- A preparation keeps the recipe that was stored. The one of today is used only
-- when there is none, or when an answer was missing in it: a recipe changed
-- later may be another recipe, and not a correction.
--
-- renewed: only these get another cost, with everything made of them. The rest
--   stays as stored. Null: everything.
-- remade: these preparations, and what goes in them, use the recipe of today.
create function public.stock_count_calculation(
  company_id uuid,
  count_id uuid,
  renewed uuid[] default null,
  remade uuid[] default '{}'
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
#variable_conflict use_column
declare
  company constant uuid := stock_count_calculation.company_id;
  counted constant uuid := stock_count_calculation.count_id;
  kept jsonb;
  items uuid[];
  recipes jsonb := '{}';
  chosen jsonb;
  next_items uuid[] := remade;
  costs jsonb;
  fresh uuid[];
begin
  select coalesce(jsonb_object_agg(k.item_id, k.entry), '{}') into kept
  from public.stock_count_kept(counted) as k;
  select coalesce(array_agg(t.item_id), '{}') into items
  from public.stock_count_item_totals t
  where t.company_id = company and t.count_id = counted;

  while cardinality(next_items) > 0 loop
    recipes := recipes || public.stock_recipes_today(company, next_items);
    select coalesce(array_agg(distinct (u.value ->> 'item_id')::uuid), '{}') into next_items
    from jsonb_each(recipes) as r
    cross join lateral jsonb_array_elements(r.value -> 'uses') as u
    where not recipes ? (u.value ->> 'item_id')
      and exists (
        select 1 from public.items i
        where i.id = (u.value ->> 'item_id')::uuid and i.kind = 'prepared'
      );
  end loop;

  -- Level by level: the next ones are what goes in these.
  next_items := items;
  loop
    select coalesce(array_agg(i.id), '{}') into next_items
    from public.items i
    where i.company_id = company and i.id = any (next_items) and i.kind = 'prepared'
      and not recipes ? i.id::text;
    exit when cardinality(next_items) = 0;

    select coalesce(jsonb_object_agg(n.id, kept -> n.id::text -> 'recipe'), '{}') into chosen
    from unnest(next_items) as n (id)
    where kept -> n.id::text ? 'recipe'
      and (kept #>> array[n.id::text, 'recipe', 'status'] <> 'missing' or not n.id = any (renewed));
    chosen := chosen || public.stock_recipes_today(
      company, array(select n.id from unnest(next_items) as n (id) where not chosen ? n.id::text)
    );
    recipes := recipes || chosen;
    select coalesce(array_agg(distinct (u.value ->> 'item_id')::uuid), '{}') into next_items
    from jsonb_each(chosen) as r
    cross join lateral jsonb_array_elements(r.value -> 'uses') as u;
  end loop;

  select array(
    select id from unnest(items) as one (id)
    union
    select (u.value ->> 'item_id')::uuid
    from jsonb_each(recipes) as r
    cross join lateral jsonb_array_elements(r.value -> 'uses') as u
  ) into items;

  select coalesce(array_agg(i.id), '{}') into fresh
  from public.items i
  where i.company_id = company and i.id = any (items) and i.kind = 'purchased'
    and (renewed is null or i.id = any (renewed) or not kept ? i.id::text);
  select coalesce(jsonb_object_agg(i.id, kept -> i.id::text), '{}') into costs
  from public.items i
  where i.company_id = company and i.id = any (items) and i.kind = 'purchased'
    and not i.id = any (fresh);
  costs := public.stock_made_costs(
    costs || public.stock_bought_costs(company, counted, fresh), recipes
  );

  return (
    select coalesce(jsonb_object_agg(c.key,
      c.value
      || jsonb_build_object(
        'quantity', t.base_quantity,
        'quantity_status', case when t.base_quantity is not null then t.base_quantity_status end
      )
      || case when recipes ? c.key then jsonb_build_object('recipe', recipes -> c.key) else '{}' end
    ), '{}')
    from jsonb_each(costs) as c
    left join public.stock_count_item_totals t
      on t.count_id = counted and t.item_id = c.key::uuid
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Storing
-- ---------------------------------------------------------------------------

-- One at a time for each company: closing, storing, undoing, cancelling,
-- bringing back and changing the day look at more than one count.
create function public.stock_counts_lock(company_id uuid)
returns void
language sql
volatile
security invoker
set search_path = ''
as $$
  select pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('stock_counts:' || company_id::text, 0)
  );
$$;

-- The person says which count, and at most which preparation. The rest is
-- calculated here. With nothing to change, there is no new row.
create function public.stock_valuations_fill()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  stock_count public.stock_counts%rowtype;
  newest public.stock_valuations%rowtype;
  stale uuid[];
  calculated jsonb;
begin
  perform public.stock_counts_lock(new.company_id);
  -- After the lock: the newest one is the last that was stored.
  new.created_at := pg_catalog.clock_timestamp();
  new.undone_at := null;

  select * into stock_count from public.stock_counts c
  where c.id = new.count_id and c.company_id = new.company_id;
  if stock_count.finished_at is null or stock_count.cancelled_at is not null then
    raise exception using
      errcode = 'check_violation',
      message = 'only a closed count has costs',
      constraint = 'stock_valuations_closed';
  end if;
  new.count_date := stock_count.count_date;

  select * into newest from public.stock_valuations v
  where v.count_id = new.count_id and v.undone_at is null
  order by v.created_at desc limit 1;

  if newest.id is null or newest.count_date <> new.count_date then
    new.kind := case when newest.id is null then 'closing' else 'day' end;
    new.item_id := null;
    new.costs := public.stock_count_calculation(new.company_id, new.count_id);
    return new;
  end if;

  stale := public.stock_count_stale(new.count_id);
  if cardinality(stale) > 0 then
    new.kind := 'quantity';
    new.item_id := null;
    calculated := public.stock_count_calculation(new.company_id, new.count_id, renewed => stale);
  elsif new.item_id is not null then
    new.kind := 'recipe';
    calculated := public.stock_count_calculation(
      new.company_id, new.count_id, renewed => '{}', remade => array[new.item_id]
    );
  else
    new.kind := 'update';
    calculated := public.stock_count_calculation(new.company_id, new.count_id);
  end if;

  select pg_catalog.jsonb_object_agg(c.key, c.value) into new.costs
  from pg_catalog.jsonb_each(calculated) as c
  left join public.stock_count_kept(new.count_id) as k on k.item_id = c.key::uuid
  where c.value is distinct from k.entry;
  return case when new.costs is not null then new end;
end;
$$;

create trigger stock_valuations_fill
before insert on public.stock_valuations
for each row execute function public.stock_valuations_fill();

-- Only the newest one can be undone, never the closing, and only when what was
-- there before is still of this day and of these quantities.
create function public.stock_valuations_undo()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  before public.stock_valuations%rowtype;
  count_day date;
begin
  if old.undone_at is not null then
    new.undone_at := old.undone_at;
    return new;
  end if;
  if new.undone_at is null then
    return new;
  end if;

  perform public.stock_counts_lock(old.company_id);
  new.undone_at := pg_catalog.now();
  select * into before from public.stock_valuations v
  where v.count_id = old.count_id and v.undone_at is null and v.id <> old.id
  order by v.created_at desc limit 1;
  select c.count_date into count_day
  from public.stock_counts c where c.id = old.count_id;
  if before.id is null or before.created_at > old.created_at
    or before.count_date <> count_day
    or cardinality(public.stock_count_stale(old.count_id, without => old.id)) > 0 then
    raise exception using
      errcode = 'check_violation',
      message = 'these costs cannot be undone any more',
      constraint = 'stock_valuations_newest';
  end if;
  return new;
end;
$$;

create trigger stock_valuations_undo
before update on public.stock_valuations
for each row execute function public.stock_valuations_undo();

-- Keeps what is stored up with the count: when it closes, comes back, changes
-- its day, or a quantity of it changes. Back to what it was before, the costs
-- of before come back too.
create function public.stock_counts_store_costs()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  stock_count public.stock_counts%rowtype;
  newest public.stock_valuations%rowtype;
  before public.stock_valuations%rowtype;
  -- Of a line or an amount: the other rows are looked at by their own.
  changed uuid := (pg_catalog.to_jsonb(new) ->> 'item_id')::uuid;
begin
  select c.* into stock_count from public.stock_counts c
  where c.id = case tg_table_name
    when 'stock_counts' then (pg_catalog.to_jsonb(new) ->> 'id')::uuid
    when 'stock_count_lines' then (pg_catalog.to_jsonb(new) ->> 'count_id')::uuid
    else (
      select l.count_id from public.stock_count_lines l
      where l.id = (pg_catalog.to_jsonb(new) ->> 'line_id')::uuid
    )
  end;
  if stock_count.finished_at is null or stock_count.cancelled_at is not null then
    return null;
  end if;

  perform public.stock_counts_lock(stock_count.company_id);
  select * into newest from public.stock_valuations v
  where v.count_id = stock_count.id and v.undone_at is null
  order by v.created_at desc limit 1;
  if newest.id is not null and newest.count_date = stock_count.count_date
    and cardinality(public.stock_count_stale(stock_count.id, one_item => changed)) = 0 then
    return null;
  end if;

  if newest.kind in ('quantity', 'day') then
    select * into before from public.stock_valuations v
    where v.count_id = stock_count.id and v.undone_at is null and v.id <> newest.id
    order by v.created_at desc limit 1;
    if before.count_date = stock_count.count_date
      and cardinality(public.stock_count_stale(stock_count.id, without => newest.id)) = 0 then
      update public.stock_valuations v set undone_at = pg_catalog.now() where v.id = newest.id;
      return null;
    end if;
  end if;

  insert into public.stock_valuations (company_id, count_id)
  values (stock_count.company_id, stock_count.id);
  return null;
end;
$$;

-- "zz": after stock_counts_write_not_counted, which writes the empty lines.
-- Triggers run in the order of their names.
create trigger stock_counts_zz_store_costs
after update of finished_at, cancelled_at, count_date on public.stock_counts
for each row
when (
  (old.finished_at, old.cancelled_at, old.count_date)
    is distinct from (new.finished_at, new.cancelled_at, new.count_date)
)
execute function public.stock_counts_store_costs();

-- At the end of the transaction: a place with 50 answers is stored once.
create constraint trigger stock_count_amounts_store_costs
after insert or update on public.stock_count_amounts
deferrable initially deferred
for each row execute function public.stock_counts_store_costs();
create constraint trigger stock_count_lines_store_costs
after insert or update on public.stock_count_lines
deferrable initially deferred
for each row execute function public.stock_counts_store_costs();

-- ---------------------------------------------------------------------------
-- Until when a count can go away, or be of another day
-- ---------------------------------------------------------------------------

-- The same as in R23, plus who closed it and the limit: a count that a later
-- one started from stays where it is. `detail` is the day of that one.
create or replace function public.stock_counts_stamp()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  first_stored timestamptz;
  later date;
begin
  if old.finished_at is not null and new.finished_at is null then
    raise exception using
      errcode = 'check_violation',
      message = 'a closed count does not open again',
      constraint = 'stock_counts_stays_closed';
  end if;
  if old.finished_at is null and new.finished_at is not null
    and (old.cancelled_at is not null or new.cancelled_at is not null) then
    raise exception using
      errcode = 'check_violation',
      message = 'a cancelled count cannot be closed',
      constraint = 'stock_counts_cancelled_not_closed';
  end if;
  if new.finished_at is not null then
    perform public.stock_counts_lock(new.company_id);
    new.finished_at := coalesce(old.finished_at, pg_catalog.now());
    new.finished_by := case when old.finished_at is null then auth.uid() else old.finished_by end;
  end if;
  if new.cancelled_at is not null then
    new.cancelled_at := coalesce(old.cancelled_at, pg_catalog.now());
  end if;

  if old.finished_at is not null and (
    (old.cancelled_at is null) <> (new.cancelled_at is null)
    or old.count_date <> new.count_date
  ) then
    select coalesce(min(v.created_at), old.finished_at) into first_stored
    from public.stock_valuations v where v.count_id = old.id;
    select min(c.count_date) into later
    from public.stock_counts c
    where c.company_id = old.company_id and c.id <> old.id
      and c.finished_at is not null and c.cancelled_at is null
      and (
        -- It stored a cost after this one closed: this one is inside of it.
        c.count_date > least(old.count_date, new.count_date) and exists (
          select 1 from public.stock_valuations v
          where v.count_id = c.id and v.undone_at is null and v.created_at > first_stored
        )
        -- This one would go to before it, in the middle of a closed period.
        or c.count_date > new.count_date and c.count_date < old.count_date
      );
    if later is not null then
      raise exception using
        errcode = 'check_violation',
        message = 'a later count started from this one',
        detail = later::text,
        constraint = 'stock_counts_used';
    end if;
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Reading
-- ---------------------------------------------------------------------------

-- The same columns as in R24, with the costs that are stored. It starts from
-- the items of the count: one with no cost is missing, never out of the list.
create or replace function public.stock_count_values(company_id uuid, count_id uuid)
returns table (
  item_id uuid,
  item_group public.item_group,
  is_counted boolean,
  base_quantity numeric,
  base_quantity_status public.data_status,
  unit_cost numeric,
  unit_cost_status public.data_status,
  value numeric,
  value_status public.data_status,
  reason public.stock_value_reason,
  reason_item_id uuid
)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    t.item_id, i.item_group, t.is_counted, t.base_quantity, t.base_quantity_status,
    c.unit_cost, c.status,
    -- 10 decimals first: a third that was cut at 20 still rounds to its cent.
    case when t.base_quantity = 0 then 0.00
      else round(round(t.base_quantity * c.unit_cost, 10), 2) end,
    case when t.base_quantity = 0 then t.base_quantity_status
      else greatest(t.base_quantity_status, c.status) end,
    why.reason,
    case when why.reason is null then null when why.of_cost then c.reason_item_id else t.item_id end
  from public.stock_counts s
  join public.stock_count_item_totals t on t.count_id = s.id
  join public.items i on i.id = t.item_id
  left join public.stock_count_kept(stock_count_values.count_id) as k on k.item_id = t.item_id
  cross join lateral (
    select
      (k.entry ->> 'unit_cost')::numeric as unit_cost,
      coalesce(k.entry ->> 'status', 'missing')::public.data_status as status,
      (k.entry ->> 'reason')::public.stock_value_reason as reason,
      (k.entry ->> 'reason_item_id')::uuid as reason_item_id
  ) as c
  cross join lateral (
    select
      case
        when not t.is_counted then 'not_counted'
        when t.base_quantity is null then 'count_size'
        when t.base_quantity = 0 then null
        when c.reason is not null then c.reason
        when t.base_quantity_status = 'simulated' then 'guess'
      end::public.stock_value_reason as reason,
      t.base_quantity is not null and c.reason is not null as of_cost
  ) as why
  where s.id = stock_count_values.count_id and s.company_id = stock_count_values.company_id
    and s.finished_at is not null and s.cancelled_at is null;
$$;

-- What a person would store today, against what is stored. One row for each item
-- that is different, and one for the whole count (is_total) with how many have
-- another cost or another status, and the total that would be there.
--
-- A row that is not is_changed has the same cost for another reason, or a
-- preparation whose recipe is another one now: today_unit_cost and today_status
-- are the cost with it, at the stored costs of what goes in it.
create function public.stock_count_cost_changes(company_id uuid, count_id uuid)
returns table (
  is_total boolean,
  item_id uuid,
  is_changed boolean,
  changed bigint,
  unit_cost numeric,
  unit_cost_status public.data_status,
  value numeric,
  value_status public.data_status,
  known_value numeric,
  reason public.stock_value_reason,
  reason_item_id uuid,
  today_unit_cost numeric,
  today_status public.data_status
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
#variable_conflict use_column
declare
  company constant uuid := stock_count_cost_changes.company_id;
  counted constant uuid := stock_count_cost_changes.count_id;
  made uuid[];
  now_worth jsonb;
  with_today jsonb := '{}';
begin
  if not exists (
    select 1 from public.stock_counts c
    where c.id = counted and c.company_id = company
      and c.finished_at is not null and c.cancelled_at is null
  ) then
    return;
  end if;

  now_worth := public.stock_count_calculation(company, counted);
  select coalesce(array_agg(t.item_id), '{}') into made
  from public.stock_count_item_totals t
  join public.items i on i.id = t.item_id
  where t.count_id = counted and i.kind = 'prepared';
  if cardinality(made) > 0 then
    with_today := public.stock_count_calculation(company, counted, renewed => '{}', remade => made);
  end if;

  return query
  with one as (
    select
      t.item_id, t.base_quantity, t.base_quantity_status,
      (n.entry ->> 'unit_cost')::numeric as unit_cost,
      (n.entry ->> 'status')::public.data_status as status,
      (n.entry ->> 'reason')::public.stock_value_reason as reason,
      (n.entry ->> 'reason_item_id')::uuid as reason_item_id,
      ((n.entry -> 'unit_cost', n.entry -> 'status') is distinct from (k.entry -> 'unit_cost', k.entry -> 'status')) as is_changed,
      ((n.entry -> 'reason', n.entry -> 'reason_item_id')
        is distinct from (k.entry -> 'reason', k.entry -> 'reason_item_id')) as has_other_reason,
      -- With an answer missing in the recipe, the one of today is already used.
      case when k.entry #>> '{recipe,status}' <> 'missing'
        and (d.entry -> 'unit_cost', d.entry -> 'status') is distinct from (k.entry -> 'unit_cost', k.entry -> 'status')
        then d.entry end as today
    from public.stock_count_item_totals t
    left join public.stock_count_kept(counted) as k on k.item_id = t.item_id
    cross join lateral (select now_worth -> t.item_id::text as entry) as n
    cross join lateral (select with_today -> t.item_id::text as entry) as d
    where t.count_id = counted
  ),
  worth as (
    select
      one.*,
      case when one.base_quantity = 0 then 0.00
        else round(round(one.base_quantity * one.unit_cost, 10), 2) end as value,
      case when one.base_quantity = 0 then one.base_quantity_status
        else greatest(one.base_quantity_status, one.status) end as value_status
    from one
  )
  select
    true, null::uuid, null::boolean, count(*) filter (where w.is_changed),
    null::numeric, null::public.data_status,
    case when bool_and(w.value is not null) then sum(w.value) end, max(w.value_status),
    coalesce(sum(w.value), 0),
    null::public.stock_value_reason, null::uuid, null::numeric, null::public.data_status
  from worth w
  having count(*) > 0
  union all
  select
    false, w.item_id, w.is_changed, null, w.unit_cost, w.status, w.value, w.value_status, null,
    w.reason, w.reason_item_id,
    (w.today ->> 'unit_cost')::numeric, (w.today ->> 'status')::public.data_status
  from worth w
  where w.is_changed or w.has_other_reason or w.today is not null;
end;
$$;

-- Its calculation is in stock_count_calculation now, and nothing else reads it.
drop function public.stock_count_costs(uuid, uuid);

comment on function public.stock_count_calculation(uuid, uuid, uuid[], uuid[]) is
  'What would be stored for a count today: the unit cost of each item and of what goes in its recipes.';
comment on function public.stock_count_cost_changes(uuid, uuid) is
  'What is different today from the costs a closed count has stored, and the total it would have.';

revoke all on function public.stock_count_kept(uuid, uuid) from public, anon, service_role;
revoke all on function public.stock_count_stale(uuid, uuid, uuid) from public, anon, service_role;
revoke all on function public.stock_bought_costs(uuid, uuid, uuid[]) from public, anon, service_role;
revoke all on function public.stock_recipes_today(uuid, uuid[]) from public, anon, service_role;
revoke all on function public.stock_made_costs(jsonb, jsonb) from public, anon, service_role;
revoke all on function public.stock_count_calculation(uuid, uuid, uuid[], uuid[]) from public, anon, service_role;
revoke all on function public.stock_counts_lock(uuid) from public, anon, service_role;
revoke all on function public.stock_count_cost_changes(uuid, uuid) from public, anon, service_role;
grant execute on function public.stock_count_kept(uuid, uuid) to authenticated;
grant execute on function public.stock_count_stale(uuid, uuid, uuid) to authenticated;
grant execute on function public.stock_bought_costs(uuid, uuid, uuid[]) to authenticated;
grant execute on function public.stock_recipes_today(uuid, uuid[]) to authenticated;
grant execute on function public.stock_made_costs(jsonb, jsonb) to authenticated;
grant execute on function public.stock_count_calculation(uuid, uuid, uuid[], uuid[]) to authenticated;
grant execute on function public.stock_counts_lock(uuid) to authenticated;
grant execute on function public.stock_count_cost_changes(uuid, uuid) to authenticated;
revoke all on function public.stock_valuations_fill() from public, anon, authenticated, service_role;
revoke all on function public.stock_valuations_undo() from public, anon, authenticated, service_role;
revoke all on function public.stock_counts_store_costs() from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- The counts that are already closed, from the oldest to the newest
-- ---------------------------------------------------------------------------

do $$
declare
  closed record;
begin
  for closed in
    select c.company_id, c.id from public.stock_counts c
    where c.finished_at is not null and c.cancelled_at is null
    order by c.company_id, c.count_date
  loop
    insert into public.stock_valuations (company_id, count_id) values (closed.company_id, closed.id);
  end loop;
end;
$$;
