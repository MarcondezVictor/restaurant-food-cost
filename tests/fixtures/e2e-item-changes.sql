-- End-to-end company for changing a saved item. Synthetic data only. Run as
-- postgres by tests/e2e/item-changes.spec.ts after each person below signed in once
-- (that creates their account through the e-mail code).
--
--   Restaurante U (e2e00000-...-0006)
--     e2e-j-dono     owner
--     e2e-j-admin    admin
--     e2e-j-gerente  manager
--     e2e-j-chef     chef
--
-- Running it twice changes nothing.
do $$
declare
  missing text;
begin
  select string_agg(email, ', ') into missing
  from (values
    ('e2e-j-dono@restaurante-x.test'),
    ('e2e-j-admin@restaurante-x.test'),
    ('e2e-j-gerente@restaurante-x.test'),
    ('e2e-j-chef@restaurante-x.test')
  ) as wanted (email)
  where not exists (select 1 from auth.users u where u.email = wanted.email);

  if missing is not null then
    raise exception 'Sign in once before this fixture: %', missing;
  end if;

  insert into public.companies (id, name)
  values ('e2e00000-0000-0000-0000-000000000006', 'Restaurante U')
  on conflict (id) do nothing;

  insert into public.memberships (company_id, user_id, role)
  select 'e2e00000-0000-0000-0000-000000000006', u.id, r.role::public.member_role
  from (values
    ('e2e-j-dono@restaurante-x.test', 'owner'),
    ('e2e-j-admin@restaurante-x.test', 'admin'),
    ('e2e-j-gerente@restaurante-x.test', 'manager'),
    ('e2e-j-chef@restaurante-x.test', 'chef')
  ) as r (email, role)
  join auth.users u on u.email = r.email
  on conflict (company_id, user_id) do nothing;

  -- Bread has two things missing; eggs nothing.
  insert into public.items (
    id, company_id, name, kind, item_group, base_unit, unit_size_status,
    loss_percent, loss_status
  )
  values
    ('e2e00000-0000-4000-8000-000000000601', 'e2e00000-0000-0000-0000-000000000006',
     'Pão', 'purchased', 'food', 'un', 'missing', null, 'missing'),
    ('e2e00000-0000-4000-8000-000000000602', 'e2e00000-0000-0000-0000-000000000006',
     'Ovo', 'purchased', 'food', 'un', 'missing', 0, 'informed'),
    ('e2e00000-0000-4000-8000-000000000603', 'e2e00000-0000-0000-0000-000000000006',
     'Arroz', 'purchased', 'food', 'g', null, 0, 'informed')
  on conflict (id) do nothing;

  insert into public.item_packages (
    id, company_id, item_id, name, quantity, quantity_status, of_package_id
  )
  values
    ('e2e00000-0000-4000-8000-000000000611', 'e2e00000-0000-0000-0000-000000000006',
     'e2e00000-0000-4000-8000-000000000601', 'Pacote', null, 'missing', null),
    ('e2e00000-0000-4000-8000-000000000613', 'e2e00000-0000-0000-0000-000000000006',
     'e2e00000-0000-4000-8000-000000000602', 'Bandeja', 30, 'real', null),
    ('e2e00000-0000-4000-8000-000000000612', 'e2e00000-0000-0000-0000-000000000006',
     'e2e00000-0000-4000-8000-000000000602', 'Caixa', 12, 'real',
     'e2e00000-0000-4000-8000-000000000613')
  on conflict (id) do nothing;
end;
$$;
