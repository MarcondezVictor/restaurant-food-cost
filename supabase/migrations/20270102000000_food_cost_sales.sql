-- #113, part B: the sales typed for a period, and the food cost as a
-- percentage of them (modules/cmv/README.md; docs/unit-cases.md, section 14).
--
-- Percentage = sold ÷ sales, for food, for beverage and for the total. A number
-- typed by hand is never `real`, so the percentage is at best `informed`.
--
-- One table for what a person says, and one function that calculates when it
-- is read. No security definer: everything runs with the rights of the person.

-- ---------------------------------------------------------------------------
-- The sales of a period
-- ---------------------------------------------------------------------------

-- What the house sold in the period that ends in this count, with no service
-- charge and no cover charge. Only the food is typed: beverage is the rest, so
-- the two always add up to the total. A correction is a new row, and the newest
-- one that is not undone counts: undoing it brings back the one before.
create table public.food_cost_sales (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id),
  count_id uuid not null,
  -- The upper limit also refuses NaN and Infinity.
  total numeric(12, 2) not null check (total between 0.01 and 100000000),
  -- Empty: only the total was typed.
  food numeric(12, 2),
  opening_date date not null,
  closing_date date not null,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid() references auth.users (id),
  undone_at timestamptz,
  constraint food_cost_sales_food_in_total check (food between 0 and total),
  constraint food_cost_sales_count_fkey
    foreign key (company_id, count_id) references public.stock_counts (company_id, id)
);

create index food_cost_sales_count_id_created_at_idx
  on public.food_cost_sales (count_id, created_at desc) where undone_at is null;

comment on table public.food_cost_sales is
  'The sales typed for the period that ends in a closed count. The newest row that is not undone counts.';
comment on column public.food_cost_sales.food is
  'Of the total, what was food. Beverage is total − food. Empty when only the total was typed.';
comment on column public.food_cost_sales.opening_date is
  'With closing_date, the period it was typed for. Written by a trigger: the row counts only while the period has the same two days.';

-- The two days come from the counts, as in stock_outflow_confirmations. The
-- screen sends the days it asked about: when the period has other days now (a
-- count closed inside it, cancelled, brought back, or of another day), the
-- sales were typed for the wrong days and are refused. A day not sent is not
-- checked.
create function public.food_cost_sales_fill()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  sent_opening constant date := new.opening_date;
  sent_closing constant date := new.closing_date;
begin
  -- Cancelling a count or changing its day takes the same lock.
  perform public.stock_counts_lock(new.company_id);
  select d.opening_date, d.closing_date into new.opening_date, new.closing_date
  from public.food_cost_days(new.company_id, new.count_id) as d;
  if not found then
    raise exception using
      errcode = 'check_violation',
      message = 'only a period between two closed counts has sales',
      constraint = 'food_cost_sales_period';
  end if;
  if sent_opening <> new.opening_date or sent_closing <> new.closing_date then
    raise exception using
      errcode = 'check_violation',
      message = 'the period has other days now',
      constraint = 'food_cost_sales_days';
  end if;
  -- After the lock, so two phones at the same moment still have an order, and
  -- the newest is the one that counts.
  new.created_at := pg_catalog.clock_timestamp();
  return new;
end;
$$;

create trigger food_cost_sales_fill
before insert on public.food_cost_sales
for each row execute function public.food_cost_sales_fill();

-- Undone, it stays undone: typing again is a new row.
create function public.food_cost_sales_undo()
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

create trigger food_cost_sales_undo
before update on public.food_cost_sales
for each row execute function public.food_cost_sales_undo();

-- ---------------------------------------------------------------------------
-- Reading: the period with its sales
-- ---------------------------------------------------------------------------

