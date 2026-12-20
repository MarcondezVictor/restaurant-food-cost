-- R24: what a closed count is worth, at the weighted average cost
-- (modules/inventory/README.md, section 5; ADR 0012, rules 5, 6 and 9).
--
-- Only functions, all with the rights of the person (security invoker).
-- Everything is calculated when it is read, so an old invoice entered today
-- corrects every count after it.

-- Why a value is an estimate, or is not there. When there are several, the
-- first one of this list is shown.
create type public.stock_value_reason as enum (
  -- No value
  'not_counted', -- the item, or one of its places, was not counted
  'count_size', -- counted in a package of unknown size
  'purchase_size', -- bought in a package, or by a weight, of unknown size
  'in_doubt', -- a purchase has a question with no answer, and is left out.
              -- With another price to use, only an estimate
  'no_purchase', -- never bought
  'no_recipe', -- made in the house, and nobody said of what
  'no_yield',
  'yield_size', -- the yield was said in a package of unknown size
  'recipe_quantity',
  'loss',
  -- An estimate
  'more_than_bought', -- more on the shelf than could be there: an invoice is missing
  'later_price', -- no invoice up to the day: the price of the first one after it
  'guess' -- somebody typed "é um chute"
);

-- ---------------------------------------------------------------------------
-- Average cost
-- ---------------------------------------------------------------------------

