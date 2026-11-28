-- Synthetic seed: the fictitious Restaurante X (ADR 0004). Run as postgres by
-- supabase/seed/run.ts, after it created or found the two demo accounts
-- through the Auth Admin API; their ids arrive as psql variables.
--
-- Puts the demo company back to the seed state, touching ONLY rows whose
-- company_id is the demo id (de300000-...-0001): the company itself, its
-- memberships and its invites. Never e2e- or pgtap- data, never another
-- company. Prints one line saying what changed; running it twice changes
-- nothing the second time.
--
--   Restaurante X (de300000-0000-4000-8000-000000000001)
--     demo-dono@restaurante-x.test   owner
--     demo-admin@restaurante-x.test  admin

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

select string_agg(what || ': ' || n, ', ' order by what) from seed_changes;
