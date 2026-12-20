-- End-to-end company for the stock counts (R23). Synthetic data only. Run as
-- postgres by tests/e2e/counts.spec.ts after both people signed in once (that
-- creates the accounts through the e-mail code).
--
--   Restaurante C (e2e00000-...-0010): owner e2e-c-dono, and e2e-c-equipe, who
--   is admin here, and manager and chef later in the spec. Ten items, no place
--   and no count.
--
-- Running it twice changes nothing.
do $$
declare
  company uuid := 'e2e00000-0000-0000-0000-000000000010';
begin
  if (select count(*) from auth.users
      where email in ('e2e-c-dono@restaurante-x.test', 'e2e-c-equipe@restaurante-x.test')) <> 2 then
    raise exception 'Sign in once as e2e-c-dono and e2e-c-equipe before this fixture.';
  end if;

  insert into public.companies (id, name) values (company, 'Restaurante C')
  on conflict (id) do nothing;
  insert into public.memberships (company_id, user_id, role)
  select company, id,
    case email when 'e2e-c-dono@restaurante-x.test' then 'owner' else 'admin' end::public.member_role
  from auth.users
  where email in ('e2e-c-dono@restaurante-x.test', 'e2e-c-equipe@restaurante-x.test')
  on conflict (company_id, user_id) do nothing;

  insert into public.items (
    id, company_id, name, kind, item_group, base_unit, unit_size_status, loss_percent, loss_status
  )
  values
    ('e2e00000-0000-4000-8000-000000001001', company, 'Banana', 'purchased', 'food', 'un', 'missing', 0, 'informed'),
    ('e2e00000-0000-4000-8000-000000001002', company, 'Cogumelo', 'purchased', 'food', 'g', null, 0, 'informed'),
    ('e2e00000-0000-4000-8000-000000001003', company, 'Farinha', 'purchased', 'food', 'g', null, 0, 'informed'),
    ('e2e00000-0000-4000-8000-000000001004', company, 'Leite', 'purchased', 'food', 'ml', null, 0, 'informed'),
    ('e2e00000-0000-4000-8000-000000001005', company, 'Manteiga', 'purchased', 'food', 'g', null, 0, 'informed'),
    ('e2e00000-0000-4000-8000-000000001006', company, 'Molho branco', 'prepared', 'food', 'g', null, 0, 'informed'),
    ('e2e00000-0000-4000-8000-000000001007', company, 'Ovo', 'purchased', 'food', 'un', 'missing', 0, 'informed'),
    ('e2e00000-0000-4000-8000-000000001008', company, 'Pão', 'purchased', 'food', 'un', 'missing', 0, 'informed'),
    ('e2e00000-0000-4000-8000-000000001009', company, 'Queijo', 'purchased', 'food', 'g', null, 0, 'informed'),
    ('e2e00000-0000-4000-8000-000000001010', company, 'Refrigerante', 'purchased', 'beverage', 'un', 'missing', 0, 'informed')
  on conflict (id) do nothing;

  insert into public.item_packages (
    id, company_id, item_id, name, quantity, quantity_status, of_package_id
  )
  values
    ('e2e00000-0000-4000-8000-000000001103', company,
     'e2e00000-0000-4000-8000-000000001003', 'Saco', 5000, 'real', null),
    ('e2e00000-0000-4000-8000-000000001104', company,
     'e2e00000-0000-4000-8000-000000001004', 'Garrafa', 1000, 'real', null),
    ('e2e00000-0000-4000-8000-000000001106', company,
     'e2e00000-0000-4000-8000-000000001006', 'Pote', 2000, 'real', null),
    ('e2e00000-0000-4000-8000-000000001107', company,
     'e2e00000-0000-4000-8000-000000001007', 'Bandeja', 30, 'real', null),
    ('e2e00000-0000-4000-8000-000000001117', company,
     'e2e00000-0000-4000-8000-000000001007', 'Caixa', 12, 'real',
     'e2e00000-0000-4000-8000-000000001107')
  on conflict (id) do nothing;

  update public.items i set count_package_id = p.id
  from public.item_packages p
  where i.company_id = company and p.item_id = i.id and p.of_package_id is null
    and i.count_package_id is null;
end;
$$;
