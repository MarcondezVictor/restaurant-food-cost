-- R7: items and their packages (ADR 0002, ADR 0012, modules/items/README.md).
--
-- Supabase grants ALL on new public tables and EXECUTE on new functions by
-- default. Every object below revokes that first and grants back only what
-- the app needs. Nobody deletes: rows are archived and can be restored.

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------

create type public.item_kind as enum ('purchased', 'prepared');
create type public.base_unit as enum ('g', 'ml', 'un');

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

-- Numbers have an upper limit on purpose: in Postgres 'NaN' and 'Infinity'
-- are above zero, and only an upper limit keeps them out.

create table public.items (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id),
  name text not null
    check (char_length(btrim(name)) >= 1 and char_length(name) <= 120),
  kind public.item_kind not null,
  base_unit public.base_unit not null,
  unit_size numeric check (unit_size > 0 and unit_size <= 1000000),
  unit_size_unit public.base_unit check (unit_size_unit <> 'un'),
  unit_size_status public.data_status,
  loss_percent numeric check (loss_percent >= 0 and loss_percent <= 90),
  loss_status public.data_status not null default 'missing',
  count_package_id uuid,
  created_at timestamptz not null default now(),
  archived_at timestamptz,
  -- Target of the composite foreign key of item_packages.
  unique (company_id, id),
  constraint items_loss_matches_status
    check ((loss_percent is null) = (loss_status = 'missing')),
  -- Only an item counted in units has a size per unit. For g and ml the
  -- question does not apply, so there is no status either.
  constraint items_unit_size_matches_status check (
    case
      when base_unit = 'un' then
        unit_size_status is not null
        and (unit_size is null) = (unit_size_status = 'missing')
        and (unit_size is null) = (unit_size_unit is null)
      else
        unit_size is null and unit_size_unit is null and unit_size_status is null
    end
  )
);

comment on table public.items is
  'What the restaurant buys or prepares. Quantities of an item are always in its base unit.';
comment on column public.items.unit_size is
  'Weight or volume of one unit, in unit_size_unit. Only when base_unit is un.';
comment on column public.items.loss_percent is
  'What is thrown away before use, 0 to 90. No loss is 0, never empty.';
comment on column public.items.count_package_id is
  'Package used for counting. Empty: counted in the base unit.';

create table public.item_packages (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id),
  item_id uuid not null,
  name text not null
    check (char_length(btrim(name)) >= 1 and char_length(name) <= 60),
  quantity numeric check (quantity > 0 and quantity <= 1000000),
  quantity_status public.data_status not null default 'missing',
  of_package_id uuid,
  created_at timestamptz not null default now(),
  archived_at timestamptz,
  -- Target of the composite foreign keys below.
  unique (item_id, id),
  constraint item_packages_quantity_matches_status
    check ((quantity is null) = (quantity_status = 'missing')),
  -- Same company as the item.
  constraint item_packages_item_fkey
    foreign key (company_id, item_id) references public.items (company_id, id),
  -- The package inside belongs to the same item.
  constraint item_packages_of_package_fkey
    foreign key (item_id, of_package_id) references public.item_packages (item_id, id)
);

comment on table public.item_packages is
  'Packages of an item, nested (box, tray, unit). The size in base units is computed, never stored here.';
comment on column public.item_packages.quantity is
  'How many fit inside: of of_package_id, or of the base unit when it is empty.';

alter table public.items
  add constraint items_count_package_fkey
  foreign key (id, count_package_id) references public.item_packages (item_id, id);

create index item_packages_company_id_item_id_idx
  on public.item_packages (company_id, item_id);
create index item_packages_of_package_idx
  on public.item_packages (item_id, of_package_id);

-- One active name per company, and per item for packages. Capital letters and
-- spaces at the ends do not make a different name. Archiving frees the name.
create unique index items_active_name_key
  on public.items (company_id, lower(btrim(name)))
  where archived_at is null;
create unique index item_packages_active_name_key
  on public.item_packages (item_id, lower(btrim(name)))
  where archived_at is null;

-- ---------------------------------------------------------------------------
-- Triggers (security invoker)
-- ---------------------------------------------------------------------------

