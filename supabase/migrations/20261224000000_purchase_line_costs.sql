-- #69: freight, taxes and the discount of the whole invoice are part of what
-- each line cost (modules/purchases/README.md, section 3).

-- Calculated when it is read: it depends only on the invoice itself, so a
-- correction leaves nothing old behind. Extras = freight + charges − discount.
-- Each line takes a part of them in proportion to its net value, to the cent,
-- and what is left of the rounding goes to the largest line.
--
-- Only when the invoice adds up. Until then a wrong number may be exactly the
-- freight or the discount, and it would reach every price. It is looked at
-- here and not in `state`: an invoice that adds up but has a price to confirm
-- gets its shares.
--
-- Everything free: there is nothing to share by, and the shares are 0.
create view public.purchase_line_costs with (security_invoker = true) as
select
  s.line_id, s.company_id, s.purchase_id, s.supplier_item_id, s.net_total,
  s.adds_up, s.extra_share, s.net_total + s.extra_share as cost_total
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

comment on view public.purchase_line_costs is
  'What each line of an invoice cost, with its part of the freight, charges and discount. Cancelled invoices and lines that were taken out are not here, so adding up this view is safe. A line in doubt is: last_purchases leaves it out.';
comment on column public.purchase_line_costs.extra_share is
  '0 while the invoice does not add up (adds_up is false).';

revoke all on table public.purchase_line_costs from public, anon, authenticated, service_role;
grant select on table public.purchase_line_costs to authenticated;

comment on column public.purchases.freight is
  'Like charges and discount: of the whole invoice. Shared among the lines in purchase_line_costs.';

-- The same as in R13, plus what each line cost. `net_total` stays for the
-- checks: they look for typing mistakes, so they compare paper with paper.
drop function public.last_purchases(uuid, uuid[], date, uuid);

create function public.last_purchases(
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

revoke all on function public.last_purchases(uuid, uuid[], date, uuid) from public, anon, service_role;
grant execute on function public.last_purchases(uuid, uuid[], date, uuid) to authenticated;
