-- End-to-end company for the suppliers (R12). Synthetic data only. Run as
-- postgres by tests/e2e/suppliers.spec.ts after both people signed in once
-- (that creates the accounts through the e-mail code).
--
--   Restaurante F (e2e00000-...-0008): owner e2e-f-dono, and e2e-f-equipe, who
--   is manager here and chef later in the spec. Four items that are bought,
--   one made in the house, and no supplier.
--
-- Running it twice changes nothing.
do $$
declare
  company uuid := 'e2e00000-0000-0000-0000-000000000008';
begin
  if (select count(*) from auth.users
      where email in ('e2e-f-dono@restaurante-x.test', 'e2e-f-equipe@restaurante-x.test')) <> 2 then
    raise exception 'Sign in once as e2e-f-dono and e2e-f-equipe before this fixture.';
  end if;

  insert into public.companies (id, name) values (company, 'Restaurante F')
  on conflict (id) do nothing;
  insert into public.memberships (company_id, user_id, role)
  select company, id,
    case email when 'e2e-f-dono@restaurante-x.test' then 'owner' else 'manager' end::public.member_role
  from auth.users
  where email in ('e2e-f-dono@restaurante-x.test', 'e2e-f-equipe@restaurante-x.test')
  on conflict (company_id, user_id) do nothing;

  insert into public.items (
    id, company_id, name, kind, item_group, base_unit, unit_size_status,
    loss_percent, loss_status
  )
  values
    ('e2e00000-0000-4000-8000-000000000801', company, 'Ovo', 'purchased', 'food', 'un', 'missing', 0, 'informed'),
    ('e2e00000-0000-4000-8000-000000000802', company, 'Banana', 'purchased', 'food', 'un', 'missing', 0, 'informed'),
    ('e2e00000-0000-4000-8000-000000000803', company, 'Cogumelo', 'purchased', 'food', 'g', null, 0, 'informed'),
    ('e2e00000-0000-4000-8000-000000000804', company, 'Molho da casa', 'prepared', 'food', 'g', null, 0, 'informed'),
    ('e2e00000-0000-4000-8000-000000000805', company, 'Azeite', 'purchased', 'food', 'g', null, 0, 'informed')
  on conflict (id) do nothing;

  insert into public.item_packages (
    id, company_id, item_id, name, quantity, quantity_status, of_package_id
  )
  values
    ('e2e00000-0000-4000-8000-000000000811', company,
     'e2e00000-0000-4000-8000-000000000801', 'Bandeja', 30, 'real', null),
    ('e2e00000-0000-4000-8000-000000000812', company,
     'e2e00000-0000-4000-8000-000000000801', 'Caixa', 12, 'real',
     'e2e00000-0000-4000-8000-000000000811')
  on conflict (id) do nothing;
end;
$$;
