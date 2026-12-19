-- Synthetic seed: the fictitious Restaurante X (ADR 0004). Run as postgres by
-- supabase/seed/run.ts, after it created or found the two demo accounts
-- through the Auth Admin API; their ids arrive as psql variables.
--
-- Puts the demo company back to the seed state, touching ONLY rows whose
-- company_id is the demo id (de300000-...-0001): the company itself, its
-- memberships, its invites, its items and their packages, its suppliers, what
-- they sell and their invoices. Never e2e- or pgtap- data, never another company. Prints one
-- line saying what changed; running it twice changes nothing the second time.
--
--   Restaurante X (de300000-0000-4000-8000-000000000001)
--     demo-dono@restaurante-x.test   owner
--     demo-admin@restaurante-x.test  admin
--     6 items, their packages, 3 suppliers and 15 invoices, all invented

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
  ('de300000-0000-4000-8000-000000000105', 'Pão de hambúrguer', 'purchased', 'un', null, null, 'missing', null, 'missing', null),
  ('de300000-0000-4000-8000-000000000106', 'Banana', 'purchased', 'un', null, null, 'missing', 30, 'informed', null);

create temp table seed_suppliers (id uuid, name text);
insert into seed_suppliers values
  ('de300000-0000-4000-8000-000000000301', 'Atacado Exemplo'),
  ('de300000-0000-4000-8000-000000000302', 'Hortifruti Exemplo'),
  ('de300000-0000-4000-8000-000000000303', 'Laticínios Exemplo');

create temp table seed_supplier_items (
  id uuid, supplier_id uuid, item_id uuid, package_id uuid,
  loose_unit public.base_unit, invoice_name text
);
insert into seed_supplier_items values
  -- Ovo, caixa. The same item comes from another supplier, in bandeja.
  ('de300000-0000-4000-8000-000000000401', 'de300000-0000-4000-8000-000000000301', 'de300000-0000-4000-8000-000000000101', 'de300000-0000-4000-8000-000000000202', null, 'OVO BCO CX 360'),
  -- Leite, fardo
  ('de300000-0000-4000-8000-000000000402', 'de300000-0000-4000-8000-000000000301', 'de300000-0000-4000-8000-000000000102', 'de300000-0000-4000-8000-000000000204', null, null),
  ('de300000-0000-4000-8000-000000000403', 'de300000-0000-4000-8000-000000000302', 'de300000-0000-4000-8000-000000000101', 'de300000-0000-4000-8000-000000000201', null, null),
  -- Cogumelo, by the kilo
  ('de300000-0000-4000-8000-000000000404', 'de300000-0000-4000-8000-000000000302', 'de300000-0000-4000-8000-000000000103', null, 'g', 'COGUMELO PARIS KG'),
  -- Banana: the recipe uses units, and it is sold by the kilo
  ('de300000-0000-4000-8000-000000000405', 'de300000-0000-4000-8000-000000000302', 'de300000-0000-4000-8000-000000000106', null, 'g', null),
  -- Leite in two packages, from the same supplier
  ('de300000-0000-4000-8000-000000000406', 'de300000-0000-4000-8000-000000000303', 'de300000-0000-4000-8000-000000000102', 'de300000-0000-4000-8000-000000000204', null, 'LEITE INT 12X1L'),
  ('de300000-0000-4000-8000-000000000407', 'de300000-0000-4000-8000-000000000303', 'de300000-0000-4000-8000-000000000102', 'de300000-0000-4000-8000-000000000203', null, null);

