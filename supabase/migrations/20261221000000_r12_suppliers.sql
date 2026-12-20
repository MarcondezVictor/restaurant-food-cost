-- R12: suppliers and what each one sells (modules/suppliers/README.md).
--
-- As in R7: everything is revoked first and only what the app needs is
-- granted back. Nobody deletes: rows are archived and can be restored.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id),
  name text not null
    check (char_length(btrim(name)) >= 1 and char_length(name) <= 120),
  created_at timestamptz not null default now(),
  archived_at timestamptz,
  -- Target of the composite foreign key of supplier_items.
  unique (company_id, id)
);

comment on table public.suppliers is
  'Companies that sell to the restaurant. A company name only: no person, phone, tax number or bank data.';

create table public.supplier_items (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id),
  supplier_id uuid not null,
  item_id uuid not null,
  package_id uuid,
  loose_unit public.base_unit,
  invoice_name text
    check (char_length(btrim(invoice_name)) >= 1 and char_length(invoice_name) <= 120),
  created_at timestamptz not null default now(),
  archived_at timestamptz,
  constraint supplier_items_package_or_loose
    check ((package_id is null) = (loose_unit is not null)),
  -- Supplier and item of the same company, and a package of that item.
  constraint supplier_items_supplier_fkey
    foreign key (company_id, supplier_id) references public.suppliers (company_id, id),
  constraint supplier_items_item_fkey
    foreign key (company_id, item_id) references public.items (company_id, id),
  constraint supplier_items_package_fkey
    foreign key (item_id, package_id) references public.item_packages (item_id, id),
  -- One row for each thing sold, archived ones included: adding it again
  -- brings the same row back, so its purchases keep one history (R13).
  constraint supplier_items_product_key
    unique nulls not distinct (supplier_id, item_id, package_id, loose_unit)
);

comment on table public.supplier_items is
  'What each supplier sells: an item, in one of its packages or loose. No price here: the last one comes from the purchases.';
comment on column public.supplier_items.loose_unit is
  'How a loose product is sold: by weight (g), volume (ml) or unit (un). Empty when it comes in a package.';
comment on column public.supplier_items.invoice_name is
  'How the supplier writes it on the invoice. Optional.';

create index supplier_items_company_id_supplier_id_idx
  on public.supplier_items (company_id, supplier_id);
create index supplier_items_company_id_item_id_idx
  on public.supplier_items (company_id, item_id);
create index supplier_items_item_id_package_id_idx
  on public.supplier_items (item_id, package_id);

-- One active name per company, as for items. Archiving frees the name.
create unique index suppliers_active_name_key
  on public.suppliers (company_id, lower(btrim(name)))
  where archived_at is null;

-- ---------------------------------------------------------------------------
-- Triggers (security invoker)
-- ---------------------------------------------------------------------------

-- The unit of a loose product has to fit the base unit of its item: the same
-- one, or weight or volume for an item in "un" (bananas used by the unit and
-- bought by the kilo). There is no density, so g never fits ml.
--
-- It takes the lock per item of R7 BEFORE it looks, and the check below takes
-- the same one: a new product and a change of the base unit saved at the same
-- time are checked one after the other.
create function public.supplier_items_unit_fits()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  item_unit public.base_unit;
begin
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('item_packages:' || new.item_id::text, 0)
  );

  select i.base_unit into item_unit from public.items i where i.id = new.item_id;

  -- No item found: the foreign key says so.
  if new.loose_unit <> item_unit and item_unit <> 'un' then
    raise exception using
      errcode = 'check_violation',
      message = 'the loose unit does not fit the base unit of the item',
      constraint = 'supplier_items_unit_fits';
  end if;

  return new;
end;
$$;

create trigger supplier_items_unit_fits
before insert on public.supplier_items
for each row execute function public.supplier_items_unit_fits();

-- An item that is or was in the catalog keeps its base unit, the same rule
-- packages have: what was said about it was said in that unit.
create function public.items_base_unit_locked_by_suppliers()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('item_packages:' || new.id::text, 0)
  );

  if exists (select 1 from public.supplier_items s where s.item_id = new.id) then
    raise exception using
      errcode = 'check_violation',
      message = 'the base unit cannot change after a supplier sells the item',
      constraint = 'items_base_unit_locked_by_suppliers';
  end if;

  return new;
end;
$$;

create trigger items_base_unit_locked_by_suppliers
before update of base_unit on public.items
for each row
when (old.base_unit is distinct from new.base_unit)
execute function public.items_base_unit_locked_by_suppliers();

create trigger suppliers_stamp_archived_at
before update of archived_at on public.suppliers
for each row execute function public.stamp_archived_at();

create trigger supplier_items_stamp_archived_at
before update of archived_at on public.supplier_items
for each row execute function public.stamp_archived_at();

revoke all on function public.supplier_items_unit_fits() from public, anon, authenticated, service_role;
revoke all on function public.items_base_unit_locked_by_suppliers() from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Grants (no delete; what a product is never changes, only its invoice name)
-- ---------------------------------------------------------------------------

revoke all on table public.suppliers from public, anon, authenticated, service_role;
revoke all on table public.supplier_items from public, anon, authenticated, service_role;

grant select on table public.suppliers to authenticated;
grant insert (company_id, name) on table public.suppliers to authenticated;
grant update (name, archived_at) on table public.suppliers to authenticated;

grant select on table public.supplier_items to authenticated;
grant insert (
  company_id, supplier_id, item_id, package_id, loose_unit, invoice_name
) on table public.supplier_items to authenticated;
grant update (invoice_name, archived_at) on table public.supplier_items to authenticated;

-- ---------------------------------------------------------------------------
-- Row Level Security: every member reads, owner and admin write
-- ---------------------------------------------------------------------------

alter table public.suppliers enable row level security;
alter table public.supplier_items enable row level security;

create policy suppliers_select_member
on public.suppliers for select to authenticated
using (access.is_member(company_id));

create policy suppliers_insert_owner_admin
on public.suppliers for insert to authenticated
with check (access.has_role(company_id, 'owner', 'admin'));

create policy suppliers_update_owner_admin
on public.suppliers for update to authenticated
using (access.has_role(company_id, 'owner', 'admin'))
with check (access.has_role(company_id, 'owner', 'admin'));

create policy supplier_items_select_member
on public.supplier_items for select to authenticated
using (access.is_member(company_id));

create policy supplier_items_insert_owner_admin
on public.supplier_items for insert to authenticated
with check (access.has_role(company_id, 'owner', 'admin'));

create policy supplier_items_update_owner_admin
on public.supplier_items for update to authenticated
using (access.has_role(company_id, 'owner', 'admin'))
with check (access.has_role(company_id, 'owner', 'admin'));
