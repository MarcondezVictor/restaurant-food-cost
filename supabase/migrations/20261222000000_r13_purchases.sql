-- R13: purchase invoices and their lines (modules/purchases/README.md).
--
-- As in R7: everything is revoked first and only what the app needs is
-- granted back. Nobody deletes: an invoice is cancelled, a line is taken out,
-- and both can come back.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create type public.purchase_state as enum ('checked', 'to_check');

-- Money has the limit of readMoney() in modules/purchases/rules.ts. The upper
-- limit also refuses NaN, which Postgres puts above every number, as in R7.
create table public.purchases (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id),
  supplier_id uuid not null,
  invoice_date date not null check (invoice_date >= '2000-01-01'),
  number text check (number ~ '^[1-9][0-9]{0,8}$'),
  total numeric(12, 2) not null check (total > 0 and total <= 9999999.99),
  freight numeric(12, 2) not null default 0 check (freight between 0 and 9999999.99),
  charges numeric(12, 2) not null default 0 check (charges between 0 and 9999999.99),
  discount numeric(12, 2) not null default 0 check (discount between 0 and 9999999.99),
  state public.purchase_state not null default 'to_check',
  repeat_confirmed boolean not null default false,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  cancelled_at timestamptz,
  constraint purchases_supplier_fkey
    foreign key (company_id, supplier_id) references public.suppliers (company_id, id),
  -- Target of the composite foreign key of the lines.
  unique (company_id, supplier_id, id)
);

comment on table public.purchases is
  'Purchase invoices. No person, tax number, payment or bank data.';
comment on column public.purchases.number is
  'Number of the invoice, 1 to 9 digits. A phone, CPF, CNPJ or access key does not fit.';
comment on column public.purchases.freight is
  'Like charges and discount: of the whole invoice. Counts in the sum, not in the price of the items.';
comment on column public.purchases.charges is
  'Taxes and other expenses outside the lines: ST, IPI, insurance.';
comment on column public.purchases.repeat_confirmed is
  'Someone said that it is not the same paper as another one with the same date and total.';

create unique index purchases_supplier_number_key
  on public.purchases (supplier_id, number)
  where cancelled_at is null;
create index purchases_company_id_invoice_date_idx
  on public.purchases (company_id, invoice_date desc);
create index purchases_supplier_id_invoice_date_idx
  on public.purchases (supplier_id, invoice_date desc);

-- Target of the composite foreign key of the lines.
alter table public.supplier_items
  add constraint supplier_items_company_supplier_id_key unique (company_id, supplier_id, id);

create table public.purchase_lines (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id),
  purchase_id uuid not null,
  supplier_id uuid not null,
  position integer not null check (position > 0),
  supplier_item_id uuid,
  description text
    check (char_length(btrim(description)) >= 1 and char_length(description) <= 120),
  quantity numeric
    check (quantity > 0 and quantity <= 10000000 and quantity = round(quantity, 6)),
  value numeric(12, 2) not null check (value between 0 and 9999999.99),
  discount numeric(12, 2) not null default 0 check (discount between 0 and 9999999.99),
  net_total numeric(12, 2) not null generated always as (value - discount) stored,
  base_quantity numeric check (base_quantity > 0),
  base_quantity_status public.data_status,
  price_confirmed boolean not null default false,
  quantity_confirmed boolean not null default false,
  in_doubt boolean not null default false,
  created_at timestamptz not null default now(),
  removed_at timestamptz,
  constraint purchase_lines_discount_fits check (discount <= value),
  constraint purchase_lines_product_or_description
    check ((supplier_item_id is null) = (description is not null)),
  constraint purchase_lines_quantity_of_product
    check ((quantity is null) = (supplier_item_id is null)),
  constraint purchase_lines_base_of_product
    check ((base_quantity_status is null) = (supplier_item_id is null)),
  constraint purchase_lines_base_matches_status
    check ((base_quantity is null) = (coalesce(base_quantity_status, 'missing') = 'missing')),
  -- The invoice and the product are of the same company and supplier. The item
  -- and the package are read from the product, so they cannot disagree.
  constraint purchase_lines_purchase_fkey
    foreign key (company_id, supplier_id, purchase_id)
    references public.purchases (company_id, supplier_id, id),
  constraint purchase_lines_product_fkey
    foreign key (company_id, supplier_id, supplier_item_id)
    references public.supplier_items (company_id, supplier_id, id)
);

comment on table public.purchase_lines is
  'Lines of an invoice: a product of its supplier, or a description of what is not an item (cleaning, disposables).';
comment on column public.purchase_lines.quantity is
  'As typed: packages, or g, ml or un of a product sold loose.';
comment on column public.purchase_lines.base_quantity is
  'In the base unit of the item, with the packages of the day it was saved (ADR 0012, rule 7). Written only by a trigger.';
