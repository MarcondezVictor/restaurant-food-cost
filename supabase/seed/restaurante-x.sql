-- Synthetic seed: the fictitious Restaurante X (ADR 0004). Run as postgres by
-- supabase/seed/run.ts, after it created or found the two demo accounts
-- through the Auth Admin API; their ids arrive as psql variables.
--
-- Puts the demo company back to the seed state, touching ONLY rows whose
-- company_id is the demo id (de300000-...-0001): the company itself, its
-- memberships, its invites, its items and their packages, its suppliers, what
-- they sell, their invoices, its places, its counts, its recipes and what was
-- not sold. Never e2e- or pgtap- data, never another company. Prints one line
-- saying what changed; running it twice changes nothing the second time.
--
--   Restaurante X (de300000-0000-4000-8000-000000000001)
--     demo-dono@restaurante-x.test   owner
--     demo-admin@restaurante-x.test  admin
--     16 items, their packages, 4 suppliers, 19 invoices, 3 places, 3 counts,
--     4 recipes, and 3 things that left the stock and were not sold, all invented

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
  id uuid, name text, kind public.item_kind, item_group public.item_group,
  base_unit public.base_unit,
  unit_size numeric, unit_size_unit public.base_unit, unit_size_status public.data_status,
  loss_percent numeric, loss_status public.data_status, count_package_id uuid
);
insert into seed_items values
  ('de300000-0000-4000-8000-000000000101', 'Ovo', 'purchased', 'food', 'un', 50, 'g', 'simulated', 0, 'informed', 'de300000-0000-4000-8000-000000000201'),
  ('de300000-0000-4000-8000-000000000102', 'Leite', 'purchased', 'food', 'ml', null, null, null, 0, 'informed', 'de300000-0000-4000-8000-000000000203'),
  ('de300000-0000-4000-8000-000000000103', 'Cogumelo', 'purchased', 'food', 'g', null, null, null, 10, 'informed', null),
  ('de300000-0000-4000-8000-000000000104', 'Molho branco', 'prepared', 'food', 'g', null, null, null, 0, 'informed', 'de300000-0000-4000-8000-000000000205'),
  ('de300000-0000-4000-8000-000000000105', 'Pão de hambúrguer', 'purchased', null, 'un', null, null, 'missing', null, 'missing', null),
  ('de300000-0000-4000-8000-000000000106', 'Banana', 'purchased', 'food', 'un', null, null, 'missing', 30, 'informed', null),
  -- Sold as they arrive
  ('de300000-0000-4000-8000-000000000107', 'Refrigerante', 'purchased', 'beverage', 'un', null, null, 'missing', 0, 'informed', null),
  ('de300000-0000-4000-8000-000000000108', 'Cerveja', 'purchased', 'beverage', 'un', null, null, 'missing', 0, 'informed', 'de300000-0000-4000-8000-000000000208'),
  ('de300000-0000-4000-8000-000000000109', 'Guardanapo', 'purchased', 'other', 'un', null, null, 'missing', 0, 'informed', 'de300000-0000-4000-8000-000000000209'),
  ('de300000-0000-4000-8000-000000000110', 'Manteiga', 'purchased', 'food', 'g', null, null, null, 0, 'informed', null),
  ('de300000-0000-4000-8000-000000000111', 'Farinha', 'purchased', 'food', 'g', null, null, null, 0, 'informed', 'de300000-0000-4000-8000-000000000210'),
  -- Bought by the kilo and cut in the house. The loss is for when it goes
  -- clean into a recipe; the portions do not use it.
  ('de300000-0000-4000-8000-000000000112', 'Carne em peça', 'purchased', 'food', 'g', null, null, null, 20, 'informed', null),
  ('de300000-0000-4000-8000-000000000113', 'Porção de carne', 'prepared', 'food', 'un', 250, 'g', 'informed', 0, 'informed', null),
  ('de300000-0000-4000-8000-000000000114', 'Carne moída', 'prepared', 'food', 'g', null, null, null, 0, 'informed', null),
  ('de300000-0000-4000-8000-000000000115', 'Molho de cogumelo', 'prepared', 'food', 'g', null, null, null, 0, 'informed', null),
  -- Nobody said how it is made yet
  ('de300000-0000-4000-8000-000000000116', 'Arroz cozido', 'prepared', 'food', 'g', null, null, null, 0, 'informed', null);

create temp table seed_suppliers (id uuid, name text);
insert into seed_suppliers values
  ('de300000-0000-4000-8000-000000000301', 'Atacado Exemplo'),
  ('de300000-0000-4000-8000-000000000302', 'Hortifruti Exemplo'),
  ('de300000-0000-4000-8000-000000000303', 'Laticínios Exemplo'),
  ('de300000-0000-4000-8000-000000000304', 'Açougue Exemplo');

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
  ('de300000-0000-4000-8000-000000000407', 'de300000-0000-4000-8000-000000000303', 'de300000-0000-4000-8000-000000000102', 'de300000-0000-4000-8000-000000000203', null, null),
  ('de300000-0000-4000-8000-000000000408', 'de300000-0000-4000-8000-000000000303', 'de300000-0000-4000-8000-000000000110', null, 'g', 'MANTEIGA KG'),
  ('de300000-0000-4000-8000-000000000409', 'de300000-0000-4000-8000-000000000301', 'de300000-0000-4000-8000-000000000111', 'de300000-0000-4000-8000-000000000210', null, null),
  ('de300000-0000-4000-8000-000000000410', 'de300000-0000-4000-8000-000000000304', 'de300000-0000-4000-8000-000000000112', null, 'g', null);

