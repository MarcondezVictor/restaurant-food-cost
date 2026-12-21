-- #73: what left the stock, per item, between two closed counts
-- (modules/inventory/README.md, section 5; docs/unit-cases.md, section 12).
--
-- Only functions, with the rights of the person (security invoker). Calculated
-- when it is read, from what the counts have now (their adjustments included)
-- and the invoices of the period. The money is the quantity × the average cost
-- stored by the count that closes the period (AGENTS.md, section 7).

-- One row for each item of the period that ends in this closed count: the ones
-- of either count, and the ones bought in between. The period starts at the
-- closed count before it, by day. The first count, an open one and a cancelled
-- one give no rows.
--
-- used_quantity = opening + bought − closing, in the base unit. It is empty when
-- one side was not counted, or a size is not known, and reason says which.
create function public.stock_count_period(company_id uuid, count_id uuid)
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
    and p.invoice_date > opening_day and p.invoice_date <= closing_day;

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

-- The period that ends in this closed count, and the one before it for the same
-- item: usage, value, status and why. The one before is empty when there is no
-- count before the opening one.
create function public.stock_count_usage(company_id uuid, count_id uuid)
returns table (
  item_id uuid,
  item_group public.item_group,
  item_kind public.item_kind,
  opening_date date,
  closing_date date,
  opening_quantity numeric,
  bought_quantity numeric,
  closing_quantity numeric,
  used_quantity numeric,
  used_status public.data_status,
  unit_cost numeric,
  value numeric,
  value_status public.data_status,
  reason public.stock_value_reason,
  reason_item_id uuid,
  previous_opening_date date,
  previous_used_quantity numeric,
  previous_used_status public.data_status,
  previous_value numeric,
  previous_value_status public.data_status,
  previous_reason public.stock_value_reason
)
language sql
stable
security invoker
set search_path = ''
as $$
  with this_period as materialized (
    select * from public.stock_count_period(stock_count_usage.company_id, stock_count_usage.count_id)
  ),
  earlier as materialized (
    select * from public.stock_count_period(
      stock_count_usage.company_id, (select p.opening_id from this_period p limit 1)
    )
  ),
  dates as (
    select (select e.opening_date from earlier e limit 1) as previous_opening_date
  )
  select
    n.item_id, i.item_group, i.kind, n.opening_date, n.closing_date,
    n.opening_quantity, n.bought_quantity, n.closing_quantity,
    n.used_quantity, n.used_status, n.unit_cost, n.value, n.value_status,
    n.reason, n.reason_item_id,
    d.previous_opening_date,
    b.used_quantity, b.used_status, b.value, b.value_status,
    -- An item that was not in that period at all was not counted in it.
    case when d.previous_opening_date is not null
      then coalesce(b.reason, case when b.item_id is null then 'not_counted'::public.stock_value_reason end)
    end
  from this_period n
  join public.items i on i.id = n.item_id
  cross join dates d
  left join earlier b on b.item_id = n.item_id;
$$;

comment on function public.stock_count_period(uuid, uuid) is
  'What left the stock between a closed count and the closed count before it, per item: opening + bought − closing, at the average cost stored by the closing count.';
comment on function public.stock_count_usage(uuid, uuid) is
  'What left the stock in the period that ends in this closed count, per item, next to the period before it.';

revoke all on function public.stock_count_period(uuid, uuid) from public, anon, service_role;
revoke all on function public.stock_count_usage(uuid, uuid) from public, anon, service_role;
grant execute on function public.stock_count_period(uuid, uuid) to authenticated;
grant execute on function public.stock_count_usage(uuid, uuid) to authenticated;
