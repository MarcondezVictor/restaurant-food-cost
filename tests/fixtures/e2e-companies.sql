-- End-to-end companies. Synthetic data only. Run as postgres by the E2E
-- helper (tests/e2e/db.ts) after e2e-dono and e2e-outro signed in once
-- (that creates their accounts through the e-mail code). Companies are not
-- created from a screen yet, so they come from SQL.
--
--   Restaurante X (e2e00000-...-0001): owner e2e-dono
--   Restaurante Y (e2e00000-...-0002): owner e2e-outro; e2e-dono is added as
--     owner later in the run, to show the company list
--
-- Running it twice changes nothing.
do $$
declare
  dono uuid;
  outro uuid;
begin
  select id into dono from auth.users where email = 'e2e-dono@restaurante-x.test';
  select id into outro from auth.users where email = 'e2e-outro@restaurante-x.test';

  if dono is null or outro is null then
    raise exception 'Sign in once as e2e-dono@ and e2e-outro@restaurante-x.test before this fixture.';
  end if;

  insert into public.companies (id, name) values
    ('e2e00000-0000-0000-0000-000000000001', 'Restaurante X'),
    ('e2e00000-0000-0000-0000-000000000002', 'Restaurante Y')
  on conflict (id) do nothing;

  insert into public.memberships (company_id, user_id, role) values
    ('e2e00000-0000-0000-0000-000000000001', dono, 'owner'),
    ('e2e00000-0000-0000-0000-000000000002', outro, 'owner')
  on conflict (company_id, user_id) do nothing;
end;
$$;