-- What one base unit cost on the day of a closed count, before the loss of the
-- item itself: each item of the count, and what goes in its recipes. An open
-- or cancelled count gives no rows.
--
-- reason is there when the status is simulated or missing, and reason_item_id
-- is who has the answer: for a sauce, it may be the milk two recipes below.
create function public.stock_count_costs(company_id uuid, count_id uuid)
returns table (
  item_id uuid,
  unit_cost numeric,
  status public.data_status,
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
  company constant uuid := stock_count_costs.company_id;
  counted constant uuid := stock_count_costs.count_id;
  count_day date;
  needed uuid[];
  -- item id → {unit_cost, status, reason, reason_item_id}
  costs jsonb;
  made jsonb;
begin
  select c.count_date into count_day
  from public.stock_counts c
  where c.id = counted and c.company_id = company
    and c.finished_at is not null and c.cancelled_at is null;
  if not found then
    return;
  end if;

  with recursive inside (id) as (
    select t.item_id from public.stock_count_item_totals t
    where t.company_id = company and t.count_id = counted
    union
    select l.item_id
    from inside i
    join public.recipes r on r.company_id = company and r.item_id = i.id
    join public.recipe_lines l on l.recipe_id = r.id and l.removed_at is null
  )
  select array_agg(inside.id) into needed from inside;

  -- What is bought, one closed count after the other. The average of each one:
  -- (what was there × its cost + purchases since then) ÷ everything.
  with recursive bought as (
    select i.id from public.items i
    where i.company_id = company and i.id = any (needed) and i.kind = 'purchased'
  ),
  lines as materialized (
    select
      s.item_id, p.invoice_date, l.in_doubt, c.cost_total, l.base_quantity,
      greatest(
        l.base_quantity_status,
        case when p.state = 'checked' then 'real' else 'informed' end::public.data_status
      ) as status
    from public.purchase_line_costs c
    join public.purchase_lines l on l.id = c.line_id
    join public.purchases p on p.id = c.purchase_id
    join public.supplier_items s on s.id = c.supplier_item_id
    where c.company_id = company and s.item_id in (select b.id from bought b)
  ),
  -- What was paid on each day. Free goods say nothing about the price.
  prices as materialized (
    select
      l.item_id, l.invoice_date,
      sum(l.cost_total) / sum(l.base_quantity) as unit_cost, max(l.status) as status
    from lines l
    where not l.in_doubt and l.cost_total > 0 and l.base_quantity is not null
    group by l.item_id, l.invoice_date
  ),
  -- The counts before this one where the quantity is known, and this one.
  points as (
    select t.item_id, c.count_date, t.base_quantity, t.base_quantity_status
    from public.stock_counts c
    join public.stock_count_item_totals t on t.count_id = c.id
    where c.company_id = company and c.count_date < count_day
      and c.finished_at is not null and c.cancelled_at is null
      and t.base_quantity is not null and t.item_id in (select b.id from bought b)
    union all
    select b.id, count_day, t.base_quantity, t.base_quantity_status
    from bought b
    left join public.stock_count_item_totals t
      on t.count_id = counted and t.item_id = b.id
  ),
  numbered as (
    select
      p.*,
      row_number() over (partition by p.item_id order by p.count_date) as n,
      lag(p.count_date, 1, '-infinity') over (partition by p.item_id order by p.count_date) as since
    from points p
  ),
  -- Each count with the purchases since the one before it. A line in doubt is
  -- left out of the numbers, and says so.
  periods as materialized (
    select
      p.item_id, p.n, p.count_date, p.base_quantity, p.base_quantity_status,
      coalesce(sum(l.cost_total) filter (where not l.in_doubt), 0) as paid,
      coalesce(sum(l.base_quantity) filter (where not l.in_doubt), 0) as came,
      max(l.status) filter (where not l.in_doubt) as came_status,
      coalesce(bool_or(l.base_quantity is null) filter (where not l.in_doubt), false) as size_unknown,
      coalesce(bool_or(l.in_doubt), false) as in_doubt
    from numbered p
    left join lines l
      on l.item_id = p.item_id and l.invoice_date > p.since and l.invoice_date <= p.count_date
    group by p.item_id, p.n, p.count_date, p.base_quantity, p.base_quantity_status
  ),
  run (item_id, n, quantity, quantity_status, cost, status, reason) as (
    select
      b.id, 0::bigint, 0::numeric, null::public.data_status,
      null::numeric, null::public.data_status, null::public.stock_value_reason
    from bought b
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
    join periods p on p.item_id = r.item_id and p.n = r.n + 1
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

  -- What is made in the house: the ones whose ingredients are all known, until
  -- there are none left. The database refuses loops, so it always ends.
  loop
    with ready as (
      select i.id, r.id as recipe_id, r.yield_quantity, r.yield_status, r.yield_package_id
      from public.items i
      left join public.recipes r on r.company_id = company and r.item_id = i.id
      where i.company_id = company and i.id = any (needed) and i.kind = 'prepared'
        and not costs ? i.id::text
        and not exists (
          select 1 from public.recipe_lines l
          where l.recipe_id = r.id and l.removed_at is null and not costs ? l.item_id::text
        )
    ),
    -- In base units, with the packages of today (ADR 0012, rule 3).
    yields as (
      select ready.id, ready.yield_quantity * size.quantity as quantity, ready.yield_status,
        size.status as size_status, ready.recipe_id
      from ready
      cross join lateral (
        with recursive inner_size (package_id, quantity, status) as (
          select ready.yield_package_id, 1::numeric, 'real'::public.data_status
          union all
          select k.of_package_id, s.quantity * k.quantity, greatest(s.status, k.quantity_status)
          from inner_size s
          join public.item_packages k on k.id = s.package_id
        )
        select s.quantity, s.status from inner_size s where s.package_id is null
      ) as size
    ),
    ingredients as (
      select
        ready.id, l.position, l.item_id, l.quantity, l.quantity_status,
        (costs -> l.item_id::text ->> 'unit_cost')::numeric as unit_cost,
        (costs -> l.item_id::text ->> 'status')::public.data_status as status,
        (costs -> l.item_id::text ->> 'reason')::public.stock_value_reason as reason,
        (costs -> l.item_id::text ->> 'reason_item_id')::uuid as reason_item_id,
        -- Weighed before cleaning, the loss is already in the yield (rule 2).
        case when l.before_cleaning then 0 else i.loss_percent end as loss_percent,
        case when l.before_cleaning then 'real' else i.loss_status end as loss_status
      from ready
      join public.recipe_lines l on l.recipe_id = ready.recipe_id and l.removed_at is null
      join public.items i on i.id = l.item_id
    ),
    -- Everything the cost depends on, each with its status. One that is missing
    -- leaves no cost, never a smaller one.
    inputs (id, position, status, reason, reason_item_id) as (
      select y.id, 0, 'missing'::public.data_status, 'no_recipe'::public.stock_value_reason, y.id
      from yields y where not exists (select 1 from ingredients g where g.id = y.id)
      union all
      select y.id, 0, coalesce(y.yield_status, 'missing'),
        case coalesce(y.yield_status, 'missing')
          when 'missing' then 'no_yield' when 'simulated' then 'guess' end::public.stock_value_reason,
        y.id
      from yields y
      union all
      select y.id, 0, y.size_status,
        case y.size_status
          when 'missing' then 'yield_size' when 'simulated' then 'guess' end::public.stock_value_reason,
        y.id
      from yields y
      union all
      select g.id, g.position, g.quantity_status,
        case g.quantity_status
          when 'missing' then 'recipe_quantity' when 'simulated' then 'guess' end::public.stock_value_reason,
        g.id
      from ingredients g
      union all
      select g.id, g.position, g.status, g.reason, g.reason_item_id from ingredients g
      union all
      select g.id, g.position, g.loss_status::public.data_status,
        case g.loss_status::public.data_status
          when 'missing' then 'loss' when 'simulated' then 'guess' end::public.stock_value_reason,
        g.item_id
      from ingredients g
    ),
    weakest as (
      select distinct on (n.id) n.id, n.status, n.reason, n.reason_item_id
      from inputs n
      order by n.id, n.status desc, n.reason, n.position, n.reason_item_id
    ),
    batches as (
      select g.id, sum(g.quantity * g.unit_cost * 100 / (100 - g.loss_percent)) as cost
      from ingredients g
      group by g.id
    )
    select jsonb_object_agg(w.id, jsonb_build_object(
      'unit_cost', case when w.status <> 'missing' then round(b.cost / y.quantity, 20) end,
      'status', w.status,
      'reason', w.reason,
      'reason_item_id', case when w.reason is not null then w.reason_item_id end
    ))
    into made
    from weakest w
    join yields y on y.id = w.id
    left join batches b on b.id = w.id;

    exit when made is null;
    costs := costs || made;
  end loop;

  return query
  select
    one.key::uuid,
    (one.value ->> 'unit_cost')::numeric,
    (one.value ->> 'status')::public.data_status,
    (one.value ->> 'reason')::public.stock_value_reason,
    (one.value ->> 'reason_item_id')::uuid
  from jsonb_each(costs) as one;
end;
$$;

-- ---------------------------------------------------------------------------
-- Value
-- ---------------------------------------------------------------------------

-- One row for each item of a closed count. "Acabou" is worth 0, also when
-- nobody knows the price. The group is the one of today, never a copy (#71).
create function public.stock_count_values(company_id uuid, count_id uuid)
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
  from public.stock_count_costs(stock_count_values.company_id, stock_count_values.count_id) as c
  join public.stock_count_item_totals t
    on t.count_id = stock_count_values.count_id and t.item_id = c.item_id
  join public.items i on i.id = t.item_id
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
  ) as why;
$$;

-- Food, beverage, other and the items with no group (item_group empty), and the
-- total (is_total). Added up here: the API cuts a list at 1,000 rows without
-- saying so.
--
-- value is empty when something in it has no value; known_value is the sum of
-- the rest, to be shown only together with what is out of it.
create function public.stock_count_value_totals(company_id uuid, count_id uuid)
returns table (
  is_total boolean,
  item_group public.item_group,
  value numeric,
  value_status public.data_status,
  known_value numeric,
  items bigint,
  not_counted bigint,
  no_value bigint,
  estimated bigint
)
language sql
stable
security invoker
set search_path = ''
as $$
  with one as materialized (
    select * from public.stock_count_values(stock_count_value_totals.company_id, stock_count_value_totals.count_id)
  )
  select
    grouping(one.item_group) = 1,
    one.item_group,
    case when bool_and(one.value is not null) then sum(one.value) end,
    -- Something with no group may be food or beverage, so neither is certain.
    -- The total has every group in it.
    greatest(
      max(one.value_status),
      case when one.item_group in ('food', 'beverage') and exists (
        select 1 from one as loose where loose.item_group is null and loose.value is distinct from 0
      ) then 'simulated' end::public.data_status
    ),
    coalesce(sum(one.value), 0),
    count(*),
    count(*) filter (where not one.is_counted),
    count(*) filter (where one.is_counted and one.value is null),
    count(*) filter (where one.value_status = 'simulated')
  from one
  group by grouping sets ((one.item_group), ())
  having count(*) > 0;
$$;

comment on function public.stock_count_costs(uuid, uuid) is
  'Weighted average cost of one base unit of each item of a closed count and of what goes in it, on the day of the count.';
comment on function public.stock_count_values(uuid, uuid) is
  'What each item of a closed count is worth, with the reason and the item to answer when it is an estimate or has no value.';
comment on function public.stock_count_value_totals(uuid, uuid) is
  'What a closed count is worth by group and in total.';

revoke all on function public.stock_count_costs(uuid, uuid) from public, anon, service_role;
revoke all on function public.stock_count_values(uuid, uuid) from public, anon, service_role;
revoke all on function public.stock_count_value_totals(uuid, uuid) from public, anon, service_role;
grant execute on function public.stock_count_costs(uuid, uuid) to authenticated;
grant execute on function public.stock_count_values(uuid, uuid) to authenticated;
grant execute on function public.stock_count_value_totals(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- The last purchase
-- ---------------------------------------------------------------------------

-- The same as in #69, except for one thing: a discount of almost the whole
-- invoice can leave a line that had a price with a cost of R$ 0.00. It is free
-- goods then, so the price from before stays. Only an invoice with a discount
-- is looked at: sharing out every invoice to choose the day is slow.
create or replace function public.last_purchases(
  company_id uuid,
  item_ids uuid[],
  until date default 'infinity',
  except_purchase uuid default null
)
returns table (
  item_id uuid,
  purchase_id uuid,
  supplier_id uuid,
  invoice_date date,
  state public.purchase_state,
  net_total numeric,
  cost_total numeric,
  adds_up boolean,
  base_quantity numeric,
  base_quantity_status public.data_status
)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    paid.item_id, paid.purchase_id, paid.supplier_id, paid.invoice_date,
    paid.state, paid.net_total, cost.cost_total, cost.adds_up,
    paid.base_quantity, paid.base_quantity_status
  from (
    select
      s.item_id, l.purchase_id, l.supplier_id, p.invoice_date, p.state,
      l.net_total, l.base_quantity, l.base_quantity_status, l.id,
      rank() over (partition by s.item_id order by p.invoice_date desc) as day
    from public.supplier_items s
    join public.purchase_lines l on l.supplier_item_id = s.id
    join public.purchases p on p.id = l.purchase_id
    where s.company_id = last_purchases.company_id
      and s.item_id = any (last_purchases.item_ids)
      and p.cancelled_at is null and l.removed_at is null and not l.in_doubt
      and l.net_total > 0
      and p.invoice_date <= last_purchases.until
      and p.id is distinct from last_purchases.except_purchase
      and (p.discount = 0 or (
        select c.cost_total from public.purchase_line_costs c
        where c.purchase_id = p.id and c.line_id = l.id
      ) > 0)
  ) as paid
  -- "offset 0" keeps this apart, so only these invoices are shared out, and
  -- not every one of the company.
  cross join lateral (
    select c.cost_total, c.adds_up
    from public.purchase_line_costs c
    where c.purchase_id = paid.purchase_id and c.line_id = paid.id
    offset 0
  ) as cost
  where paid.day = 1
  order by paid.item_id, paid.id;
$$;
