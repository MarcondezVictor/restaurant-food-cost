-- #72: the food cost consumed and sold, in money, between two closed counts
-- (modules/cmv/README.md; docs/unit-cases.md, section 13).
--
-- Consumed = opening stock + purchases − closing stock.
-- Sold = consumed − staff meals − courtesies ± what crossed between the kitchen
-- and the bar.
--
-- Two tables for what a person says, and functions that calculate when they are
-- read. No security definer: everything runs with the rights of the person.

-- ---------------------------------------------------------------------------
-- What left the stock and was not sold
-- ---------------------------------------------------------------------------

create type public.stock_outflow_kind as enum (
  'staff_meal', -- "Comida da equipe": what the people of the house eat and drink
  'courtesy', -- "Cortesia"
  'to_bar', -- "Da cozinha para o bar": from food to beverage
  'to_kitchen' -- "Do bar para a cozinha": from beverage to food
);

-- Either a value at cost, or an ingredient and how much of it left the stock.
-- outflow_date follows the rule of the invoices (R23): on the day of a count,
-- it came before it.
create table public.stock_outflows (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id),
  kind public.stock_outflow_kind not null,
  outflow_date date not null
    check (outflow_date between '2000-01-01' and '2100-01-01'),
  item_group public.item_group,
  value numeric(12, 2) check (value > 0 and value <= 9999999.99),
  item_id uuid,
  base_unit public.base_unit,
  -- The upper limit also refuses NaN, as in R7.
  quantity numeric
    check (quantity > 0 and quantity <= 10000000 and quantity = round(quantity, 6)),
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid() references auth.users (id),
  removed_at timestamptz,
  constraint stock_outflows_value_or_item
    check ((value is null) = (item_id is not null)),
  constraint stock_outflows_quantity_of_item
    check ((item_id is null) = (quantity is null) and (item_id is null) = (base_unit is null)),
  -- An ingredient has its own group, and a transfer says where it comes from.
  constraint stock_outflows_group_of_value
    check ((item_group is not null) = (value is not null and kind in ('staff_meal', 'courtesy'))),
  constraint stock_outflows_food_or_beverage check (item_group <> 'other'),
  -- Same company, and it locks the unit of the item, as in the recipes.
  constraint stock_outflows_item_fkey
    foreign key (company_id, item_id, base_unit)
    references public.items (company_id, id, base_unit)
);

create index stock_outflows_company_id_outflow_date_idx
  on public.stock_outflows (company_id, outflow_date) where removed_at is null;

comment on table public.stock_outflows is
  'What left the stock and was not sold: staff meals, courtesies, and what crossed between the kitchen and the bar.';
comment on column public.stock_outflows.value is
  'What it cost the house, never the price of the menu. Empty when an ingredient was said.';
comment on column public.stock_outflows.quantity is
  'How much left the stock, before cleaning, in the unit of the item.';

-- An ingredient with no group, or that is neither food nor beverage, is not in
-- the food cost. And a transfer leaves the group the ingredient has.
create function public.stock_outflows_check_group()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  own public.item_group;
begin
  select i.item_group into own from public.items i
  where i.id = new.item_id and i.company_id = new.company_id;
  -- Not found: the foreign key, or the access rule, refuses it.
  if not found then
    return new;
  end if;
  if own is null or own = 'other' then
    raise exception using
      errcode = 'check_violation',
      message = 'only food or beverage leaves the food cost',
      constraint = 'stock_outflows_item_group';
  end if;
  if (new.kind = 'to_bar' and own = 'beverage') or (new.kind = 'to_kitchen' and own = 'food') then
    raise exception using
      errcode = 'check_violation',
      message = 'the ingredient is already of the group it goes to',
      constraint = 'stock_outflows_direction';
  end if;
  return new;
end;
$$;

create trigger stock_outflows_check_group
before insert on public.stock_outflows
for each row when (new.item_id is not null)
execute function public.stock_outflows_check_group();