comment on column public.purchase_lines.in_doubt is
  'A check of this line has no answer yet: it does not count as a price.';

create index purchase_lines_purchase_id_idx on public.purchase_lines (purchase_id);
create index purchase_lines_supplier_item_id_idx on public.purchase_lines (supplier_item_id);

-- ---------------------------------------------------------------------------
-- The quantity in base units (security invoker)
-- ---------------------------------------------------------------------------

-- The same rule as baseQuantity() in modules/purchases/rules.ts; the cases of
-- docs/unit-cases.md run in both. It runs when the quantity is written, so a
-- package corrected later changes no line, and writing the same quantity
-- again calculates it again on purpose.
--
-- Takes the lock per item of R7 BEFORE it looks, and so does the fill below: a
-- size answered while the line is being saved is not lost.
create function public.purchase_lines_base_quantity()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  product public.supplier_items%rowtype;
  item public.items%rowtype;
  inside public.item_packages%rowtype;
  inside_id uuid;
  base numeric := new.quantity;
  status public.data_status := 'real';
begin
  new.base_quantity := null;
  new.base_quantity_status := null;
  if new.supplier_item_id is null then
    return new;
  end if;

  select * into product from public.supplier_items s where s.id = new.supplier_item_id;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('item_packages:' || product.item_id::text, 0)
  );
  select * into item from public.items i where i.id = product.item_id;

  if product.package_id is not null then
    -- From the package down to the base unit. Loops are refused by R7.
    inside_id := product.package_id;
    while inside_id is not null loop
      select * into inside from public.item_packages p where p.id = inside_id;
      base := base * inside.quantity;
      status := greatest(status, inside.quantity_status);
      inside_id := inside.of_package_id;
    end loop;
  elsif product.loose_unit <> item.base_unit then
    if item.unit_size_unit = product.loose_unit then
      base := base / item.unit_size;
      status := greatest(status, item.unit_size_status);
    else
      base := null;
    end if;
  end if;

  -- Too small to store counts as unknown, never as zero.
  base := nullif(round(base, 6), 0);
  new.base_quantity := base;
  new.base_quantity_status := case when base is null then 'missing' else status end;
  return new;
end;
$$;

create trigger purchase_lines_base_quantity
before insert or update of quantity on public.purchase_lines
for each row execute function public.purchase_lines_base_quantity();

-- Someone answered how much fits in a package, or the weight of one unit: the
-- lines that had no quantity in base units get it now. The others stay.
create function public.fill_missing_purchase_lines()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  answered uuid := case tg_table_name
    when 'items' then pg_catalog.to_jsonb(new) ->> 'id'
    else pg_catalog.to_jsonb(new) ->> 'item_id'
  end;
begin
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('item_packages:' || answered::text, 0)
  );
  update public.purchase_lines l
  set quantity = l.quantity
  from public.supplier_items s
  where s.id = l.supplier_item_id
    and s.item_id = answered
    and l.base_quantity_status = 'missing';
  return null;
end;
$$;

create trigger item_packages_fill_purchase_lines
after update of quantity on public.item_packages
for each row
when (new.quantity is not null and old.quantity is distinct from new.quantity)
execute function public.fill_missing_purchase_lines();

create trigger items_fill_purchase_lines
after update of unit_size, unit_size_unit on public.items
for each row
when (
  new.unit_size is not null
  and (old.unit_size, old.unit_size_unit) is distinct from (new.unit_size, new.unit_size_unit)
)
execute function public.fill_missing_purchase_lines();

-- ---------------------------------------------------------------------------
-- A checked invoice adds up (security invoker)
-- ---------------------------------------------------------------------------

-- Deferred, so an invoice and its lines are written in any order and looked at
-- when they are all there. It locks the invoice BEFORE adding up: two people
-- changing different lines are checked one after the other, and the second
-- check sees the lines of the first. "no key" does not collide with the lock
-- that a new line takes on its invoice.
create function public.purchases_checked_adds_up()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  invoice_id uuid := case tg_table_name
    when 'purchases' then pg_catalog.to_jsonb(new) ->> 'id'
    else pg_catalog.to_jsonb(new) ->> 'purchase_id'
  end;
  invoice public.purchases%rowtype;
  lines_total numeric;
  doubts boolean;