-- Invoices (R13). Fixed dates, so running it twice changes nothing.
create temp table seed_purchases (
  id uuid, supplier_id uuid, invoice_date date, number text, total numeric,
  freight numeric, charges numeric, discount numeric,
  state public.purchase_state, cancelled boolean
);
insert into seed_purchases values
  ('de300000-0000-4000-8000-000000000501', 'de300000-0000-4000-8000-000000000301', '2026-11-09', '4101', 684.00, 0, 0, 0, 'checked', false),
  ('de300000-0000-4000-8000-000000000502', 'de300000-0000-4000-8000-000000000301', '2026-11-16', '4137', 758.00, 20, 0, 0, 'checked', false),
  ('de300000-0000-4000-8000-000000000503', 'de300000-0000-4000-8000-000000000301', '2026-11-23', '4172', 724.00, 0, 0, 0, 'checked', false),
  ('de300000-0000-4000-8000-000000000504', 'de300000-0000-4000-8000-000000000301', '2026-11-30', '4209', 992.00, 0, 12, 0, 'checked', false),
  ('de300000-0000-4000-8000-000000000505', 'de300000-0000-4000-8000-000000000301', '2026-12-07', '4248', 730.00, 0, 0, 15, 'checked', false),
  ('de300000-0000-4000-8000-000000000506', 'de300000-0000-4000-8000-000000000301', '2026-12-14', '4290', 806.00, 0, 0, 0, 'checked', false),
  ('de300000-0000-4000-8000-000000000507', 'de300000-0000-4000-8000-000000000302', '2026-11-18', null, 204.00, 0, 0, 0, 'checked', false),
  ('de300000-0000-4000-8000-000000000508', 'de300000-0000-4000-8000-000000000302', '2026-11-25', null, 181.00, 0, 0, 0, 'checked', false),
  ('de300000-0000-4000-8000-000000000509', 'de300000-0000-4000-8000-000000000302', '2026-12-02', null, 104.00, 0, 0, 0, 'checked', false),
  ('de300000-0000-4000-8000-000000000510', 'de300000-0000-4000-8000-000000000302', '2026-12-09', null, 196.50, 0, 0, 0, 'checked', false),
  ('de300000-0000-4000-8000-000000000511', 'de300000-0000-4000-8000-000000000302', '2026-12-16', null, 218.00, 0, 0, 0, 'to_check', false),
  ('de300000-0000-4000-8000-000000000512', 'de300000-0000-4000-8000-000000000303', '2026-11-20', '880', 186.00, 0, 0, 0, 'checked', false),
  ('de300000-0000-4000-8000-000000000513', 'de300000-0000-4000-8000-000000000303', '2026-12-04', '913', 155.50, 0, 0, 0, 'checked', false),
  ('de300000-0000-4000-8000-000000000514', 'de300000-0000-4000-8000-000000000303', '2026-12-18', '947', 214.00, 0, 0, 0, 'checked', false),
  ('de300000-0000-4000-8000-000000000515', 'de300000-0000-4000-8000-000000000301', '2026-12-14', '4290', 806.00, 0, 0, 0, 'to_check', true);