-- Taking out stamps the real time; empty brings it back.
create function public.stock_outflows_stamp_removed_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.removed_at is not null then
    new.removed_at := coalesce(old.removed_at, pg_catalog.now());
  end if;
  return new;
end;
$$;

create trigger stock_outflows_stamp_removed_at
before update of removed_at on public.stock_outflows
for each row execute function public.stock_outflows_stamp_removed_at();

-- ---------------------------------------------------------------------------
-- "É só isso", or "Não teve nada"
-- ---------------------------------------------------------------------------

-- A person said that everything of the period that ends in this count was
-- entered. The answer is worth only while the period has the same two days: a
-- count cancelled, or of another day, changes them.
create table public.stock_outflow_confirmations (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id),
  count_id uuid not null,
  opening_date date not null,
  closing_date date not null,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid() references auth.users (id),
  undone_at timestamptz,
  constraint stock_outflow_confirmations_count_fkey
    foreign key (company_id, count_id) references public.stock_counts (company_id, id)
);

-- Two phones may answer together: one answer for each count.
create unique index stock_outflow_confirmations_active_key
  on public.stock_outflow_confirmations (count_id) where undone_at is null;

comment on table public.stock_outflow_confirmations is
  'A person said that every staff meal, courtesy and transfer of a period was entered.';
comment on column public.stock_outflow_confirmations.opening_date is
  'With closing_date, the period it was said about. Written only by a trigger.';

-- ---------------------------------------------------------------------------
-- The period
-- ---------------------------------------------------------------------------

-- From the closed count before this one, by day, to this one, as in
-- stock_count_period. The first count, an open one and a cancelled one have none.
create function public.food_cost_days(company_id uuid, count_id uuid)
returns table (opening_id uuid, opening_date date, closing_date date)
language sql
stable
security invoker
set search_path = ''
as $$
  select o.id, o.count_date, c.count_date
  from public.stock_counts c
  join lateral (
    select b.id, b.count_date
    from public.stock_counts b
    where b.company_id = c.company_id and b.count_date < c.count_date
      and b.finished_at is not null and b.cancelled_at is null
    order by b.count_date desc
    limit 1
  ) as o on true
  where c.id = food_cost_days.count_id and c.company_id = food_cost_days.company_id
    and c.finished_at is not null and c.cancelled_at is null;
$$;

create function public.stock_outflow_confirmations_fill()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  -- Cancelling a count or changing its day takes the same lock.
  perform public.stock_counts_lock(new.company_id);
  select d.opening_date, d.closing_date into new.opening_date, new.closing_date
  from public.food_cost_days(new.company_id, new.count_id) as d;
  if not found then
    raise exception using
      errcode = 'check_violation',
      message = 'only a period between two closed counts has an answer',
      constraint = 'stock_outflow_confirmations_period';
  end if;

  -- An answer about other days gives its place to this one.
  update public.stock_outflow_confirmations a set undone_at = pg_catalog.now()
  where a.count_id = new.count_id and a.undone_at is null
    and (a.opening_date, a.closing_date) is distinct from (new.opening_date, new.closing_date);
  return new;
end;
$$;

create trigger stock_outflow_confirmations_fill
before insert on public.stock_outflow_confirmations
for each row execute function public.stock_outflow_confirmations_fill();

-- Undone, it stays undone: a new answer is a new row.
create function public.stock_outflow_confirmations_undo()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.undone_at := coalesce(old.undone_at, case when new.undone_at is not null then pg_catalog.now() end);
  return new;
end;
$$;

create trigger stock_outflow_confirmations_undo
before update on public.stock_outflow_confirmations
for each row execute function public.stock_outflow_confirmations_undo();

-- ---------------------------------------------------------------------------
-- Reading: consumed
-- ---------------------------------------------------------------------------