-- Invoices (R13). Fixed dates, so running it twice changes nothing.
-- `arrival_date`: only when the goods came on another day (#113).
create temp table seed_purchases (
  id uuid, supplier_id uuid, invoice_date date, number text, total numeric,
  freight numeric, charges numeric, discount numeric,
  state public.purchase_state, cancelled boolean, arrival_date date
);
insert into seed_purchases (
  id, supplier_id, invoice_date, number, total, freight, charges, discount, state, cancelled
) values
  ('de300000-0000-4000-8000-000000000501', 'de300000-0000-4000-8000-000000000301', '2026-11-09', '4101', 684.00, 0, 0, 0, 'checked', false),
  ('de300000-0000-4000-8000-000000000502', 'de300000-0000-4000-8000-000000000301', '2026-11-16', '4137', 758.00, 20, 0, 0, 'checked', false),
  ('de300000-0000-4000-8000-000000000503', 'de300000-0000-4000-8000-000000000301', '2026-11-23', '4172', 724.00, 0, 0, 0, 'checked', false),
  ('de300000-0000-4000-8000-000000000504', 'de300000-0000-4000-8000-000000000301', '2026-11-30', '4209', 992.00, 0, 12, 0, 'checked', false),
  ('de300000-0000-4000-8000-000000000505', 'de300000-0000-4000-8000-000000000301', '2026-12-07', '4248', 730.00, 0, 0, 15, 'checked', false),
  ('de300000-0000-4000-8000-000000000506', 'de300000-0000-4000-8000-000000000301', '2026-12-14', '4290', 830.00, 20, 12, 8, 'checked', false),
  ('de300000-0000-4000-8000-000000000507', 'de300000-0000-4000-8000-000000000302', '2026-11-18', null, 204.00, 0, 0, 0, 'checked', false),
  ('de300000-0000-4000-8000-000000000508', 'de300000-0000-4000-8000-000000000302', '2026-11-25', null, 181.00, 0, 0, 0, 'checked', false),
  ('de300000-0000-4000-8000-000000000509', 'de300000-0000-4000-8000-000000000302', '2026-12-02', null, 104.00, 0, 0, 0, 'checked', false),
  ('de300000-0000-4000-8000-000000000510', 'de300000-0000-4000-8000-000000000302', '2026-12-09', null, 196.50, 0, 0, 0, 'checked', false),
  ('de300000-0000-4000-8000-000000000511', 'de300000-0000-4000-8000-000000000302', '2026-12-16', null, 218.00, 0, 0, 0, 'to_check', false),
  ('de300000-0000-4000-8000-000000000512', 'de300000-0000-4000-8000-000000000303', '2026-11-20', '880', 186.00, 0, 0, 0, 'checked', false),
  ('de300000-0000-4000-8000-000000000513', 'de300000-0000-4000-8000-000000000303', '2026-12-04', '913', 155.50, 0, 0, 0, 'checked', false),
  ('de300000-0000-4000-8000-000000000514', 'de300000-0000-4000-8000-000000000303', '2026-12-18', '947', 224.00, 10, 0, 0, 'checked', false),
  ('de300000-0000-4000-8000-000000000515', 'de300000-0000-4000-8000-000000000301', '2026-12-14', '4290', 806.00, 0, 0, 0, 'to_check', true),
  ('de300000-0000-4000-8000-000000000516', 'de300000-0000-4000-8000-000000000303', '2026-12-11', '930', 84.00, 0, 0, 0, 'checked', false),
  ('de300000-0000-4000-8000-000000000517', 'de300000-0000-4000-8000-000000000301', '2026-12-16', '4301', 60.00, 0, 0, 0, 'checked', false),
  ('de300000-0000-4000-8000-000000000518', 'de300000-0000-4000-8000-000000000304', '2026-11-27', null, 760.00, 0, 0, 0, 'checked', false),
  ('de300000-0000-4000-8000-000000000519', 'de300000-0000-4000-8000-000000000304', '2026-12-11', null, 800.00, 0, 0, 0, 'checked', false);
-- Dated the day before the count of 2026-12-20, it arrived the day after: it
-- is in no period yet.
insert into seed_purchases values
  ('de300000-0000-4000-8000-000000000520', 'de300000-0000-4000-8000-000000000304', '2026-12-19', null, 400.00, 0, 0, 0, 'checked', false, '2026-12-21');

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
  ('de300000-0000-4000-8000-000000000632', 'de300000-0000-4000-8000-000000000515', 1, 'de300000-0000-4000-8000-000000000401', null, 2, 696.00, 0, false, false, 720),
  ('de300000-0000-4000-8000-000000000633', 'de300000-0000-4000-8000-000000000516', 1, 'de300000-0000-4000-8000-000000000408', null, 2000, 84.00, 0, false, false, 2000),
  ('de300000-0000-4000-8000-000000000634', 'de300000-0000-4000-8000-000000000517', 1, 'de300000-0000-4000-8000-000000000409', null, 2, 60.00, 0, false, false, 10000),
  ('de300000-0000-4000-8000-000000000635', 'de300000-0000-4000-8000-000000000518', 1, 'de300000-0000-4000-8000-000000000410', null, 20000, 760.00, 0, false, false, 20000),
  ('de300000-0000-4000-8000-000000000636', 'de300000-0000-4000-8000-000000000519', 1, 'de300000-0000-4000-8000-000000000410', null, 20000, 800.00, 0, false, false, 20000),
  ('de300000-0000-4000-8000-000000000637', 'de300000-0000-4000-8000-000000000520', 1, 'de300000-0000-4000-8000-000000000410', null, 10000, 400.00, 0, false, false, 10000);

-- Places and counts (R23). The second count is partial: the bread, and the milk
-- of the bar, were not counted. The third is complete, with more mushroom than
-- came in. `base` is what the database must calculate.
create temp table seed_places (id uuid, name text, position integer);
insert into seed_places values
  ('de300000-0000-4000-8000-000000000701', 'Câmara fria', 1),
  ('de300000-0000-4000-8000-000000000702', 'Estoque seco', 2),
  ('de300000-0000-4000-8000-000000000703', 'Bar', 3);

create temp table seed_counts (id uuid, count_date date);
insert into seed_counts values
  ('de300000-0000-4000-8000-000000000801', '2026-11-22'),
  ('de300000-0000-4000-8000-000000000802', '2026-12-13'),
  ('de300000-0000-4000-8000-000000000803', '2026-12-20');

-- The first count is also what is kept in each place, in this order.
create temp table seed_count_lines (id uuid, count_id uuid, item_id uuid, place_id uuid);
insert into seed_count_lines values
  ('de300000-0000-4000-8000-000000001001', 'de300000-0000-4000-8000-000000000801', 'de300000-0000-4000-8000-000000000101', 'de300000-0000-4000-8000-000000000701'),
  ('de300000-0000-4000-8000-000000001002', 'de300000-0000-4000-8000-000000000801', 'de300000-0000-4000-8000-000000000102', 'de300000-0000-4000-8000-000000000701'),
  ('de300000-0000-4000-8000-000000001003', 'de300000-0000-4000-8000-000000000801', 'de300000-0000-4000-8000-000000000103', 'de300000-0000-4000-8000-000000000701'),
  ('de300000-0000-4000-8000-000000001004', 'de300000-0000-4000-8000-000000000801', 'de300000-0000-4000-8000-000000000104', 'de300000-0000-4000-8000-000000000701'),
  ('de300000-0000-4000-8000-000000001005', 'de300000-0000-4000-8000-000000000801', 'de300000-0000-4000-8000-000000000102', 'de300000-0000-4000-8000-000000000702'),
  ('de300000-0000-4000-8000-000000001006', 'de300000-0000-4000-8000-000000000801', 'de300000-0000-4000-8000-000000000105', 'de300000-0000-4000-8000-000000000702'),
  ('de300000-0000-4000-8000-000000001007', 'de300000-0000-4000-8000-000000000801', 'de300000-0000-4000-8000-000000000102', 'de300000-0000-4000-8000-000000000703'),
  ('de300000-0000-4000-8000-000000001008', 'de300000-0000-4000-8000-000000000801', 'de300000-0000-4000-8000-000000000106', 'de300000-0000-4000-8000-000000000703'),
  ('de300000-0000-4000-8000-000000001011', 'de300000-0000-4000-8000-000000000802', 'de300000-0000-4000-8000-000000000101', 'de300000-0000-4000-8000-000000000701'),
  ('de300000-0000-4000-8000-000000001012', 'de300000-0000-4000-8000-000000000802', 'de300000-0000-4000-8000-000000000102', 'de300000-0000-4000-8000-000000000701'),
  ('de300000-0000-4000-8000-000000001013', 'de300000-0000-4000-8000-000000000802', 'de300000-0000-4000-8000-000000000103', 'de300000-0000-4000-8000-000000000701'),
  ('de300000-0000-4000-8000-000000001014', 'de300000-0000-4000-8000-000000000802', 'de300000-0000-4000-8000-000000000104', 'de300000-0000-4000-8000-000000000701'),
  ('de300000-0000-4000-8000-000000001015', 'de300000-0000-4000-8000-000000000802', 'de300000-0000-4000-8000-000000000102', 'de300000-0000-4000-8000-000000000702'),
  ('de300000-0000-4000-8000-000000001016', 'de300000-0000-4000-8000-000000000802', 'de300000-0000-4000-8000-000000000105', 'de300000-0000-4000-8000-000000000702'),
  ('de300000-0000-4000-8000-000000001017', 'de300000-0000-4000-8000-000000000802', 'de300000-0000-4000-8000-000000000102', 'de300000-0000-4000-8000-000000000703'),
  ('de300000-0000-4000-8000-000000001018', 'de300000-0000-4000-8000-000000000802', 'de300000-0000-4000-8000-000000000106', 'de300000-0000-4000-8000-000000000703'),
  ('de300000-0000-4000-8000-000000001021', 'de300000-0000-4000-8000-000000000803', 'de300000-0000-4000-8000-000000000101', 'de300000-0000-4000-8000-000000000701'),
  ('de300000-0000-4000-8000-000000001022', 'de300000-0000-4000-8000-000000000803', 'de300000-0000-4000-8000-000000000102', 'de300000-0000-4000-8000-000000000701'),
  ('de300000-0000-4000-8000-000000001023', 'de300000-0000-4000-8000-000000000803', 'de300000-0000-4000-8000-000000000103', 'de300000-0000-4000-8000-000000000701'),
  ('de300000-0000-4000-8000-000000001024', 'de300000-0000-4000-8000-000000000803', 'de300000-0000-4000-8000-000000000104', 'de300000-0000-4000-8000-000000000701'),
  ('de300000-0000-4000-8000-000000001025', 'de300000-0000-4000-8000-000000000803', 'de300000-0000-4000-8000-000000000102', 'de300000-0000-4000-8000-000000000702'),
  ('de300000-0000-4000-8000-000000001026', 'de300000-0000-4000-8000-000000000803', 'de300000-0000-4000-8000-000000000105', 'de300000-0000-4000-8000-000000000702'),
  ('de300000-0000-4000-8000-000000001027', 'de300000-0000-4000-8000-000000000803', 'de300000-0000-4000-8000-000000000102', 'de300000-0000-4000-8000-000000000703'),
  ('de300000-0000-4000-8000-000000001028', 'de300000-0000-4000-8000-000000000803', 'de300000-0000-4000-8000-000000000106', 'de300000-0000-4000-8000-000000000703');

create temp table seed_count_amounts (
  id uuid, line_id uuid, item_id uuid, package_id uuid, quantity numeric, base numeric
);
insert into seed_count_amounts values
  ('de300000-0000-4000-8000-000000001101', 'de300000-0000-4000-8000-000000001001', 'de300000-0000-4000-8000-000000000101', 'de300000-0000-4000-8000-000000000202', 1, 360),
  ('de300000-0000-4000-8000-000000001102', 'de300000-0000-4000-8000-000000001001', 'de300000-0000-4000-8000-000000000101', 'de300000-0000-4000-8000-000000000201', 3, 90),
  ('de300000-0000-4000-8000-000000001103', 'de300000-0000-4000-8000-000000001001', 'de300000-0000-4000-8000-000000000101', null, 10, 10),
  ('de300000-0000-4000-8000-000000001104', 'de300000-0000-4000-8000-000000001002', 'de300000-0000-4000-8000-000000000102', 'de300000-0000-4000-8000-000000000203', 3, 3000),
  ('de300000-0000-4000-8000-000000001105', 'de300000-0000-4000-8000-000000001002', 'de300000-0000-4000-8000-000000000102', null, 500, 500),
  ('de300000-0000-4000-8000-000000001106', 'de300000-0000-4000-8000-000000001003', 'de300000-0000-4000-8000-000000000103', null, 1500, 1500),
  ('de300000-0000-4000-8000-000000001107', 'de300000-0000-4000-8000-000000001004', 'de300000-0000-4000-8000-000000000104', 'de300000-0000-4000-8000-000000000205', 1, 4000),
  ('de300000-0000-4000-8000-000000001108', 'de300000-0000-4000-8000-000000001004', 'de300000-0000-4000-8000-000000000104', null, 500, 500),
  ('de300000-0000-4000-8000-000000001109', 'de300000-0000-4000-8000-000000001005', 'de300000-0000-4000-8000-000000000102', 'de300000-0000-4000-8000-000000000204', 1, 12000),
  ('de300000-0000-4000-8000-000000001110', 'de300000-0000-4000-8000-000000001006', 'de300000-0000-4000-8000-000000000105', null, 40, 40),
  ('de300000-0000-4000-8000-000000001111', 'de300000-0000-4000-8000-000000001007', 'de300000-0000-4000-8000-000000000102', 'de300000-0000-4000-8000-000000000203', 2, 2000),
  ('de300000-0000-4000-8000-000000001112', 'de300000-0000-4000-8000-000000001008', 'de300000-0000-4000-8000-000000000106', null, 24, 24),
  ('de300000-0000-4000-8000-000000001113', 'de300000-0000-4000-8000-000000001011', 'de300000-0000-4000-8000-000000000101', 'de300000-0000-4000-8000-000000000201', 2, 60),
  ('de300000-0000-4000-8000-000000001114', 'de300000-0000-4000-8000-000000001012', 'de300000-0000-4000-8000-000000000102', 'de300000-0000-4000-8000-000000000203', 4, 4000),
  ('de300000-0000-4000-8000-000000001115', 'de300000-0000-4000-8000-000000001013', 'de300000-0000-4000-8000-000000000103', null, 0, 0),
  ('de300000-0000-4000-8000-000000001116', 'de300000-0000-4000-8000-000000001014', 'de300000-0000-4000-8000-000000000104', 'de300000-0000-4000-8000-000000000205', 1, 4000),
  ('de300000-0000-4000-8000-000000001117', 'de300000-0000-4000-8000-000000001014', 'de300000-0000-4000-8000-000000000104', 'de300000-0000-4000-8000-000000000206', 3, 180),
  ('de300000-0000-4000-8000-000000001118', 'de300000-0000-4000-8000-000000001015', 'de300000-0000-4000-8000-000000000102', 'de300000-0000-4000-8000-000000000204', 2, 24000),
  ('de300000-0000-4000-8000-000000001119', 'de300000-0000-4000-8000-000000001018', 'de300000-0000-4000-8000-000000000106', null, 12, 12),
  ('de300000-0000-4000-8000-000000001120', 'de300000-0000-4000-8000-000000001019', 'de300000-0000-4000-8000-000000000106', null, 18, 18),
  ('de300000-0000-4000-8000-000000001121', 'de300000-0000-4000-8000-000000001021', 'de300000-0000-4000-8000-000000000101', 'de300000-0000-4000-8000-000000000201', 2, 60),
  ('de300000-0000-4000-8000-000000001122', 'de300000-0000-4000-8000-000000001022', 'de300000-0000-4000-8000-000000000102', 'de300000-0000-4000-8000-000000000203', 6, 6000),
  ('de300000-0000-4000-8000-000000001123', 'de300000-0000-4000-8000-000000001023', 'de300000-0000-4000-8000-000000000103', null, 2500, 2500),
  ('de300000-0000-4000-8000-000000001124', 'de300000-0000-4000-8000-000000001024', 'de300000-0000-4000-8000-000000000104', null, 2500, 2500),
  ('de300000-0000-4000-8000-000000001125', 'de300000-0000-4000-8000-000000001025', 'de300000-0000-4000-8000-000000000102', 'de300000-0000-4000-8000-000000000204', 3, 36000),
  ('de300000-0000-4000-8000-000000001126', 'de300000-0000-4000-8000-000000001026', 'de300000-0000-4000-8000-000000000105', null, 36, 36),
  ('de300000-0000-4000-8000-000000001127', 'de300000-0000-4000-8000-000000001027', 'de300000-0000-4000-8000-000000000102', 'de300000-0000-4000-8000-000000000203', 2, 2000),
  ('de300000-0000-4000-8000-000000001128', 'de300000-0000-4000-8000-000000001028', 'de300000-0000-4000-8000-000000000106', null, 20, 20);

-- One correction of a closed count (#70): the 12 bananas of the bar were 18.
-- It is a line of its own, over the one it corrects.
create temp table seed_count_fixes (
  id uuid, replaces_id uuid, reason public.stock_adjustment_reason, created_at timestamptz
);
insert into seed_count_fixes values
  ('de300000-0000-4000-8000-000000001019', 'de300000-0000-4000-8000-000000001018', 'counted_wrong', '2026-12-14 10:00-03');

-- What left the stock and was not sold (#72), in the week of the third count.
-- Nobody said yet that this is everything.
create temp table seed_outflows (
  id uuid, kind public.stock_outflow_kind, outflow_date date, item_group public.item_group,
  value numeric, item_id uuid, base_unit public.base_unit, quantity numeric
);
insert into seed_outflows values
  ('de300000-0000-4000-8000-000000001201', 'staff_meal', '2026-12-18', 'food', 180.00, null, null, null),
  ('de300000-0000-4000-8000-000000001202', 'staff_meal', '2026-12-19', null, null, 'de300000-0000-4000-8000-000000000101', 'un', 12),
  ('de300000-0000-4000-8000-000000001203', 'to_bar', '2026-12-17', null, null, 'de300000-0000-4000-8000-000000000102', 'ml', 2000);

-- Recipes (R19). One inside another, and a piece of 10 kg: 8.5 kg became
-- portions and 1.5 kg became mince, which is counted too.
create temp table seed_recipes (
  id uuid, item_id uuid, yield_quantity numeric, yield_package_id uuid, base_unit public.base_unit
);
insert into seed_recipes values
  -- 120 ladles nobody weighed, so its cost is estimated
  ('de300000-0000-4000-8000-000000000901', 'de300000-0000-4000-8000-000000000104', 120, 'de300000-0000-4000-8000-000000000206', 'g'),
  ('de300000-0000-4000-8000-000000000902', 'de300000-0000-4000-8000-000000000115', 2500, null, 'g'),
  ('de300000-0000-4000-8000-000000000903', 'de300000-0000-4000-8000-000000000113', 32, null, 'un'),
  ('de300000-0000-4000-8000-000000000904', 'de300000-0000-4000-8000-000000000114', 1500, null, 'g');

create temp table seed_recipe_lines (
  id uuid, recipe_id uuid, position integer, item_id uuid,
  base_unit public.base_unit, quantity numeric, is_piece boolean
);
insert into seed_recipe_lines values
  ('de300000-0000-4000-8000-000000000951', 'de300000-0000-4000-8000-000000000901', 1, 'de300000-0000-4000-8000-000000000102', 'ml', 8000, false),
  ('de300000-0000-4000-8000-000000000952', 'de300000-0000-4000-8000-000000000901', 2, 'de300000-0000-4000-8000-000000000110', 'g', 600, false),
  ('de300000-0000-4000-8000-000000000953', 'de300000-0000-4000-8000-000000000901', 3, 'de300000-0000-4000-8000-000000000111', 'g', 600, false),
  ('de300000-0000-4000-8000-000000000954', 'de300000-0000-4000-8000-000000000902', 1, 'de300000-0000-4000-8000-000000000104', 'g', 2000, false),
  ('de300000-0000-4000-8000-000000000955', 'de300000-0000-4000-8000-000000000902', 2, 'de300000-0000-4000-8000-000000000103', 'g', 800, false),
  ('de300000-0000-4000-8000-000000000956', 'de300000-0000-4000-8000-000000000903', 1, 'de300000-0000-4000-8000-000000000112', 'g', 8500, true),
  ('de300000-0000-4000-8000-000000000957', 'de300000-0000-4000-8000-000000000904', 1, 'de300000-0000-4000-8000-000000000112', 'g', 1500, true);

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
  ('de300000-0000-4000-8000-000000000206', 'de300000-0000-4000-8000-000000000104', 'Concha', 60, 'simulated', null),
  ('de300000-0000-4000-8000-000000000207', 'de300000-0000-4000-8000-000000000107', 'Fardo', 12, 'real', null),
  ('de300000-0000-4000-8000-000000000208', 'de300000-0000-4000-8000-000000000108', 'Caixa', 24, 'real', null),
  ('de300000-0000-4000-8000-000000000209', 'de300000-0000-4000-8000-000000000109', 'Pacote', 100, 'real', null),
  ('de300000-0000-4000-8000-000000000210', 'de300000-0000-4000-8000-000000000111', 'Saco', 5000, 'real', null);

do $$
declare
  demo constant uuid := 'de300000-0000-4000-8000-000000000001';
  one uuid;
  stored jsonb;
  n int;
  fixed int;
begin
  -- Recipes made while trying the demo. They point to items and packages, so
  -- they go first.
  delete from public.recipe_lines
  where company_id = demo and (recipe_id, item_id) not in (select recipe_id, item_id from seed_recipe_lines);
  delete from public.recipes
  where company_id = demo and id not in (select id from seed_recipes);
  get diagnostics n = row_count;
  insert into seed_changes values ('recipes deleted', n);
  -- A yield in a package that goes away, or in another unit: a recipe keeps the
  -- unit of its item, so the item could not go back to its own.
  update public.recipes
  set yield_quantity = null, yield_status = 'missing', yield_package_id = null, base_unit = null
  where company_id = demo and (
    yield_package_id not in (select id from seed_packages)
    or base_unit is distinct from (select s.base_unit from seed_recipes s where s.id = recipes.id)
  );

  -- What was entered while trying the demo. It points to items and counts.
  delete from public.stock_outflow_confirmations where company_id = demo;
  get diagnostics n = row_count;
  insert into seed_changes values ('answers deleted', n);
  -- The sales typed while trying the demo.
  delete from public.food_cost_sales
  where company_id = demo and not (
    count_id = 'de300000-0000-4000-8000-000000000803' and total = 3200.00 and food = 2400.00
    and undone_at is null
  );
  get diagnostics n = row_count;
  insert into seed_changes values ('sales deleted', n);
  delete from public.stock_outflows
  where company_id = demo and id not in (select id from seed_outflows);
  get diagnostics n = row_count;
  insert into seed_changes values ('outflows deleted', n);

  -- Invoices made while trying the demo. They point to products.
  delete from public.purchase_lines
  where company_id = demo and id not in (select id from seed_purchase_lines);
  get diagnostics n = row_count;
  insert into seed_changes values ('invoice lines deleted', n);

  delete from public.purchases
  where company_id = demo and id not in (select id from seed_purchases);
  get diagnostics n = row_count;
  insert into seed_changes values ('invoices deleted', n);

  -- The costs the counts have stored. They are stored again at the end, with
  -- everything else in its place.
  select jsonb_agg(jsonb_build_array(v.count_id, v.count_date, v.costs, v.undone_at) order by v.count_date, v.created_at)
  into stored from public.stock_valuations v where v.company_id = demo;
  delete from public.stock_valuations where company_id = demo;

  -- Counts and places made while trying the demo. They point to items and
  -- packages, so they go first.
  delete from public.stock_count_amounts
  where company_id = demo and id not in (select id from seed_count_amounts);
  delete from public.stock_count_lines
  where company_id = demo and id not in (select id from seed_count_lines)
    and id not in (select id from seed_count_fixes);
  delete from public.stock_counts
  where company_id = demo and id not in (select id from seed_counts);
  get diagnostics n = row_count;
  insert into seed_changes values ('counts deleted', n);

  delete from public.stock_place_items s
  where s.company_id = demo and not exists (
    select 1 from seed_count_lines l where l.item_id = s.item_id and l.place_id = s.place_id
  );
  delete from public.stock_places
  where company_id = demo and id not in (select id from seed_places);
  get diagnostics n = row_count;
  insert into seed_changes values ('places deleted', n);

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
    id, company_id, name, kind, item_group, base_unit,
    unit_size, unit_size_unit, unit_size_status, loss_percent, loss_status
  )
  select id, demo, name, kind, item_group, base_unit,
    unit_size, unit_size_unit, unit_size_status, loss_percent, loss_status
  from seed_items
  on conflict (id) do update set
    name = excluded.name, kind = excluded.kind,
    item_group = excluded.item_group, base_unit = excluded.base_unit,
    unit_size = excluded.unit_size, unit_size_unit = excluded.unit_size_unit,
    unit_size_status = excluded.unit_size_status,
    loss_percent = excluded.loss_percent, loss_status = excluded.loss_status,
    archived_at = null
  where (
    items.name, items.kind, items.item_group, items.base_unit, items.unit_size, items.unit_size_unit,
    items.unit_size_status, items.loss_percent, items.loss_status, items.archived_at
  ) is distinct from (
    excluded.name, excluded.kind, excluded.item_group, excluded.base_unit, excluded.unit_size, excluded.unit_size_unit,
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
    id, company_id, supplier_id, invoice_date, arrival_date, number, total,
    freight, charges, discount, state, created_at, cancelled_at
  )
  select id, demo, supplier_id, invoice_date, arrival_date, number, total,
    freight, charges, discount, state,
    invoice_date + time '15:00', case when cancelled then invoice_date + time '15:05' end
  from seed_purchases
  -- The cancelled one has the number of another.
  order by cancelled desc
  on conflict (id) do update set
    invoice_date = excluded.invoice_date, arrival_date = excluded.arrival_date,
    number = excluded.number, total = excluded.total,
    freight = excluded.freight, charges = excluded.charges, discount = excluded.discount,
    state = excluded.state, repeat_confirmed = false, cancelled_at = excluded.cancelled_at
  where (
    purchases.invoice_date, purchases.arrival_date, purchases.number, purchases.total, purchases.freight,
    purchases.charges, purchases.discount, purchases.state, purchases.repeat_confirmed,
    purchases.cancelled_at is null
  ) is distinct from (
    excluded.invoice_date, excluded.arrival_date, excluded.number, excluded.total, excluded.freight,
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

  update public.stock_places p set name = p.id::text
  from seed_places s where s.id = p.id and s.name <> p.name;
  insert into public.stock_places (id, company_id, name, position)
  select id, demo, name, position from seed_places
  on conflict (id) do update set
    name = excluded.name, position = excluded.position, archived_at = null
  where (stock_places.name, stock_places.position, stock_places.archived_at)
    is distinct from (excluded.name, excluded.position, null::timestamptz);
  get diagnostics n = row_count;
  insert into seed_changes values ('places written', n);

  insert into public.stock_place_items (company_id, place_id, item_id)
  select demo, place_id, item_id from seed_count_lines
  where count_id = (select id from seed_counts order by count_date limit 1)
  order by id
  on conflict on constraint stock_place_items_key do update set removed_at = null
  where stock_place_items.removed_at is not null;
  get diagnostics n = row_count;
  insert into seed_changes values ('items put in places', n);

  -- Changed days step aside first, so two swapped ones do not collide.
  update public.stock_counts c set cancelled_at = now()
  from seed_counts s where s.id = c.id and s.count_date <> c.count_date;
  insert into public.stock_counts (id, company_id, count_date, created_at, finished_at)
  select id, demo, count_date, count_date + time '22:00', count_date + time '23:00'
  from seed_counts
  on conflict (id) do update set count_date = excluded.count_date, cancelled_at = null
  where (stock_counts.count_date, stock_counts.cancelled_at)
    is distinct from (excluded.count_date, null::timestamptz);
  get diagnostics n = row_count;
  insert into seed_changes values ('counts written', n);

  insert into public.stock_count_lines (id, company_id, count_id, item_id, place_id)
  select id, demo, count_id, item_id, place_id from seed_count_lines
  on conflict (id) do nothing;
  -- Another quantity, or saved while a package was different. The correction
  -- goes over what it corrects, so after it.
  insert into public.stock_count_amounts (id, company_id, line_id, item_id, package_id, quantity)
  select id, demo, line_id, item_id, package_id, quantity from seed_count_amounts
  where line_id not in (select f.id from seed_count_fixes f)
  on conflict (id) do update set quantity = excluded.quantity
  where (stock_count_amounts.quantity, stock_count_amounts.base_quantity)
    is distinct from (
      excluded.quantity, (select s.base from seed_count_amounts s where s.id = excluded.id)
    );
  get diagnostics n = row_count;
  -- Undone while trying the demo, it comes back.
  insert into public.stock_count_lines as l (
    id, company_id, count_id, item_id, place_id, replaces_id, reason, created_at
  )
  select f.id, demo, r.count_id, r.item_id, r.place_id, f.replaces_id, f.reason, f.created_at
  from seed_count_fixes f join seed_count_lines r on r.id = f.replaces_id
  on conflict (id) do update set removed_at = null where l.removed_at is not null;
  insert into public.stock_count_amounts (id, company_id, line_id, item_id, package_id, quantity)
  select id, demo, line_id, item_id, package_id, quantity from seed_count_amounts
  where line_id in (select f.id from seed_count_fixes f)
  on conflict (id) do update set quantity = excluded.quantity
  where (stock_count_amounts.quantity, stock_count_amounts.base_quantity)
    is distinct from (
      excluded.quantity, (select s.base from seed_count_amounts s where s.id = excluded.id)
    );
  get diagnostics fixed = row_count;
  insert into seed_changes values ('amounts written', n + fixed);

  insert into public.recipes (
    id, company_id, item_id, yield_quantity, yield_status, yield_package_id, base_unit
  )
  select id, demo, item_id, yield_quantity, 'informed', yield_package_id, base_unit
  from seed_recipes
  on conflict on constraint recipes_item_key do update set
    yield_quantity = excluded.yield_quantity, yield_status = excluded.yield_status,
    yield_package_id = excluded.yield_package_id, base_unit = excluded.base_unit
  where (
    recipes.yield_quantity, recipes.yield_status, recipes.yield_package_id, recipes.base_unit
  ) is distinct from (
    excluded.yield_quantity, excluded.yield_status, excluded.yield_package_id, excluded.base_unit
  );
  get diagnostics n = row_count;
  insert into seed_changes values ('recipes written', n);

  insert into public.recipe_lines (
    id, company_id, recipe_id, item_id, base_unit, position,
    quantity, quantity_status, before_cleaning, is_piece
  )
  select id, demo, recipe_id, item_id, base_unit, position, quantity, 'informed', is_piece, is_piece
  from seed_recipe_lines
  on conflict on constraint recipe_lines_item_key do update set
    position = excluded.position, quantity = excluded.quantity,
    quantity_status = excluded.quantity_status,
    before_cleaning = excluded.before_cleaning, is_piece = excluded.is_piece,
    removed_at = null
  where (
    recipe_lines.position, recipe_lines.quantity, recipe_lines.quantity_status,
    recipe_lines.before_cleaning, recipe_lines.is_piece, recipe_lines.removed_at
  ) is distinct from (
    excluded.position, excluded.quantity, excluded.quantity_status,
    excluded.before_cleaning, excluded.is_piece, null::timestamptz
  );
  get diagnostics n = row_count;
  insert into seed_changes values ('recipe lines written', n);

  insert into public.stock_outflows (
    id, company_id, kind, outflow_date, item_group, value, item_id, base_unit, quantity, created_at
  )
  select id, demo, kind, outflow_date, item_group, value, item_id, base_unit, quantity, outflow_date + time '18:00'
  from seed_outflows
  on conflict (id) do update set removed_at = null
  where stock_outflows.removed_at is not null;
  get diagnostics n = row_count;
  insert into seed_changes values ('outflows written', n);

  -- Each count starts from the costs of the one before, so one at a time.
  delete from public.stock_valuations where company_id = demo;
  for one in select id from seed_counts order by count_date loop
    insert into public.stock_valuations (company_id, count_id) values (demo, one);
  end loop;
  select count(*) into n from public.stock_valuations v
  where v.company_id = demo and stored is distinct from (
    select jsonb_agg(jsonb_build_array(o.count_id, o.count_date, o.costs, o.undone_at) order by o.count_date, o.created_at)
    from public.stock_valuations o where o.company_id = demo
  );
  insert into seed_changes values ('costs stored', n);

  -- The sales of the last period (#113), food and beverage apart. After the
  -- counts: the database writes the days of the period.
  insert into public.food_cost_sales (company_id, count_id, total, food)
  select demo, 'de300000-0000-4000-8000-000000000803', 3200.00, 2400.00
  where not exists (select 1 from public.food_cost_sales where company_id = demo);
  get diagnostics n = row_count;
  insert into seed_changes values ('sales written', n);
end $$;

select string_agg(what || ': ' || n, ', ' order by what) from seed_changes;