begin
  select * into invoice
  from public.purchases p
  where p.id = invoice_id
  for no key update;

  if invoice.state is distinct from 'checked' then
    return null;
  end if;

  select coalesce(sum(l.net_total), 0), coalesce(bool_or(l.in_doubt), false)
  into lines_total, doubts
  from public.purchase_lines l
  where l.purchase_id = invoice_id and l.removed_at is null;

  if lines_total + invoice.freight + invoice.charges - invoice.discount <> invoice.total then
    raise exception using
      errcode = 'check_violation',
      message = 'a checked invoice must add up to its total',
      constraint = 'purchases_checked_adds_up';
  end if;
  if doubts then
    raise exception using
      errcode = 'check_violation',
      message = 'a checked invoice has no line in doubt',
      constraint = 'purchases_checked_no_doubt';
  end if;
  return null;
end;
$$;

create constraint trigger purchases_checked_adds_up
after insert or update on public.purchases
deferrable initially deferred
for each row
when (new.state = 'checked')
execute function public.purchases_checked_adds_up();

create constraint trigger purchase_lines_new_adds_up
after insert on public.purchase_lines
deferrable initially deferred
for each row execute function public.purchases_checked_adds_up();

-- Filling a missing quantity changes no money, so it does not lock invoices.
create constraint trigger purchase_lines_change_adds_up
after update on public.purchase_lines
deferrable initially deferred
for each row
when (
  (old.value, old.discount, old.in_doubt, old.removed_at)
  is distinct from (new.value, new.discount, new.in_doubt, new.removed_at)
)
execute function public.purchases_checked_adds_up();

-- ---------------------------------------------------------------------------
-- Version and times (security invoker)
-- ---------------------------------------------------------------------------

-- The version goes up at every change, whoever writes it: a correction says
-- which one the person saw. The times are the real ones, as in R7.
create function public.purchases_stamp()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.version := old.version + 1;
  if new.cancelled_at is not null then
    new.cancelled_at := coalesce(old.cancelled_at, pg_catalog.now());
  end if;
  return new;
end;
$$;

create trigger purchases_stamp
before update on public.purchases
for each row execute function public.purchases_stamp();

create function public.purchase_lines_stamp_removed_at()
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

create trigger purchase_lines_stamp_removed_at
before update of removed_at on public.purchase_lines
for each row execute function public.purchase_lines_stamp_removed_at();

revoke all on function public.purchase_lines_base_quantity() from public, anon, authenticated, service_role;
revoke all on function public.fill_missing_purchase_lines() from public, anon, authenticated, service_role;
revoke all on function public.purchases_checked_adds_up() from public, anon, authenticated, service_role;
revoke all on function public.purchases_stamp() from public, anon, authenticated, service_role;
revoke all on function public.purchase_lines_stamp_removed_at() from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Grants (no delete; the supplier and the product of a line never change, and
-- nobody writes what the database calculates)
-- ---------------------------------------------------------------------------

revoke all on table public.purchases from public, anon, authenticated, service_role;
revoke all on table public.purchase_lines from public, anon, authenticated, service_role;

grant select on table public.purchases to authenticated;
grant insert (
  id, company_id, supplier_id, invoice_date, number, total,
  freight, charges, discount, state, repeat_confirmed
) on table public.purchases to authenticated;
grant update (
  invoice_date, number, total, freight, charges, discount,
  state, repeat_confirmed, cancelled_at
) on table public.purchases to authenticated;

grant select on table public.purchase_lines to authenticated;
grant insert (
  id, company_id, purchase_id, supplier_id, position, supplier_item_id,
  description, quantity, value, discount,
  price_confirmed, quantity_confirmed, in_doubt
) on table public.purchase_lines to authenticated;
grant update (
  position, description, quantity, value, discount,
  price_confirmed, quantity_confirmed, in_doubt, removed_at
) on table public.purchase_lines to authenticated;

-- ---------------------------------------------------------------------------
-- Row Level Security: every member reads, owner and admin write
-- ---------------------------------------------------------------------------

alter table public.purchases enable row level security;
alter table public.purchase_lines enable row level security;

create policy purchases_select_member
on public.purchases for select to authenticated
using (access.is_member(company_id));

create policy purchases_insert_owner_admin
on public.purchases for insert to authenticated
with check (access.has_role(company_id, 'owner', 'admin'));

create policy purchases_update_owner_admin
on public.purchases for update to authenticated
using (access.has_role(company_id, 'owner', 'admin'))
with check (access.has_role(company_id, 'owner', 'admin'));

create policy purchase_lines_select_member
on public.purchase_lines for select to authenticated
using (access.is_member(company_id));

create policy purchase_lines_insert_owner_admin
on public.purchase_lines for insert to authenticated
with check (access.has_role(company_id, 'owner', 'admin'));

create policy purchase_lines_update_owner_admin
on public.purchase_lines for update to authenticated
using (access.has_role(company_id, 'owner', 'admin'))
with check (access.has_role(company_id, 'owner', 'admin'));

-- ---------------------------------------------------------------------------
-- Saving an invoice and its lines together
-- ---------------------------------------------------------------------------