-- The lines of the invoices of the period, each with its part of the freight
-- and of the discounts (#69). item_id is empty in what is not an ingredient.
create function public.food_cost_purchases(company_id uuid, count_id uuid)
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
    and p.invoice_date > d.opening_date and p.invoice_date <= d.closing_date;

  return query
  select c.line_id, s.item_id, c.cost_total, c.adds_up, c.in_doubt, c.base_quantity, c.state
  from public.purchase_line_costs c
  left join public.supplier_items s on s.id = c.supplier_item_id
  where c.purchase_id = any (invoices);
end;
$$;

-- One row for each item of the period: consumed_value = opening + bought −
-- closing, each one in money. The values of the stock are the ones that the
-- counts show. Empty when one of them is not known, and reason says why.
create function public.food_cost_items(company_id uuid, count_id uuid)
returns table (
  item_id uuid,
  item_group public.item_group,
  item_kind public.item_kind,
  -- It has a line in that count, counted or not.
  in_opening boolean,
  in_closing boolean,
  opening_value numeric,
  bought_value numeric,
  closing_value numeric,
  consumed_value numeric,
  status public.data_status,
  reason public.stock_value_reason,
  reason_item_id uuid
)
language sql
stable
security invoker
set search_path = ''
as $$
  with days as materialized (
    select * from public.food_cost_days(food_cost_items.company_id, food_cost_items.count_id)
  ),
  opening as materialized (
    select * from public.stock_count_values(food_cost_items.company_id, (select d.opening_id from days d))
  ),
  closing as materialized (
    select v.* from public.stock_count_values(food_cost_items.company_id, food_cost_items.count_id) v
    where exists (select 1 from days)
  ),
  -- A line in doubt is an estimate. In an invoice that adds up, the money is
  -- right even when the quantity is not. When it does not add up, the price may
  -- be the mistake: the quantity, at the average cost of the period.
  lines as (
    select
      p.item_id, p.base_quantity,
      case when not p.in_doubt or p.adds_up then p.cost_total
        else round(round(p.base_quantity * t.unit_cost, 10), 2) end as value,
      case when p.in_doubt then 'simulated' when p.state = 'checked' then 'real'
        else 'informed' end::public.data_status as status
    from public.food_cost_purchases(food_cost_items.company_id, food_cost_items.count_id) p
    left join closing t on t.item_id = p.item_id
    where p.item_id is not null
  ),
  bought as (
    select
      l.item_id,
      case when bool_and(l.value is not null) then sum(l.value) end as value,
      max(l.status) as status,
      bool_or(l.value is null and l.base_quantity is null) as size_unknown
    from lines l
    group by l.item_id
  ),
  inside as (
    select o.item_id from opening o
    union
    select t.item_id from closing t
    union
    select b.item_id from bought b
  ),
  one as (
    select
      n.item_id, i.item_group, i.kind,
      o.item_id is not null as in_opening, t.item_id is not null as in_closing,
      o.value as opening_value, t.value as closing_value,
      case when b.item_id is null then 0.00 else b.value end as bought_value,
      o.value_status as opening_status, t.value_status as closing_status, b.status as bought_status,
      -- With no line in a count, nobody said how much there was.
      case when o.item_id is null then 'not_counted' else o.reason end as opening_reason,
      case when t.item_id is null then 'not_counted' else t.reason end as closing_reason,
      coalesce(o.reason_item_id, n.item_id) as opening_reason_item_id,
      coalesce(t.reason_item_id, n.item_id) as closing_reason_item_id,
      coalesce(b.size_unknown, false) as size_unknown
    from inside n
    join public.items i on i.id = n.item_id
    left join opening o on o.item_id = n.item_id
    left join closing t on t.item_id = n.item_id
    left join bought b on b.item_id = n.item_id
  ),
  summed as (
    select
      one.*,
      one.opening_value + one.bought_value - one.closing_value as consumed_value,
      case when one.opening_value is null or one.bought_value is null or one.closing_value is null
        then 'missing'
        else greatest(one.opening_status, one.closing_status, one.bought_status)
      end::public.data_status as status
    from one
  )
  select
    s.item_id, s.item_group, s.kind, s.in_opening, s.in_closing,
    s.opening_value, s.bought_value, s.closing_value, s.consumed_value, s.status,
    why.reason, why.reason_item_id
  from summed s
  -- With several reasons, the first one of stock_value_reason among the
  -- weakest, as in R24.
  left join lateral (
    select r.reason, r.reason_item_id
    from (values
      (case when s.status = 'missing' and s.opening_value is null
        or s.status = 'simulated' and s.opening_status = 'simulated' then s.opening_reason end,
        s.opening_reason_item_id),
      (case when s.status = 'missing' and s.closing_value is null
        or s.status = 'simulated' and s.closing_status = 'simulated' then s.closing_reason end,
        s.closing_reason_item_id),
      (case when s.status = 'missing' and s.bought_value is null
        then case when s.size_unknown then 'purchase_size' else 'in_doubt' end
        when s.status = 'simulated' and s.bought_status = 'simulated' then 'in_doubt'
        end::public.stock_value_reason,
        s.item_id)
    ) as r (reason, reason_item_id)
    where r.reason is not null
    order by r.reason
    limit 1
  ) as why on true;
$$;

-- ---------------------------------------------------------------------------
-- Reading: what was not sold
-- ---------------------------------------------------------------------------

-- What was entered in the period, with its money. An ingredient is worth its
-- quantity × the average cost stored by the closing count, and its group is the
-- one it has today (#71). Of the same group on both sides, a transfer moves
-- nothing: the ingredient was corrected after it was entered.
create function public.food_cost_outflows(company_id uuid, count_id uuid)
returns table (
  id uuid,
  kind public.stock_outflow_kind,
  outflow_date date,
  item_id uuid,
  quantity numeric,
  value numeric,
  status public.data_status,
  from_group public.item_group,
  -- Empty in what left the house.
  to_group public.item_group,
  -- More of this ingredient was entered than what left the stock.
  is_too_much boolean
)
language sql
stable
security invoker
set search_path = ''
as $$
  with entered as materialized (
    select o.*, sum(o.quantity) over (partition by o.item_id) as item_quantity
    from public.food_cost_days(food_cost_outflows.company_id, food_cost_outflows.count_id) d
    join public.stock_outflows o on o.company_id = food_cost_outflows.company_id
      and o.removed_at is null
      and o.outflow_date > d.opening_date and o.outflow_date <= d.closing_date
  ),
  kept as materialized (
    select k.item_id, (k.entry ->> 'unit_cost')::numeric as unit_cost,
      (k.entry ->> 'status')::public.data_status as status
    from public.stock_count_kept(food_cost_outflows.count_id) k
    where exists (select 1 from entered e where e.item_id is not null)
  ),
  used as materialized (
    select p.item_id, p.used_quantity
    from public.stock_count_period(food_cost_outflows.company_id, food_cost_outflows.count_id) p
    where exists (select 1 from entered e where e.item_id is not null)
  ),
  one as (
    select
      e.id, e.kind, e.outflow_date, e.item_id, e.quantity,
      case when e.item_id is null then e.value
        else round(round(e.quantity * k.unit_cost, 10), 2) end as value,
      case when e.item_id is null then 'informed'
        when k.unit_cost is null then 'missing' else k.status end::public.data_status as status,
      case when e.item_id is not null then i.item_group
        when e.kind = 'to_bar' then 'food' when e.kind = 'to_kitchen' then 'beverage'
        else e.item_group end::public.item_group as from_group,
      case e.kind when 'to_bar' then 'beverage' when 'to_kitchen' then 'food'
        end::public.item_group as to_group,
      -- What was made is not written down, so nobody knows how much of it left.
      coalesce(i.kind = 'purchased' and e.item_quantity > u.used_quantity, false) as is_too_much
    from entered e
    left join public.items i on i.id = e.item_id
    left join kept k on k.item_id = e.item_id
    left join used u on u.item_id = e.item_id
  )
  select
    one.id, one.kind, one.outflow_date, one.item_id, one.quantity, one.value,
    greatest(one.status, case when one.is_too_much then 'simulated' end::public.data_status),
    one.from_group, one.to_group, one.is_too_much
  from one;
$$;

-- The transfers that the preparations ask for: something of one group that goes
-- in a preparation of the other one, like the lemon (food) of the juice
-- (beverage). What is made is not written down, so there are two cases.
--
-- is_certain: some of the preparation was made in the period, because there is
--   more of it, or of something made of it, than what was there could give.
-- Not certain: it was in the stock, and nobody knows if some was made. It is
--   only a reminder.
--
-- is_entered: a transfer of that ingredient, or one entered as a value.
create function public.food_cost_crossings(company_id uuid, count_id uuid)
returns table (
  item_id uuid,
  into_item_id uuid,
  kind public.stock_outflow_kind,
  is_certain boolean,
  is_entered boolean
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
#variable_conflict use_column
declare
  company constant uuid := food_cost_crossings.company_id;
  closing constant uuid := food_cost_crossings.count_id;
  days record;
  -- What goes in one base unit of each preparation, one array for each column.
  u_into uuid[];
  u_items uuid[];
  u_rates numeric[];
  -- Preparation → how much more there is at the end. Left out when nobody
  -- knows how much there is.
  changed jsonb;
  -- Preparation → the least that was made.
  made jsonb := '{}';
  needed jsonb;
begin
  select * into days from public.food_cost_days(company, closing);
  if not found then
    return;
  end if;

  -- The recipes that the closing count stored, or else the ones of the opening
  -- one: a preparation may be archived by now.
  with stored as (
    select distinct on (k.item_id) k.item_id, k.entry -> 'recipe' as recipe
    from (
      select c.item_id, c.entry, 1 as place from public.stock_count_kept(closing) c
      union all
      select o.item_id, o.entry, 2 from public.stock_count_kept(days.opening_id) o
    ) as k
    where k.entry ? 'recipe'
    order by k.item_id, k.place
  )
  select
    array_agg(s.item_id), array_agg((u.value ->> 'item_id')::uuid),
    -- 0 when not known: it goes in, and nobody can say how much.
    array_agg(coalesce(
      (u.value ->> 'quantity')::numeric * 100
        / nullif(100 - coalesce((u.value ->> 'loss_percent')::numeric, 0), 0)
        / nullif((s.recipe ->> 'yield')::numeric, 0), 0))
  into u_into, u_items, u_rates
  from stored s
  cross join lateral pg_catalog.jsonb_array_elements(s.recipe -> 'uses') as u;

  -- Not known at the start is read as nothing: a preparation registered in the
  -- week has no line there. If there was some and nobody counted it, this asks
  -- for a transfer too many, until the count is answered.
  select coalesce(pg_catalog.jsonb_object_agg(t.item_id, t.base_quantity - coalesce(o.base_quantity, 0)), '{}')
  into changed
  from public.stock_count_item_totals t
  left join public.stock_count_item_totals o on o.count_id = days.opening_id and o.item_id = t.item_id
  where t.count_id = closing and t.item_id = any (u_into) and t.base_quantity is not null;

  -- Made = the change of the stock + what went in other preparations, and never
  -- less than nothing. Each pass reaches one recipe further down. A stored
  -- recipe and a newer one may meet in a circle, so the passes have an end.
  for pass in 1 .. coalesce(cardinality(u_into), 0) + 1 loop
    select coalesce(pg_catalog.jsonb_object_agg(c.key, greatest(
      0, round(c.value::numeric + coalesce(w.quantity, 0), 3)
    )), '{}') into needed
    from pg_catalog.jsonb_each_text(changed) as c
    left join (
      select e.item_id, sum(e.rate * (made ->> e.into_id::text)::numeric) as quantity
      from unnest(u_into, u_items, u_rates) as e (into_id, item_id, rate)
      group by e.item_id
    ) as w on w.item_id = c.key::uuid;
    exit when needed = made;
    made := needed;
  end loop;

  return query
  with recursive uses as (
    select e.into_id, e.item_id from unnest(u_into, u_items) as e (into_id, item_id)
  ),
  -- What was in the stock, and what goes in it.
  around (item_id) as (
    select t.item_id from public.stock_count_item_totals t
    where t.count_id in (days.opening_id, closing) and t.base_quantity > 0
      and t.item_id = any (u_into)
    union
    select u.item_id from around a join uses u on u.into_id = a.item_id
  )
  select
    u.item_id, u.into_id, k.kind,
    coalesce((made ->> u.into_id::text)::numeric > 0, false),
    exists (
      select 1 from public.stock_outflows o
      where o.company_id = company and o.removed_at is null and o.kind = k.kind
        and o.outflow_date > days.opening_date and o.outflow_date <= days.closing_date
        and (o.item_id is null or o.item_id = u.item_id)
    )
  from uses u
  join around a on a.item_id = u.into_id
  join public.items ingredient on ingredient.id = u.item_id
  join public.items preparation on preparation.id = u.into_id
  cross join lateral (
    select case preparation.item_group when 'beverage' then 'to_bar' else 'to_kitchen'
      end::public.stock_outflow_kind as kind
  ) as k
  where (ingredient.item_group, preparation.item_group) in (('food', 'beverage'), ('beverage', 'food'));
end;
$$;

-- ---------------------------------------------------------------------------
-- Reading: the period
-- ---------------------------------------------------------------------------

-- The food cost of the period that ends in this closed count: food, beverage,
-- what has no group (only when there is something in it), and the total.
-- "Other" is in none of them.
create function public.food_cost_period(company_id uuid, count_id uuid)
returns table (
  is_total boolean,
  item_group public.item_group,
  opening_date date,
  closing_date date,
  -- As the counts show them. Empty when something in it has no value.
  opening_value numeric,
  bought_value numeric,
  closing_value numeric,
  consumed_value numeric,
  consumed_status public.data_status,
  -- The sum of what is known, only for a sentence that says what is out of it.
  known_value numeric,
  no_value bigint,
  estimated bigint,
  staff_value numeric,
  courtesy_value numeric,
  -- What came from the other group, less what went to it.
  transfer_value numeric,
  sold_value numeric,
  sold_status public.data_status,
  -- Of the whole period, the same in every row.
  is_confirmed boolean,
  outflows bigint,
  -- Bought with only a description: in no group, and not in the total.
  not_items_value numeric
)
language sql
stable
security invoker
set search_path = ''
as $$
  with days as materialized (
    select * from public.food_cost_days(food_cost_period.company_id, food_cost_period.count_id)
  ),
  items as materialized (
    select * from public.food_cost_items(food_cost_period.company_id, food_cost_period.count_id) i
    where i.item_group is distinct from 'other'
  ),
  entered as materialized (
    select * from public.food_cost_outflows(food_cost_period.company_id, food_cost_period.count_id) o
    where o.from_group is distinct from 'other'
  ),
  facts as materialized (
    select
      exists (
        select 1 from public.stock_outflow_confirmations a
        where a.count_id = food_cost_period.count_id and a.undone_at is null
          and a.opening_date = d.opening_date and a.closing_date = d.closing_date
      ) as is_confirmed,
      (select count(*) from entered) as outflows,
      (
        select coalesce(sum(p.cost_total), 0)
        from public.food_cost_purchases(food_cost_period.company_id, food_cost_period.count_id) p
        where p.item_id is null
      ) as not_items_value,
      -- Nobody said what it is, so it may be food, beverage or neither (#71).
      exists (
        select 1 from items i where i.item_group is null and i.consumed_value is distinct from 0
      ) as has_no_group,
      exists (
        select 1
        from public.food_cost_crossings(food_cost_period.company_id, food_cost_period.count_id) c
        where c.is_certain and not c.is_entered
      ) as lacks_transfer
    from days d
  ),
  places (is_total, item_group) as (
    values (false, 'food'::public.item_group), (false, 'beverage'), (false, null), (true, null)
  ),
  consumed as (
    select
      p.is_total, p.item_group, count(i.item_id) as items,
      -- No line in a count takes nothing from what that count was worth.
      case when bool_and(i.opening_value is not null or not i.in_opening)
        then coalesce(sum(i.opening_value), 0) end as opening_value,
      case when bool_and(i.bought_value is not null) then sum(i.bought_value) end as bought_value,
      case when bool_and(i.closing_value is not null or not i.in_closing)
        then coalesce(sum(i.closing_value), 0) end as closing_value,
      case when bool_and(i.consumed_value is not null) then sum(i.consumed_value) end as value,
      max(i.status) as status,
      coalesce(sum(i.consumed_value), 0) as known_value,
      count(i.item_id) filter (where i.consumed_value is null) as no_value,
      count(i.item_id) filter (where i.status = 'simulated') as estimated
    from places p
    left join items i on p.is_total or i.item_group is not distinct from p.item_group
    group by p.is_total, p.item_group
  ),
  -- Each entry in the group it leaves, and a transfer also in the one it goes to.
  moves as (
    select o.from_group as item_group, o.kind, o.value, o.status, o.to_group is null as leaves,
      case when o.to_group is null then 0 else -o.value end as transfer
    from entered o
    where o.to_group is null or o.from_group is distinct from o.to_group
    union all
    select o.to_group, o.kind, o.value, o.status, false, o.value
    from entered o
    where o.to_group is not null and o.from_group is distinct from o.to_group
  ),
  not_sold as (
    select
      p.is_total, p.item_group, count(m.kind) as moves,
      case when count(*) filter (where m.kind = 'staff_meal' and m.value is null) = 0
        then coalesce(sum(m.value) filter (where m.kind = 'staff_meal'), 0) end as staff_value,
      case when count(*) filter (where m.kind = 'courtesy' and m.value is null) = 0
        then coalesce(sum(m.value) filter (where m.kind = 'courtesy'), 0) end as courtesy_value,
      case when count(*) filter (where not m.leaves and m.transfer is null) = 0
        then coalesce(sum(m.transfer), 0) end as transfer_value,
      max(m.status) as status
    from places p
    -- What crosses from one group to the other changes nothing in the total.
    left join moves m on case when p.is_total then m.leaves
      else m.item_group is not distinct from p.item_group end
    group by p.is_total, p.item_group
  ),
  sold as (
    select
      c.is_total, c.item_group, c.items, c.opening_value, c.bought_value, c.closing_value,
      c.value, c.known_value, c.no_value, c.estimated,
      n.moves, n.staff_value, n.courtesy_value, n.transfer_value, n.status as moves_status,
      f.is_confirmed, f.outflows, f.not_items_value,
      f.lacks_transfer and c.item_group is not null as lacks_transfer,
      c.value - n.staff_value - n.courtesy_value + n.transfer_value as sold_value,
      greatest(
        coalesce(c.status, 'missing'),
        case when f.has_no_group and (c.is_total or c.item_group is not null)
          then 'simulated' end::public.data_status
      ) as consumed_status
    from consumed c
    join not_sold n on n.is_total = c.is_total and n.item_group is not distinct from c.item_group
    cross join facts f
  )
  select
    s.is_total, s.item_group, d.opening_date, d.closing_date,
    s.opening_value, s.bought_value, s.closing_value, s.value, s.consumed_status,
    s.known_value, s.no_value, s.estimated,
    s.staff_value, s.courtesy_value, s.transfer_value, s.sold_value,
    greatest(
      s.consumed_status, s.moves_status,
      -- Nobody said that this is everything, a transfer is missing, or more
      -- went out without a sale than what left the stock.
      case when not s.is_confirmed or s.lacks_transfer or s.sold_value < 0
        then 'simulated' end::public.data_status
    ),
    s.is_confirmed, s.outflows, s.not_items_value
  from sold s
  cross join days d
  where s.is_total or s.item_group is not null or s.items > 0 or s.moves > 0;
$$;

comment on function public.food_cost_days(uuid, uuid) is
  'The period that ends in a closed count: it starts at the closed count before it.';
comment on function public.food_cost_purchases(uuid, uuid) is
  'The invoice lines of a period, with what each one cost.';
comment on function public.food_cost_items(uuid, uuid) is
  'What was consumed of each item in a period, in money: opening + purchases − closing.';
comment on function public.food_cost_outflows(uuid, uuid) is
  'What left the stock in a period and was not sold, with what it cost.';
comment on function public.food_cost_crossings(uuid, uuid) is
  'The ingredients of one group that go in a preparation of the other one, and if the transfer was entered.';
comment on function public.food_cost_period(uuid, uuid) is
  'The food cost consumed and sold of the period that ends in a closed count: food, beverage, with no group, and the total.';

-- ---------------------------------------------------------------------------
-- Grants (nobody deletes, and an entry never changes: it is taken out)
-- ---------------------------------------------------------------------------

revoke all on table public.stock_outflows from public, anon, authenticated, service_role;
revoke all on table public.stock_outflow_confirmations from public, anon, authenticated, service_role;

grant select on table public.stock_outflows to authenticated;
-- The id comes from the phone: sent again after a lost reply, it is refused.
grant insert (id, company_id, kind, outflow_date, item_group, value, item_id, base_unit, quantity)
  on table public.stock_outflows to authenticated;
grant update (removed_at) on table public.stock_outflows to authenticated;

grant select on table public.stock_outflow_confirmations to authenticated;
grant insert (company_id, count_id) on table public.stock_outflow_confirmations to authenticated;
grant update (undone_at) on table public.stock_outflow_confirmations to authenticated;

revoke all on function public.stock_outflows_check_group() from public, anon, authenticated, service_role;
revoke all on function public.stock_outflows_stamp_removed_at() from public, anon, authenticated, service_role;
revoke all on function public.stock_outflow_confirmations_fill() from public, anon, authenticated, service_role;
revoke all on function public.stock_outflow_confirmations_undo() from public, anon, authenticated, service_role;
revoke all on function public.food_cost_days(uuid, uuid) from public, anon, service_role;
revoke all on function public.food_cost_purchases(uuid, uuid) from public, anon, service_role;
revoke all on function public.food_cost_items(uuid, uuid) from public, anon, service_role;
revoke all on function public.food_cost_outflows(uuid, uuid) from public, anon, service_role;
revoke all on function public.food_cost_crossings(uuid, uuid) from public, anon, service_role;
revoke all on function public.food_cost_period(uuid, uuid) from public, anon, service_role;
grant execute on function public.food_cost_days(uuid, uuid) to authenticated;
grant execute on function public.food_cost_purchases(uuid, uuid) to authenticated;
grant execute on function public.food_cost_items(uuid, uuid) to authenticated;
grant execute on function public.food_cost_outflows(uuid, uuid) to authenticated;
grant execute on function public.food_cost_crossings(uuid, uuid) to authenticated;
grant execute on function public.food_cost_period(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Row Level Security: every member reads, owner and admin write
-- ---------------------------------------------------------------------------

alter table public.stock_outflows enable row level security;
alter table public.stock_outflow_confirmations enable row level security;

create policy stock_outflows_select_member
on public.stock_outflows for select to authenticated
using (access.is_member(company_id));

create policy stock_outflows_insert_owner_admin
on public.stock_outflows for insert to authenticated
with check (access.has_role(company_id, 'owner', 'admin'));

create policy stock_outflows_update_owner_admin
on public.stock_outflows for update to authenticated
using (access.has_role(company_id, 'owner', 'admin'))
with check (access.has_role(company_id, 'owner', 'admin'));

create policy stock_outflow_confirmations_select_member
on public.stock_outflow_confirmations for select to authenticated
using (access.is_member(company_id));

create policy stock_outflow_confirmations_insert_owner_admin
on public.stock_outflow_confirmations for insert to authenticated
with check (access.has_role(company_id, 'owner', 'admin'));

create policy stock_outflow_confirmations_update_owner_admin
on public.stock_outflow_confirmations for update to authenticated
using (access.has_role(company_id, 'owner', 'admin'))
with check (access.has_role(company_id, 'owner', 'admin'));
