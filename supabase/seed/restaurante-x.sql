-- Synthetic seed: the fictitious Restaurante X (ADR 0004). Run as postgres by
-- supabase/seed/run.ts, after it created or found the two demo accounts
-- through the Auth Admin API; their ids arrive as psql variables.
--
-- Puts the demo company back to the seed state, touching ONLY rows whose
-- company_id is the demo id (de300000-...-0001): the company itself, its
-- memberships, its invites, its items and their packages. Never e2e- or pgtap- data, never another
-- company. Prints one line saying what changed; running it twice changes
-- nothing the second time.
--
--   Restaurante X (de300000-0000-4000-8000-000000000001)
--     demo-dono@restaurante-x.test   owner
--     demo-admin@restaurante-x.test  admin
--     5 items and their packages, all invented (see seed_items below)

select set_config('seed.owner_id', :'owner_id', false);
select set_config('seed.admin_id', :'admin_id', false);

-- Session temp table: psql runs in autocommit, and it is gone when psql exits.
create temp table seed_changes (what text, n int);

do $$
declare
  demo constant uuid := 'de300000-0000-4000-8000-000000000001';
  owner_id constant uuid := current_setting('seed.owner_id')::uuid;
  admin_id constant uuid := current_setting('seed.admin_id')::uuid;
  n int;
begin
  insert into public.companies (id, name)
  values (demo, 'Restaurante X')
  on conflict (id) do update set name = excluded.name
  where public.companies.name is distinct from excluded.name;
  get diagnostics n = row_count;
  insert into seed_changes values ('company written', n);

  -- Invites made while trying the demo. The seed has none.
  delete from public.invites where company_id = demo;
  get diagnostics n = row_count;
  insert into seed_changes values ('invites deleted', n);

  delete from public.memberships
  where company_id = demo and user_id not in (owner_id, admin_id);
  get diagnostics n = row_count;
  insert into seed_changes values ('memberships deleted', n);

  insert into public.memberships (company_id, user_id, role)
  values (demo, owner_id, 'owner'), (demo, admin_id, 'admin')
  on conflict (company_id, user_id) do update set role = excluded.role
  where public.memberships.role is distinct from excluded.role;
  get diagnostics n = row_count;
  insert into seed_changes values ('memberships written', n);
end $$;

-- ---------------------------------------------------------------------------
-- Items and packages (R7). Every value is invented and round.
-- ---------------------------------------------------------------------------

create temp table seed_items (
  id uuid, name text, kind public.item_kind, base_unit public.base_unit,
  unit_size numeric, unit_size_unit public.base_unit, unit_size_status public.data_status,
  loss_percent numeric, loss_status public.data_status, count_package_id uuid
);
insert into seed_items values
  ('de300000-0000-4000-8000-000000000101', 'Ovo', 'purchased', 'un', 50, 'g', 'simulated', 0, 'informed', 'de300000-0000-4000-8000-000000000201'),
  ('de300000-0000-4000-8000-000000000102', 'Leite', 'purchased', 'ml', null, null, null, 0, 'informed', 'de300000-0000-4000-8000-000000000203'),
  ('de300000-0000-4000-8000-000000000103', 'Cogumelo', 'purchased', 'g', null, null, null, 10, 'informed', null),
  ('de300000-0000-4000-8000-000000000104', 'Molho branco', 'prepared', 'g', null, null, null, 0, 'informed', 'de300000-0000-4000-8000-000000000205'),
  ('de300000-0000-4000-8000-000000000105', 'Pão de hambúrguer', 'purchased', 'un', null, null, 'missing', null, 'missing', null);

