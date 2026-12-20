-- End-to-end company for the purchase invoices (R13). Synthetic data only. Run
-- as postgres by tests/e2e/purchases.spec.ts after both people signed in once
-- (that creates the accounts through the e-mail code).
--
--   Restaurante N (e2e00000-...-0009): owner e2e-n-dono, and e2e-n-equipe, who
--   is manager here and chef later in the spec. Six items. Atacado Exemplo
--   sells five of them and has one invoice, of a week ago. Granja Exemplo
--   sells eggs, with four invoices of one box, and bananas by the kilo, which
--   are used by the unit and have no weight yet.
--
-- Running it twice changes nothing.
do $$
declare
  company uuid := 'e2e00000-0000-0000-0000-000000000009';
  atacado uuid := 'e2e00000-0000-4000-8000-000000000921';
  granja uuid := 'e2e00000-0000-4000-8000-000000000922';
  today date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if (select count(*) from auth.users
      where email in ('e2e-n-dono@restaurante-x.test', 'e2e-n-equipe@restaurante-x.test')) <> 2 then
    raise exception 'Sign in once as e2e-n-dono and e2e-n-equipe before this fixture.';
  end if;

  insert into public.companies (id, name) values (company, 'Restaurante N')
  on conflict (id) do nothing;
  insert into public.memberships (company_id, user_id, role)
  select company, id,
    case email when 'e2e-n-dono@restaurante-x.test' then 'owner' else 'manager' end::public.member_role
  from auth.users
  where email in ('e2e-n-dono@restaurante-x.test', 'e2e-n-equipe@restaurante-x.test')
  on conflict (company_id, user_id) do nothing;

  insert into public.items (
    id, company_id, name, kind, item_group, base_unit, unit_size_status,
    loss_percent, loss_status
  )
  values
    ('e2e00000-0000-4000-8000-000000000901', company, 'Ovo', 'purchased', 'food', 'un', 'missing', 0, 'informed'),
    ('e2e00000-0000-4000-8000-000000000902', company, 'Farinha', 'purchased', 'food', 'g', null, 0, 'informed'),
    ('e2e00000-0000-4000-8000-000000000903', company, 'Leite', 'purchased', 'food', 'ml', null, 0, 'informed'),
    ('e2e00000-0000-4000-8000-000000000904', company, 'Cogumelo', 'purchased', 'food', 'g', null, 10, 'informed'),
    ('e2e00000-0000-4000-8000-000000000905', company, 'Manteiga', 'purchased', 'food', 'g', null, 0, 'informed'),
    ('e2e00000-0000-4000-8000-000000000906', company, 'Banana', 'purchased', 'food', 'un', 'missing', 0, 'informed')
  on conflict (id) do nothing;

  insert into public.item_packages (
    id, company_id, item_id, name, quantity, quantity_status, of_package_id
  )
  values
    ('e2e00000-0000-4000-8000-000000000911', company,
     'e2e00000-0000-4000-8000-000000000901', 'Bandeja', 30, 'real', null),
    ('e2e00000-0000-4000-8000-000000000912', company,
     'e2e00000-0000-4000-8000-000000000901', 'Caixa', 12, 'real',
     'e2e00000-0000-4000-8000-000000000911'),
    ('e2e00000-0000-4000-8000-000000000913', company,
     'e2e00000-0000-4000-8000-000000000902', 'Saco', 5000, 'real', null),
    ('e2e00000-0000-4000-8000-000000000914', company,
     'e2e00000-0000-4000-8000-000000000903', 'Garrafa', 1000, 'real', null),
    ('e2e00000-0000-4000-8000-000000000915', company,
     'e2e00000-0000-4000-8000-000000000903', 'Fardo', 12, 'real',
     'e2e00000-0000-4000-8000-000000000914')
  on conflict (id) do nothing;

  insert into public.suppliers (id, company_id, name)
  values (atacado, company, 'Atacado Exemplo'), (granja, company, 'Granja Exemplo')
  on conflict (id) do nothing;

  insert into public.supplier_items (
    id, company_id, supplier_id, item_id, package_id, loose_unit
  )
  values
    ('e2e00000-0000-4000-8000-000000000931', company, atacado,
     'e2e00000-0000-4000-8000-000000000901', 'e2e00000-0000-4000-8000-000000000912', null),
    ('e2e00000-0000-4000-8000-000000000932', company, atacado,
     'e2e00000-0000-4000-8000-000000000902', 'e2e00000-0000-4000-8000-000000000913', null),
    ('e2e00000-0000-4000-8000-000000000933', company, atacado,
     'e2e00000-0000-4000-8000-000000000903', 'e2e00000-0000-4000-8000-000000000915', null),
    ('e2e00000-0000-4000-8000-000000000934', company, atacado,
     'e2e00000-0000-4000-8000-000000000904', null, 'g'),
    ('e2e00000-0000-4000-8000-000000000935', company, atacado,
     'e2e00000-0000-4000-8000-000000000905', null, 'g'),
    ('e2e00000-0000-4000-8000-000000000936', company, granja,
     'e2e00000-0000-4000-8000-000000000901', 'e2e00000-0000-4000-8000-000000000912', null),
    ('e2e00000-0000-4000-8000-000000000937', company, granja,
     'e2e00000-0000-4000-8000-000000000906', null, 'g')
  on conflict (id) do nothing;

  if exists (select 1 from public.purchases where company_id = company) then
    return;
  end if;

  insert into public.purchases (id, company_id, supplier_id, invoice_date, number, total, state)
  values ('e2e00000-0000-4000-8000-000000000940', company, atacado, today - 7, '1200', 1038, 'checked');
  insert into public.purchase_lines (
    company_id, purchase_id, supplier_id, position, supplier_item_id, quantity, value
  )
  select company, 'e2e00000-0000-4000-8000-000000000940', atacado, line.position, line.product::uuid, line.quantity, line.value
  from (values
    (1, 'e2e00000-0000-4000-8000-000000000931', 2, 576),
    (2, 'e2e00000-0000-4000-8000-000000000932', 3, 90),
    (3, 'e2e00000-0000-4000-8000-000000000933', 2, 108),
    (4, 'e2e00000-0000-4000-8000-000000000934', 1500, 54),
    (5, 'e2e00000-0000-4000-8000-000000000935', 5000, 210)
  ) as line (position, product, quantity, value);

  for week in 2..5 loop
    with invoice as (
      insert into public.purchases (company_id, supplier_id, invoice_date, total, state)
      values (company, granja, today - 7 * week, 280, 'checked')
      returning id
    )
    insert into public.purchase_lines (
      company_id, purchase_id, supplier_id, position, supplier_item_id, quantity, value
    )
    select company, id, granja, 1, 'e2e00000-0000-4000-8000-000000000936', 1, 280
    from invoice;
  end loop;
end;
$$;