-- One lock per item, the same in the two checks below and held until the
-- transaction ends. Each check takes it BEFORE it looks at the packages, so
-- two people saving at the same time are checked one after the other. In READ
-- COMMITTED (the Data API default) the look that follows the lock sees what
-- the other transaction committed.
-- Runs after every insert, even with nothing inside, because the lock is also
-- what makes a change of the item's base unit wait for a new package.
-- Being an AFTER trigger, it sees every row the statement wrote.
create function public.item_packages_no_cycle()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('item_packages:' || new.item_id::text, 0)
  );

  if exists (
    -- "union" (not "union all") ends the walk if it meets a row twice.
    with recursive inside (id) as (
      select new.of_package_id
      union
      select p.of_package_id
      from public.item_packages p
      join inside i on p.id = i.id
    )
    select 1 from inside where inside.id = new.id
  ) then
    raise exception using
      errcode = 'check_violation',
      message = 'a package cannot contain itself, directly or through others',
      constraint = 'item_packages_no_cycle';
  end if;

  return null;
end;
$$;

create trigger item_packages_no_cycle
after insert or update of item_id, of_package_id on public.item_packages
for each row execute function public.item_packages_no_cycle();

-- "Bag = 5,000" is 5 kg in g and 5 L in ml: with a package, archived or not,
-- another base unit would silently change what it means.
create function public.items_base_unit_locked()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('item_packages:' || new.id::text, 0)
  );

  if exists (select 1 from public.item_packages p where p.item_id = new.id) then
    raise exception using
      errcode = 'check_violation',
      message = 'the base unit cannot change after the item has a package',
      constraint = 'items_base_unit_locked';
  end if;

  return new;
end;
$$;

create trigger items_base_unit_locked
before update of base_unit on public.items
for each row
when (old.base_unit is distinct from new.base_unit)
execute function public.items_base_unit_locked();

-- Archiving stamps the real time, whatever value the client sent. Archiving
-- again keeps the first time; null restores.
create function public.stamp_archived_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.archived_at is not null then
    new.archived_at := coalesce(old.archived_at, pg_catalog.now());
  end if;
  return new;
end;
$$;

create trigger items_stamp_archived_at
before update of archived_at on public.items
for each row execute function public.stamp_archived_at();

create trigger item_packages_stamp_archived_at
before update of archived_at on public.item_packages
for each row execute function public.stamp_archived_at();

revoke all on function public.item_packages_no_cycle() from public, anon, authenticated, service_role;
revoke all on function public.items_base_unit_locked() from public, anon, authenticated, service_role;
revoke all on function public.stamp_archived_at() from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Grants (no delete; id, company_id, item_id and created_at never change)
-- ---------------------------------------------------------------------------

revoke all on table public.items from public, anon, authenticated, service_role;
revoke all on table public.item_packages from public, anon, authenticated, service_role;

grant select on table public.items to authenticated;
grant insert (
  company_id, name, kind, base_unit,
  unit_size, unit_size_unit, unit_size_status, loss_percent, loss_status
) on table public.items to authenticated;
grant update (
  name, kind, base_unit,
  unit_size, unit_size_unit, unit_size_status, loss_percent, loss_status,
  count_package_id, archived_at
) on table public.items to authenticated;

grant select on table public.item_packages to authenticated;
grant insert (
  company_id, item_id, name, quantity, quantity_status, of_package_id
) on table public.item_packages to authenticated;
grant update (
  name, quantity, quantity_status, of_package_id, archived_at
) on table public.item_packages to authenticated;

-- ---------------------------------------------------------------------------
-- Row Level Security: every member reads, owner and admin write
-- ---------------------------------------------------------------------------

alter table public.items enable row level security;
alter table public.item_packages enable row level security;

create policy items_select_member
on public.items for select to authenticated
using (access.is_member(company_id));

create policy items_insert_owner_admin
on public.items for insert to authenticated
with check (access.has_role(company_id, 'owner', 'admin'));

create policy items_update_owner_admin
on public.items for update to authenticated
using (access.has_role(company_id, 'owner', 'admin'))
with check (access.has_role(company_id, 'owner', 'admin'));

create policy item_packages_select_member
on public.item_packages for select to authenticated
using (access.is_member(company_id));

create policy item_packages_insert_owner_admin
on public.item_packages for insert to authenticated
with check (access.has_role(company_id, 'owner', 'admin'));

create policy item_packages_update_owner_admin
on public.item_packages for update to authenticated
using (access.has_role(company_id, 'owner', 'admin'))
with check (access.has_role(company_id, 'owner', 'admin'));