-- Security invoker: the grants and policies above decide who may write.
--
-- draft_id: from the phone, so sending twice makes one invoice.
-- seen_version: null for a new invoice; for a correction, the version that was
-- on the screen.
-- purchase: the columns of purchases. lines: all of them, in order, each with
-- its own id, and at least one: cancelling is what takes everything out. What
-- the database calculates is ignored if it is sent.
--
-- Returns what happened:
--   created    saved now
--   corrected  the correction was saved
--   same       it was already saved like this
--   different  this draft was already saved, with other answers; not changed
--   conflict   someone changed or cancelled it first; not changed
--   taken      the id belongs to a row this person cannot change here
create function public.save_purchase(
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
      id, company_id, supplier_id, invoice_date, number, total,
      freight, charges, discount, state, repeat_confirmed
    )
    values (
      draft_id, save_purchase.company_id, wanted.supplier_id, wanted.invoice_date,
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
      stored.supplier_id, stored.invoice_date, stored.number, stored.total,
      stored.freight, stored.charges, stored.discount, stored.state, stored.repeat_confirmed
    ) is not distinct from (
      wanted.supplier_id, wanted.invoice_date, wanted.number, wanted.total,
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

comment on function public.save_purchase(uuid, uuid, integer, jsonb, jsonb) is
  'Saves or corrects an invoice with its lines, all or nothing. Returns created, corrected, same, different, conflict or taken.';

-- ---------------------------------------------------------------------------
-- Reading only what is shown
-- ---------------------------------------------------------------------------

-- Both look only at the lines that count: not cancelled, not taken out, not in
-- doubt. `until` is the date of the invoice being checked, and
-- `except_purchase` the invoice itself when it is being corrected.

-- The purchases of the last day each item was paid for: what lastCost() in
-- modules/items/rules.ts needs. Free goods are no price.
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
    paid.state, paid.net_total, paid.base_quantity, paid.base_quantity_status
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
  where paid.day = 1
  order by paid.item_id, paid.id;
$$;

-- One row for each product of a supplier that was ever bought: the quantities
-- of the last 8 invoices, newest first, and the last day it was paid for.
create function public.product_history(
  company_id uuid,
  supplier_id uuid,
  until date default 'infinity',
  except_purchase uuid default null
)
returns table (
  supplier_item_id uuid,
  last_date date,
  quantities numeric[],
  paid_date date,
  paid_total numeric,
  paid_quantity numeric
)
language sql
stable
security invoker
set search_path = ''
as $$
  with counted as (
    select
      l.supplier_item_id, l.purchase_id, p.invoice_date, p.created_at,
      l.quantity, l.net_total
    from public.purchase_lines l
    join public.purchases p on p.id = l.purchase_id
    where p.company_id = product_history.company_id
      and p.supplier_id = product_history.supplier_id
      and l.supplier_item_id is not null
      and p.cancelled_at is null and l.removed_at is null and not l.in_doubt
      and p.invoice_date <= product_history.until
      and p.id is distinct from product_history.except_purchase
  ),
  invoices as (
    select
      c.supplier_item_id, c.invoice_date, sum(c.quantity) as quantity,
      row_number() over (
        partition by c.supplier_item_id
        order by c.invoice_date desc, c.created_at desc, c.purchase_id
      ) as newest
    from counted c
    group by c.supplier_item_id, c.purchase_id, c.invoice_date, c.created_at
  ),
  paid as (
    select distinct on (c.supplier_item_id)
      c.supplier_item_id, c.invoice_date,
      sum(c.net_total) as total, sum(c.quantity) as quantity
    from counted c
    where c.net_total > 0
    group by c.supplier_item_id, c.invoice_date
    order by c.supplier_item_id, c.invoice_date desc
  )
  select
    i.supplier_item_id, max(i.invoice_date),
    array_agg(i.quantity order by i.newest),
    paid.invoice_date, paid.total, paid.quantity
  from invoices i
  left join paid on paid.supplier_item_id = i.supplier_item_id
  where i.newest <= 8
  group by i.supplier_item_id, paid.invoice_date, paid.total, paid.quantity
  order by i.supplier_item_id;
$$;

revoke all on function public.save_purchase(uuid, uuid, integer, jsonb, jsonb) from public, anon, service_role;
revoke all on function public.last_purchases(uuid, uuid[], date, uuid) from public, anon, service_role;
revoke all on function public.product_history(uuid, uuid, date, uuid) from public, anon, service_role;
grant execute on function public.save_purchase(uuid, uuid, integer, jsonb, jsonb) to authenticated;
grant execute on function public.last_purchases(uuid, uuid[], date, uuid) to authenticated;
grant execute on function public.product_history(uuid, uuid, date, uuid) to authenticated;