-- `base` is what the database must calculate. Null: not an item, or Banana,
-- with the weight of one still missing.
create temp table seed_purchase_lines (
  id uuid, purchase_id uuid, position integer, supplier_item_id uuid,
  description text, quantity numeric, value numeric, discount numeric,
  price_confirmed boolean, in_doubt boolean, base numeric
);
insert into seed_purchase_lines values
  ('de300000-0000-4000-8000-000000000601', 'de300000-0000-4000-8000-000000000501', 1, 'de300000-0000-4000-8000-000000000401', null, 2, 576.00, 0, false, false, 720),
  ('de300000-0000-4000-8000-000000000602', 'de300000-0000-4000-8000-000000000501', 2, 'de300000-0000-4000-8000-000000000402', null, 2, 108.00, 0, false, false, 24000),
  ('de300000-0000-4000-8000-000000000603', 'de300000-0000-4000-8000-000000000502', 1, 'de300000-0000-4000-8000-000000000401', null, 2, 576.00, 0, false, false, 720),
  ('de300000-0000-4000-8000-000000000604', 'de300000-0000-4000-8000-000000000502', 2, 'de300000-0000-4000-8000-000000000402', null, 3, 162.00, 0, false, false, 36000),
  ('de300000-0000-4000-8000-000000000605', 'de300000-0000-4000-8000-000000000503', 1, 'de300000-0000-4000-8000-000000000401', null, 2, 580.00, 0, false, false, 720),
  ('de300000-0000-4000-8000-000000000606', 'de300000-0000-4000-8000-000000000503', 2, 'de300000-0000-4000-8000-000000000402', null, 2, 108.00, 0, false, false, 24000),
  ('de300000-0000-4000-8000-000000000607', 'de300000-0000-4000-8000-000000000503', 3, null, 'Detergente', null, 36.00, 0, false, false, null),
  ('de300000-0000-4000-8000-000000000608', 'de300000-0000-4000-8000-000000000504', 1, 'de300000-0000-4000-8000-000000000401', null, 3, 870.00, 0, false, false, 1080),
  ('de300000-0000-4000-8000-000000000609', 'de300000-0000-4000-8000-000000000504', 2, 'de300000-0000-4000-8000-000000000402', null, 2, 110.00, 0, false, false, 24000),
  ('de300000-0000-4000-8000-000000000610', 'de300000-0000-4000-8000-000000000505', 1, 'de300000-0000-4000-8000-000000000401', null, 2, 580.00, 0, false, false, 720),
  ('de300000-0000-4000-8000-000000000611', 'de300000-0000-4000-8000-000000000505', 2, 'de300000-0000-4000-8000-000000000402', null, 3, 165.00, 0, false, false, 36000),
  ('de300000-0000-4000-8000-000000000612', 'de300000-0000-4000-8000-000000000506', 1, 'de300000-0000-4000-8000-000000000401', null, 2, 696.00, 0, true, false, 720),
  ('de300000-0000-4000-8000-000000000613', 'de300000-0000-4000-8000-000000000506', 2, 'de300000-0000-4000-8000-000000000402', null, 2, 110.00, 0, false, false, 24000),
  ('de300000-0000-4000-8000-000000000614', 'de300000-0000-4000-8000-000000000507', 1, 'de300000-0000-4000-8000-000000000403', null, 4, 102.00, 0, false, false, 120),
  ('de300000-0000-4000-8000-000000000615', 'de300000-0000-4000-8000-000000000507', 2, 'de300000-0000-4000-8000-000000000404', null, 2000, 72.00, 0, false, false, 2000),
  ('de300000-0000-4000-8000-000000000616', 'de300000-0000-4000-8000-000000000507', 3, 'de300000-0000-4000-8000-000000000405', null, 6000, 30.00, 0, false, false, null),
  ('de300000-0000-4000-8000-000000000617', 'de300000-0000-4000-8000-000000000508', 1, 'de300000-0000-4000-8000-000000000404', null, 1500, 54.00, 0, false, false, 1500),
  ('de300000-0000-4000-8000-000000000618', 'de300000-0000-4000-8000-000000000508', 2, 'de300000-0000-4000-8000-000000000405', null, 5000, 25.00, 0, false, false, null),
  ('de300000-0000-4000-8000-000000000619', 'de300000-0000-4000-8000-000000000508', 3, 'de300000-0000-4000-8000-000000000403', null, 4, 102.00, 0, false, false, 120),
  ('de300000-0000-4000-8000-000000000620', 'de300000-0000-4000-8000-000000000509', 1, 'de300000-0000-4000-8000-000000000404', null, 2000, 74.00, 0, false, false, 2000),
  ('de300000-0000-4000-8000-000000000621', 'de300000-0000-4000-8000-000000000509', 2, 'de300000-0000-4000-8000-000000000405', null, 6000, 30.00, 0, false, false, null),
  ('de300000-0000-4000-8000-000000000622', 'de300000-0000-4000-8000-000000000510', 1, 'de300000-0000-4000-8000-000000000403', null, 4, 104.00, 0, false, false, 120),
  ('de300000-0000-4000-8000-000000000623', 'de300000-0000-4000-8000-000000000510', 2, 'de300000-0000-4000-8000-000000000404', null, 2500, 92.50, 0, false, false, 2500),
  ('de300000-0000-4000-8000-000000000624', 'de300000-0000-4000-8000-000000000510', 3, 'de300000-0000-4000-8000-000000000403', null, 1, 0.00, 0, false, false, 30),
  ('de300000-0000-4000-8000-000000000625', 'de300000-0000-4000-8000-000000000511', 1, 'de300000-0000-4000-8000-000000000404', null, 2000, 74.00, 0, false, false, 2000),
  ('de300000-0000-4000-8000-000000000626', 'de300000-0000-4000-8000-000000000511', 2, 'de300000-0000-4000-8000-000000000405', null, 6000, 36.00, 0, false, true, null),
  ('de300000-0000-4000-8000-000000000627', 'de300000-0000-4000-8000-000000000511', 3, 'de300000-0000-4000-8000-000000000403', null, 4, 104.00, 0, false, false, 120),
  ('de300000-0000-4000-8000-000000000628', 'de300000-0000-4000-8000-000000000512', 1, 'de300000-0000-4000-8000-000000000406', null, 3, 158.40, 0, false, false, 36000),
  ('de300000-0000-4000-8000-000000000629', 'de300000-0000-4000-8000-000000000512', 2, 'de300000-0000-4000-8000-000000000407', null, 6, 27.60, 0, false, false, 6000),
  ('de300000-0000-4000-8000-000000000630', 'de300000-0000-4000-8000-000000000513', 1, 'de300000-0000-4000-8000-000000000406', null, 3, 160.50, 5, false, false, 36000),
  ('de300000-0000-4000-8000-000000000631', 'de300000-0000-4000-8000-000000000514', 1, 'de300000-0000-4000-8000-000000000406', null, 4, 214.00, 0, false, false, 48000),
  ('de300000-0000-4000-8000-000000000632', 'de300000-0000-4000-8000-000000000515', 1, 'de300000-0000-4000-8000-000000000401', null, 2, 696.00, 0, false, false, 720);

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
  -- Invoices made while trying the demo. They point to products.
  delete from public.purchase_lines
  where company_id = demo and id not in (select id from seed_purchase_lines);
  get diagnostics n = row_count;
  insert into seed_changes values ('invoice lines deleted', n);

  delete from public.purchases
  where company_id = demo and id not in (select id from seed_purchases);
  get diagnostics n = row_count;
  insert into seed_changes values ('invoices deleted', n);

  -- Suppliers and products made while trying the demo. They point to items
  -- and packages, so they go first.
  delete from public.supplier_items
  where company_id = demo and id not in (select id from seed_supplier_items);
  get diagnostics n = row_count;
  insert into seed_changes values ('products deleted', n);

  delete from public.suppliers
  where company_id = demo and id not in (select id from seed_suppliers);
  get diagnostics n = row_count;
  insert into seed_changes values ('suppliers deleted', n);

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

  update public.suppliers p set name = p.id::text
  from seed_suppliers s where s.id = p.id and s.name <> p.name;
  insert into public.suppliers (id, company_id, name)
  select id, demo, name from seed_suppliers
  on conflict (id) do update set name = excluded.name, archived_at = null
  where (suppliers.name, suppliers.archived_at)
    is distinct from (excluded.name, null::timestamptz);
  get diagnostics n = row_count;
  insert into seed_changes values ('suppliers written', n);

  insert into public.supplier_items (
    id, company_id, supplier_id, item_id, package_id, loose_unit, invoice_name
  )
  select id, demo, supplier_id, item_id, package_id, loose_unit, invoice_name
  from seed_supplier_items
  on conflict (id) do update set
    invoice_name = excluded.invoice_name, archived_at = null
  where (supplier_items.invoice_name, supplier_items.archived_at)
    is distinct from (excluded.invoice_name, null::timestamptz);
  get diagnostics n = row_count;
  insert into seed_changes values ('products written', n);

  -- Changed numbers step aside first, so two swapped ones do not collide.
  update public.purchases p set number = null
  from seed_purchases s
  where s.id = p.id and p.number is not null and p.number is distinct from s.number;
  insert into public.purchases (
    id, company_id, supplier_id, invoice_date, number, total,
    freight, charges, discount, state, created_at, cancelled_at
  )
  select id, demo, supplier_id, invoice_date, number, total,
    freight, charges, discount, state,
    invoice_date + time '15:00', case when cancelled then invoice_date + time '15:05' end
  from seed_purchases
  -- The cancelled one has the number of another.
  order by cancelled desc
  on conflict (id) do update set
    invoice_date = excluded.invoice_date, number = excluded.number, total = excluded.total,
    freight = excluded.freight, charges = excluded.charges, discount = excluded.discount,
    state = excluded.state, repeat_confirmed = false, cancelled_at = excluded.cancelled_at
  where (
    purchases.invoice_date, purchases.number, purchases.total, purchases.freight,
    purchases.charges, purchases.discount, purchases.state, purchases.repeat_confirmed,
    purchases.cancelled_at is null
  ) is distinct from (
    excluded.invoice_date, excluded.number, excluded.total, excluded.freight,
    excluded.charges, excluded.discount, excluded.state, false,
    excluded.cancelled_at is null
  );
  get diagnostics n = row_count;
  insert into seed_changes values ('invoices written', n);

  insert into public.purchase_lines (
    id, company_id, purchase_id, supplier_id, position, supplier_item_id,
    description, quantity, value, discount, price_confirmed, in_doubt
  )
  select l.id, demo, l.purchase_id, p.supplier_id, l.position, l.supplier_item_id,
    l.description, l.quantity, l.value, l.discount, l.price_confirmed, l.in_doubt
  from seed_purchase_lines l
  join seed_purchases p on p.id = l.purchase_id
  on conflict (id) do update set
    position = excluded.position, description = excluded.description,
    quantity = excluded.quantity, value = excluded.value, discount = excluded.discount,
    price_confirmed = excluded.price_confirmed, quantity_confirmed = false,
    in_doubt = excluded.in_doubt, removed_at = null
  where (
    purchase_lines.position, purchase_lines.description, purchase_lines.quantity,
    purchase_lines.value, purchase_lines.discount, purchase_lines.price_confirmed,
    purchase_lines.quantity_confirmed, purchase_lines.in_doubt, purchase_lines.removed_at
  ) is distinct from (
    excluded.position, excluded.description, excluded.quantity,
    excluded.value, excluded.discount, excluded.price_confirmed,
    false, excluded.in_doubt, null::timestamptz
  );
  get diagnostics n = row_count;
  insert into seed_changes values ('invoice lines written', n);

  -- Saved while a package or a weight was different: calculate it again.
  update public.purchase_lines l set quantity = l.quantity
  from seed_purchase_lines s
  where s.id = l.id and l.base_quantity is distinct from s.base;
  get diagnostics n = row_count;
  insert into seed_changes values ('invoice quantities written', n);
end $$;

select string_agg(what || ': ' || n, ', ' order by what) from seed_changes;
