-- End-to-end company for the recipes. Synthetic data only. Run as postgres by
-- tests/e2e/recipes.spec.ts after each person below signed in once (that
-- creates their account through the e-mail code).
--
--   Restaurant P (e2e00000-...-0011)
--     e2e-r-dono   owner
--     e2e-r-admin  admin
--     e2e-r-chef   chef
--
-- Bought, with a price on one invoice that adds up: Milk R$ 4.50/L, Butter
-- R$ 42.00/kg, Flour R$ 6.00/kg, Beef piece R$ 40.00/kg with 20% of loss,
-- Onion R$ 5.00/kg with a loss nobody knows, and Whole fish R$ 30.00 each.
-- Cheese was never bought. Made in the house, with no recipe: White sauce
-- (Ladle of 60 g, Tub of 4 kg), Cheese sauce, Beef portion and Fish steak.
--
-- Running it twice changes nothing.
do $$
declare
  company uuid := 'e2e00000-0000-0000-0000-000000000011';
  supplier uuid := 'e2e00000-0000-4000-8000-000000001121';
  invoice uuid := 'e2e00000-0000-4000-8000-000000001141';
begin
  if (select count(*) from auth.users
      where email in ('e2e-r-dono@restaurante-x.test', 'e2e-r-admin@restaurante-x.test',
        'e2e-r-chef@restaurante-x.test')) <> 3 then
    raise exception 'Sign in once as e2e-r-dono, e2e-r-admin and e2e-r-chef before this fixture.';
  end if;

  insert into public.companies (id, name) values (company, 'Restaurant P')
  on conflict (id) do nothing;
  insert into public.memberships (company_id, user_id, role)
  select company, u.id, r.role::public.member_role
  from (values
    ('e2e-r-dono@restaurante-x.test', 'owner'),
    ('e2e-r-admin@restaurante-x.test', 'admin'),
    ('e2e-r-chef@restaurante-x.test', 'chef')
  ) as r (email, role)
  join auth.users u on u.email = r.email
  on conflict (company_id, user_id) do nothing;

  insert into public.items (
    id, company_id, name, kind, item_group, base_unit, unit_size_status,
    loss_percent, loss_status
  )
  values
    ('e2e00000-0000-4000-8000-000000001101', company, 'Milk', 'purchased', 'food', 'ml', null, 0, 'informed'),
    ('e2e00000-0000-4000-8000-000000001102', company, 'Butter', 'purchased', 'food', 'g', null, 0, 'informed'),
    ('e2e00000-0000-4000-8000-000000001103', company, 'Flour', 'purchased', 'food', 'g', null, 0, 'informed'),
    ('e2e00000-0000-4000-8000-000000001104', company, 'Beef piece', 'purchased', 'food', 'g', null, 20, 'informed'),
    ('e2e00000-0000-4000-8000-000000001105', company, 'Onion', 'purchased', 'food', 'g', null, null, 'missing'),
    ('e2e00000-0000-4000-8000-000000001106', company, 'Cheese', 'purchased', 'food', 'g', null, 0, 'informed'),
    ('e2e00000-0000-4000-8000-000000001107', company, 'White sauce', 'prepared', 'food', 'g', null, 0, 'informed'),
    ('e2e00000-0000-4000-8000-000000001108', company, 'Cheese sauce', 'prepared', 'food', 'g', null, 0, 'informed'),
    ('e2e00000-0000-4000-8000-000000001109', company, 'Beef portion', 'prepared', 'food', 'un', 'missing', 0, 'informed'),
    ('e2e00000-0000-4000-8000-000000001110', company, 'Whole fish', 'purchased', 'food', 'un', 'missing', 0, 'informed'),
    ('e2e00000-0000-4000-8000-000000001111', company, 'Fish steak', 'prepared', 'food', 'un', 'missing', 0, 'informed')
  on conflict (id) do nothing;

  insert into public.item_packages (id, company_id, item_id, name, quantity, quantity_status)
  values
    ('e2e00000-0000-4000-8000-000000001115', company,
     'e2e00000-0000-4000-8000-000000001107', 'Ladle', 60, 'real'),
    ('e2e00000-0000-4000-8000-000000001116', company,
     'e2e00000-0000-4000-8000-000000001107', 'Tub', 4000, 'real')
  on conflict (id) do nothing;

  insert into public.suppliers (id, company_id, name)
  values (supplier, company, 'Example Wholesale')
  on conflict (id) do nothing;

  -- Loose, in the base unit of each one. Cheese is not there.
  insert into public.supplier_items (id, company_id, supplier_id, item_id, loose_unit)
  select ('e2e00000-0000-4000-8000-0000000011' || line.n)::uuid, company, supplier, i.id, i.base_unit
  from (values
    ('31', 'Milk'), ('32', 'Butter'), ('33', 'Flour'),
    ('34', 'Beef piece'), ('35', 'Onion'), ('36', 'Whole fish')
  ) as line (n, name)
  join public.items i on i.company_id = company and i.name = line.name
  on conflict (id) do nothing;

  if exists (select 1 from public.purchases where id = invoice) then
    return;
  end if;
  insert into public.purchases (id, company_id, supplier_id, invoice_date, number, total, state)
  values (invoice, company, supplier, '2026-12-10', '1100', 1222, 'checked');
  insert into public.purchase_lines (
    company_id, purchase_id, supplier_id, position, supplier_item_id, quantity, value
  )
  select company, invoice, supplier, line.position,
    ('e2e00000-0000-4000-8000-0000000011' || line.product)::uuid, line.quantity, line.value
  from (values
    (1, '31', 10000, 45),
    (2, '32', 1000, 42),
    (3, '33', 5000, 30),
    (4, '34', 20000, 800),
    (5, '35', 1000, 5),
    (6, '36', 10, 300)
  ) as line (position, product, quantity, value);
end;
$$;