-- Every row of food_cost_period, with the sales of the group and the
-- percentage. The sales that count are the newest ones not undone that were
-- typed for the two days the period has now.
--
-- No percentage (`missing`) when there are no sales, when the group has no
-- sales of its own (only the total was typed, or what has no group), when they
-- are zero, or when the sold has no value.
create function public.food_cost_result(company_id uuid, count_id uuid)
returns table (
  is_total boolean,
  item_group public.item_group,
  opening_date date,
  closing_date date,
  opening_value numeric,
  bought_value numeric,
  closing_value numeric,
  consumed_value numeric,
  consumed_status public.data_status,
  known_value numeric,
  no_value bigint,
  estimated bigint,
  staff_value numeric,
  courtesy_value numeric,
  transfer_value numeric,
  sold_value numeric,
  sold_status public.data_status,
  is_confirmed boolean,
  outflows bigint,
  not_items_value numeric,
  -- Of the whole period, the same in every row. Empty: nothing was typed.
  sales_id uuid,
  -- Of this group. Empty when it was not typed apart.
  sales_value numeric,
  -- sold × 100 ÷ sales, in full. "28,4%" is shown.
  percent numeric,
  percent_status public.data_status
)
language sql
stable
security invoker
set search_path = ''
as $$
  with period as materialized (
    select * from public.food_cost_period(food_cost_result.company_id, food_cost_result.count_id)
  ),
  sales as materialized (
    select s.id, s.total, s.food
    from public.food_cost_sales s
    join public.food_cost_days(food_cost_result.company_id, food_cost_result.count_id) d
      on d.opening_date = s.opening_date and d.closing_date = s.closing_date
    where s.company_id = food_cost_result.company_id and s.count_id = food_cost_result.count_id
      and s.undone_at is null
    order by s.created_at desc
    limit 1
  ),
  shared as (
    select
      p.*, s.id as sales_id,
      case
        when p.is_total then s.total
        when p.item_group = 'food' then s.food
        when p.item_group = 'beverage' then s.total - s.food
      end as sales_value
    from period p
    left join sales s on true
  ),
  divided as (
    select
      h.*,
      case when h.sales_value > 0 and h.sold_value is not null and h.sold_status <> 'missing'
        then h.sold_value * 100 / h.sales_value end as percent
    from shared h
  )
  select
    v.is_total, v.item_group, v.opening_date, v.closing_date,
    v.opening_value, v.bought_value, v.closing_value, v.consumed_value, v.consumed_status,
    v.known_value, v.no_value, v.estimated,
    v.staff_value, v.courtesy_value, v.transfer_value, v.sold_value, v.sold_status,
    v.is_confirmed, v.outflows, v.not_items_value,
    v.sales_id, v.sales_value, v.percent,
    -- Typed by hand: at best informed.
    case when v.percent is null then 'missing'
      else greatest(v.sold_status, 'informed') end::public.data_status
  from divided v;
$$;

comment on function public.food_cost_result(uuid, uuid) is
  'The food cost of the period that ends in a closed count, with its sales and the percentage of them.';

-- ---------------------------------------------------------------------------
-- Grants (nobody deletes, and a row never changes: it is undone)
-- ---------------------------------------------------------------------------

revoke all on table public.food_cost_sales from public, anon, authenticated, service_role;

grant select on table public.food_cost_sales to authenticated;
-- The days are only checked (food_cost_sales_fill), never stored as sent.
grant insert (company_id, count_id, total, food, opening_date, closing_date)
  on table public.food_cost_sales to authenticated;
grant update (undone_at) on table public.food_cost_sales to authenticated;

revoke all on function public.food_cost_sales_fill() from public, anon, authenticated, service_role;
revoke all on function public.food_cost_sales_undo() from public, anon, authenticated, service_role;
revoke all on function public.food_cost_result(uuid, uuid) from public, anon, service_role;
grant execute on function public.food_cost_result(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Row Level Security: every member reads, owner and admin write
-- ---------------------------------------------------------------------------

alter table public.food_cost_sales enable row level security;

create policy food_cost_sales_select_member
on public.food_cost_sales for select to authenticated
using (access.is_member(company_id));

create policy food_cost_sales_insert_owner_admin
on public.food_cost_sales for insert to authenticated
with check (access.has_role(company_id, 'owner', 'admin'));

create policy food_cost_sales_update_owner_admin
on public.food_cost_sales for update to authenticated
using (access.has_role(company_id, 'owner', 'admin'))
with check (access.has_role(company_id, 'owner', 'admin'));
