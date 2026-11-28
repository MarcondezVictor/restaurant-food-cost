-- End-to-end company for undoing a cancelled invite (#28). Synthetic data
-- only. Run as postgres by tests/e2e/undo-invite.spec.ts after each person
-- below signed in once (that creates their account through the e-mail code).
--
--   Restaurante W (e2e00000-...-0004)
--     e2e-w-dono     owner
--     e2e-w-admin    admin
--     e2e-w-gerente  manager
--     e2e-w-chef     chef
--   e2e-w-fora signs in but belongs to no company.
--
-- Running it twice changes nothing.
do $$
declare
  missing text;
begin
  select string_agg(email, ', ') into missing
  from (values
    ('e2e-w-dono@restaurante-x.test'),
    ('e2e-w-admin@restaurante-x.test'),
    ('e2e-w-gerente@restaurante-x.test'),
    ('e2e-w-chef@restaurante-x.test')
  ) as wanted (email)
  where not exists (select 1 from auth.users u where u.email = wanted.email);

  if missing is not null then
    raise exception 'Sign in once before this fixture: %', missing;
  end if;

  insert into public.companies (id, name)
  values ('e2e00000-0000-0000-0000-000000000004', 'Restaurante W')
  on conflict (id) do nothing;

  insert into public.memberships (company_id, user_id, role)
  select 'e2e00000-0000-0000-0000-000000000004', u.id, r.role::public.member_role
  from (values
    ('e2e-w-dono@restaurante-x.test', 'owner'),
    ('e2e-w-admin@restaurante-x.test', 'admin'),
    ('e2e-w-gerente@restaurante-x.test', 'manager'),
    ('e2e-w-chef@restaurante-x.test', 'chef')
  ) as r (email, role)
  join auth.users u on u.email = r.email
  on conflict (company_id, user_id) do nothing;
end;
$$;