create temp table seed_packages (
  id uuid, item_id uuid, name text,
  quantity numeric, quantity_status public.data_status, of_package_id uuid
);
insert into seed_packages values
  ('de300000-0000-4000-8000-000000000201', 'de300000-0000-4000-8000-000000000101', 'Bandeja', 30, 'real', null),
  ('de300000-0000-4000-8000-000000000202', 'de300000-0000-4000-8000-000000000101', 'Caixa', 12, 'real', 'de300000-0000-4000-8000-000000000201'),
  ('de300000-0000-4000-8000-000000000203', 'de300000-0000-4000-8000-000000000102', 'Caixinha', 1000, 'real', null),
  ('de300000-0000-4000-8000-000000000204', 'de300000-0000-4000-8000-000000000102', 'Fardo', 12, 'real', 'de300000-0000-4000-8000-000000000203'),
  ('de300000-0000-4000-8000-000000000205', 'de300000-0000-4000-8000-000000000104', 'Pote', 4000, 'real', null),
  ('de300000-0000-4000-8000-000000000206', 'de300000-0000-4000-8000-000000000104', 'Concha', 60, 'simulated', null);

do $$
declare
  demo constant uuid := 'de300000-0000-4000-8000-000000000001';
  n int;
begin
  -- Links to what is about to be deleted.
  update public.items set count_package_id = null
  where company_id = demo and count_package_id is not null
    and count_package_id not in (select id from seed_packages);
  update public.item_packages set of_package_id = null
  where company_id = demo and of_package_id is not null
    and of_package_id not in (select id from seed_packages);

  -- Items and packages made while trying the demo.
  delete from public.item_packages
  where company_id = demo and id not in (select id from seed_packages);
  get diagnostics n = row_count;
  insert into seed_changes values ('packages deleted', n);

  delete from public.items
  where company_id = demo and id not in (select id from seed_items);
  get diagnostics n = row_count;
  insert into seed_changes values ('items deleted', n);

  -- Renamed rows step aside first, so two swapped names do not collide.
  update public.items i set name = i.id::text
  from seed_items s where s.id = i.id and s.name <> i.name;
  update public.item_packages p set name = p.id::text
  from seed_packages s where s.id = p.id and s.name <> p.name;

  -- count_package_id comes last: the packages must exist first.
  insert into public.items (
    id, company_id, name, kind, base_unit,
    unit_size, unit_size_unit, unit_size_status, loss_percent, loss_status
  )
  select id, demo, name, kind, base_unit,
    unit_size, unit_size_unit, unit_size_status, loss_percent, loss_status
  from seed_items
  on conflict (id) do update set
    name = excluded.name, kind = excluded.kind, base_unit = excluded.base_unit,
    unit_size = excluded.unit_size, unit_size_unit = excluded.unit_size_unit,
    unit_size_status = excluded.unit_size_status,
    loss_percent = excluded.loss_percent, loss_status = excluded.loss_status,
    archived_at = null
  where (
    items.name, items.kind, items.base_unit, items.unit_size, items.unit_size_unit,
    items.unit_size_status, items.loss_percent, items.loss_status, items.archived_at
  ) is distinct from (
    excluded.name, excluded.kind, excluded.base_unit, excluded.unit_size, excluded.unit_size_unit,
    excluded.unit_size_status, excluded.loss_percent, excluded.loss_status, null::timestamptz
  );
  get diagnostics n = row_count;
  insert into seed_changes values ('items written', n);

  insert into public.item_packages (
    id, company_id, item_id, name, quantity, quantity_status, of_package_id
  )
  select id, demo, item_id, name, quantity, quantity_status, of_package_id
  from seed_packages
  on conflict (id) do update set
    name = excluded.name, quantity = excluded.quantity,
    quantity_status = excluded.quantity_status, of_package_id = excluded.of_package_id,
    archived_at = null
  where (
    item_packages.name, item_packages.quantity, item_packages.quantity_status,
    item_packages.of_package_id, item_packages.archived_at
  ) is distinct from (
    excluded.name, excluded.quantity, excluded.quantity_status,
    excluded.of_package_id, null::timestamptz
  );
  get diagnostics n = row_count;
  insert into seed_changes values ('packages written', n);

  update public.items i set count_package_id = s.count_package_id
  from seed_items s
  where s.id = i.id and i.count_package_id is distinct from s.count_package_id;
  get diagnostics n = row_count;
  insert into seed_changes values ('count packages written', n);
end $$;

select string_agg(what || ': ' || n, ', ' order by what) from seed_changes;
