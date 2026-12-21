-- End-to-end company for the food cost (#72). Synthetic data only. Run as
-- postgres by tests/e2e/food-cost.spec.ts after both people signed in once
-- (that creates their accounts through the e-mail code).
--
--   Restaurante K (e2e00000-...-0012): e2e-k-dono is the owner and e2e-k-chef
--   the chef. Two closed counts, 10 and 3 days ago, and between them:
--
--   | R$ each            | there was | came in | stayed      |
--   | ------------------ | --------- | ------- | ----------- |
--   | Ovo, 1,00/un       | 60        | 60      | 40          |
--   | Limão, 5,00/kg     | 4 kg      | 6 kg    | 2 kg        |
--   | Cerveja, 5,00/un   | 24        | 24      | 20          |
--   | Cebola, 4,00/kg    | 2 kg      |         | (archived)  |
--   | Alho, 20,00/kg     | (not yet) | 2 kg    | 1 kg        |
--   | Suco de limão      | none      |         | 3 L         |
--
--   1 L of the juice takes 1 kg of lemon. R$ 80,00 of napkins came as a
--   description. Queijo has no group and Detergente is neither food nor
--   beverage: none of them was ever bought, and there is none.
--
-- Running it twice changes nothing.
do $$
declare
  company uuid := 'e2e00000-0000-0000-0000-000000000012';
  opening uuid := 'e2e00000-0000-4000-8000-000000005001';
  closing uuid := 'e2e00000-0000-4000-8000-000000005002';
  supplier uuid := 'e2e00000-0000-4000-8000-000000005003';
  today date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if (select count(*) from auth.users
      where email in ('e2e-k-dono@restaurante-x.test', 'e2e-k-chef@restaurante-x.test')) <> 2 then
    raise exception 'Sign in once as e2e-k-dono and e2e-k-chef before this fixture.';
  end if;
  if exists (select 1 from public.companies where id = company) then
    return;
  end if;

  insert into public.companies (id, name) values (company, 'Restaurante K');
  insert into public.memberships (company_id, user_id, role)
  select company, id,
    case email when 'e2e-k-dono@restaurante-x.test' then 'owner' else 'chef' end::public.member_role
  from auth.users
  where email in ('e2e-k-dono@restaurante-x.test', 'e2e-k-chef@restaurante-x.test');

  create temp table new_items (n int, name text, kind text, item_group text, unit text) on commit drop;
  insert into new_items values
    (1, 'Ovo', 'purchased', 'food', 'un'),
    (2, 'Limão', 'purchased', 'food', 'g'),
    (3, 'Cerveja', 'purchased', 'beverage', 'un'),
    (4, 'Cebola', 'purchased', 'food', 'g'),
    (5, 'Suco de limão', 'prepared', 'beverage', 'ml'),
    (6, 'Queijo', 'purchased', null, 'g'),
    (7, 'Detergente', 'purchased', 'other', 'un'),
    (8, 'Alho', 'purchased', 'food', 'g');

  -- Alho comes after the first count.
  insert into public.items (
    id, company_id, name, kind, item_group, base_unit, unit_size_status, loss_percent, loss_status
  )
  select ('e2e00000-0000-4000-8000-00000000510' || n)::uuid, company, name, kind::public.item_kind,
    item_group::public.item_group, unit::public.base_unit,
    case unit when 'un' then 'missing' end::public.data_status, 0, 'informed'
  from new_items where n < 8;

  insert into public.recipes (id, company_id, item_id, yield_quantity, yield_status, base_unit)
  values ('e2e00000-0000-4000-8000-000000005004', company, 'e2e00000-0000-4000-8000-000000005105', 1000, 'informed', 'ml');
  insert into public.recipe_lines (company_id, recipe_id, item_id, base_unit, quantity, quantity_status, position)
  values (company, 'e2e00000-0000-4000-8000-000000005004', 'e2e00000-0000-4000-8000-000000005102', 'g', 1000, 'informed', 1);

  insert into public.suppliers (id, company_id, name) values (supplier, company, 'Atacado Exemplo');
  insert into public.supplier_items (id, company_id, supplier_id, item_id, loose_unit)
  select ('e2e00000-0000-4000-8000-00000000520' || n)::uuid, company, supplier,
    ('e2e00000-0000-4000-8000-00000000510' || n)::uuid, unit::public.base_unit
  from new_items where n <= 4;

  insert into public.purchases (id, company_id, supplier_id, invoice_date, total, state)
  values
    ('e2e00000-0000-4000-8000-000000005301', company, supplier, today - 12, 410, 'checked'),
    ('e2e00000-0000-4000-8000-000000005302', company, supplier, today - 8, 330, 'checked');
  insert into public.purchase_lines (company_id, purchase_id, supplier_id, position, supplier_item_id, quantity, value)
  values
    (company, 'e2e00000-0000-4000-8000-000000005301', supplier, 1, 'e2e00000-0000-4000-8000-000000005201', 100, 100),
    (company, 'e2e00000-0000-4000-8000-000000005301', supplier, 2, 'e2e00000-0000-4000-8000-000000005202', 10000, 50),
    (company, 'e2e00000-0000-4000-8000-000000005301', supplier, 3, 'e2e00000-0000-4000-8000-000000005203', 48, 240),
    (company, 'e2e00000-0000-4000-8000-000000005301', supplier, 4, 'e2e00000-0000-4000-8000-000000005204', 5000, 20);

  insert into public.stock_counts (id, company_id, count_date) values (opening, company, today - 10);
  insert into public.stock_count_lines (id, company_id, count_id, item_id)
  select ('e2e00000-0000-4000-8000-00000000540' || n)::uuid, company, opening,
    ('e2e00000-0000-4000-8000-00000000510' || n)::uuid
  from new_items where n < 8;
  insert into public.stock_count_amounts (company_id, line_id, item_id, quantity)
  select company, ('e2e00000-0000-4000-8000-00000000540' || n)::uuid,
    ('e2e00000-0000-4000-8000-00000000510' || n)::uuid, quantity
  from (values (1, 60), (2, 4000), (3, 24), (4, 2000), (5, 0), (6, 0), (7, 0)) as c (n, quantity);
  update public.stock_counts set finished_at = now() where id = opening;

  insert into public.items (
    id, company_id, name, kind, item_group, base_unit, unit_size_status, loss_percent, loss_status
  )
  values ('e2e00000-0000-4000-8000-000000005108', company, 'Alho', 'purchased', 'food', 'g', null, 0, 'informed');
  insert into public.supplier_items (id, company_id, supplier_id, item_id, loose_unit)
  values ('e2e00000-0000-4000-8000-000000005208', company, supplier, 'e2e00000-0000-4000-8000-000000005108', 'g');
  update public.items set archived_at = now() where id = 'e2e00000-0000-4000-8000-000000005104';

  insert into public.purchase_lines (company_id, purchase_id, supplier_id, position, supplier_item_id, description, quantity, value)
  values
    (company, 'e2e00000-0000-4000-8000-000000005302', supplier, 1, 'e2e00000-0000-4000-8000-000000005201', null, 60, 60),
    (company, 'e2e00000-0000-4000-8000-000000005302', supplier, 2, 'e2e00000-0000-4000-8000-000000005202', null, 6000, 30),
    (company, 'e2e00000-0000-4000-8000-000000005302', supplier, 3, 'e2e00000-0000-4000-8000-000000005203', null, 24, 120),
    (company, 'e2e00000-0000-4000-8000-000000005302', supplier, 4, 'e2e00000-0000-4000-8000-000000005208', null, 2000, 40),
    (company, 'e2e00000-0000-4000-8000-000000005302', supplier, 5, null, 'Guardanapo', null, 80);

  insert into public.stock_counts (id, company_id, count_date) values (closing, company, today - 3);
  insert into public.stock_count_lines (id, company_id, count_id, item_id)
  select ('e2e00000-0000-4000-8000-00000000550' || n)::uuid, company, closing,
    ('e2e00000-0000-4000-8000-00000000510' || n)::uuid
  from new_items where n <> 4;
  insert into public.stock_count_amounts (company_id, line_id, item_id, quantity)
  select company, ('e2e00000-0000-4000-8000-00000000550' || n)::uuid,
    ('e2e00000-0000-4000-8000-00000000510' || n)::uuid, quantity
  from (values (1, 40), (2, 2000), (3, 20), (5, 3000), (6, 0), (7, 0), (8, 1000)) as c (n, quantity);
  update public.stock_counts set finished_at = now() where id = closing;
end;
$$;
