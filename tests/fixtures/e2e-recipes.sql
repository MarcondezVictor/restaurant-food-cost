-- End-to-end company for the recipes. Synthetic data only. Run as postgres by
-- tests/e2e/recipes.spec.ts after each person below signed in once (that
-- creates their account through the e-mail code).
--
--   Restaurante P (e2e00000-...-0011)
--     e2e-r-dono   owner
--     e2e-r-admin  admin
--     e2e-r-chef   chef
--
-- Bought, with a price on one invoice that adds up: Leite R$ 4,50/L, Manteiga
-- R$ 42,00/kg, Farinha R$ 6,00/kg, Peça de carne R$ 40,00/kg with 20% of loss,
-- Cebola R$ 5,00/kg with a loss nobody knows, and Peixe inteiro R$ 30,00 each.
-- Queijo was never bought. Made in the house, with no recipe: Molho branco
-- (Concha of 60 g, Pote of 4 kg), Molho de queijo, Porção de carne and Posta de
-- peixe.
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

  insert into public.companies (id, name) values (company, 'Restaurante P')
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
    ('e2e00000-0000-4000-8000-000000001101', company, 'Leite', 'purchased', 'food', 'ml', null, 0, 'informed'),
    ('e2e00000-0000-4000-8000-000000001102', company, 'Manteiga', 'purchased', 'food', 'g', null, 0, 'informed'),
    ('e2e00000-0000-4000-8000-000000001103', company, 'Farinha', 'purchased', 'food', 'g', null, 0, 'informed'),
    ('e2e00000-0000-4000-8000-000000001104', company, 'Peça de carne', 'purchased', 'food', 'g', null, 20, 'informed'),
    ('e2e00000-0000-4000-8000-000000001105', company, 'Cebola', 'purchased', 'food', 'g', null, null, 'missing'),
    ('e2e00000-0000-4000-8000-000000001106', company, 'Queijo', 'purchased', 'food', 'g', null, 0, 'informed'),
    ('e2e00000-0000-4000-8000-000000001107', company, 'Molho branco', 'prepared', 'food', 'g', null, 0, 'informed'),
    ('e2e00000-0000-4000-8000-000000001108', company, 'Molho de queijo', 'prepared', 'food', 'g', null, 0, 'informed'),
    ('e2e00000-0000-4000-8000-000000001109', company, 'Porção de carne', 'prepared', 'food', 'un', 'missing', 0, 'informed'),
    ('e2e00000-0000-4000-8000-000000001110', company, 'Peixe inteiro', 'purchased', 'food', 'un', 'missing', 0, 'informed'),
    ('e2e00000-0000-4000-8000-000000001111', company, 'Posta de peixe', 'prepared', 'food', 'un', 'missing', 0, 'informed')
  on conflict (id) do nothing;

  insert into public.item_packages (id, company_id, item_id, name, quantity, quantity_status)
  values
    ('e2e00000-0000-4000-8000-000000001115', company,
     'e2e00000-0000-4000-8000-000000001107', 'Concha', 60, 'real'),
    ('e2e00000-0000-4000-8000-000000001116', company,
     'e2e00000-0000-4000-8000-000000001107', 'Pote', 4000, 'real')
  on conflict (id) do nothing;

  insert into public.suppliers (id, company_id, name)
  values (supplier, company, 'Atacado Exemplo')
  on conflict (id) do nothing;

  -- Loose, in the base unit of each one. Queijo is not there.
  insert into public.supplier_items (id, company_id, supplier_id, item_id, loose_unit)
  select ('e2e00000-0000-4000-8000-0000000011' || line.n)::uuid, company, supplier, i.id, i.base_unit
  from (values
    ('31', 'Leite'), ('32', 'Manteiga'), ('33', 'Farinha'),
    ('34', 'Peça de carne'), ('35', 'Cebola'), ('36', 'Peixe inteiro')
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
