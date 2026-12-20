-- R7: items and item_packages. Who can and who cannot, links, values and
-- status, cycles, the base unit lock, names, archive and restore.
-- pgTAP runs in one session: two people saving at the same time is not
-- covered here (checked by hand, see the PR of #48).
begin;

select plan(87);

-- Synthetic setup (as postgres): company A with the four roles, company B
-- with one owner, and one signed-in person with no company.
insert into auth.users (id, email, email_confirmed_at, aud, role) values
  ('7e570000-0000-0000-0011-000000000001', 'pgtap-owner@restaurante-x.test', now(), 'authenticated', 'authenticated'),
  ('7e570000-0000-0000-0011-000000000002', 'pgtap-admin@restaurante-x.test', now(), 'authenticated', 'authenticated'),
  ('7e570000-0000-0000-0011-000000000003', 'pgtap-manager@restaurante-x.test', now(), 'authenticated', 'authenticated'),
  ('7e570000-0000-0000-0011-000000000004', 'pgtap-chef@restaurante-x.test', now(), 'authenticated', 'authenticated'),
  ('7e570000-0000-0000-0022-000000000001', 'pgtap-owner@restaurante-y.test', now(), 'authenticated', 'authenticated'),
  ('7e570000-0000-0000-0033-000000000001', 'pgtap-outsider@restaurante-x.test', now(), 'authenticated', 'authenticated');

insert into public.companies (id, name) values
  ('7e570000-0000-0000-00aa-000000000001', 'Restaurante X'),
  ('7e570000-0000-0000-00bb-000000000001', 'Restaurante Y');

insert into public.memberships (company_id, user_id, role) values
  ('7e570000-0000-0000-00aa-000000000001', '7e570000-0000-0000-0011-000000000001', 'owner'),
  ('7e570000-0000-0000-00aa-000000000001', '7e570000-0000-0000-0011-000000000002', 'admin'),
  ('7e570000-0000-0000-00aa-000000000001', '7e570000-0000-0000-0011-000000000003', 'manager'),
  ('7e570000-0000-0000-00aa-000000000001', '7e570000-0000-0000-0011-000000000004', 'chef'),
  ('7e570000-0000-0000-00bb-000000000001', '7e570000-0000-0000-0022-000000000001', 'owner');

-- A: eggs (box of trays of units), flour without packages. B: one item, one package.
insert into public.items (id, company_id, name, kind, base_unit, unit_size_status) values
  ('7e570000-0000-0000-01aa-000000000001', '7e570000-0000-0000-00aa-000000000001', 'Ovo', 'purchased', 'un', 'missing'),
  ('7e570000-0000-0000-01bb-000000000001', '7e570000-0000-0000-00bb-000000000001', 'Ovo', 'purchased', 'un', 'missing');
insert into public.items (id, company_id, name, kind, base_unit) values
  ('7e570000-0000-0000-01aa-000000000002', '7e570000-0000-0000-00aa-000000000001', 'Farinha', 'purchased', 'g');
insert into public.item_packages (id, company_id, item_id, name, quantity, quantity_status, of_package_id) values
  ('7e570000-0000-0000-02aa-000000000001', '7e570000-0000-0000-00aa-000000000001', '7e570000-0000-0000-01aa-000000000001', 'Bandeja', 30, 'real', null),
  ('7e570000-0000-0000-02aa-000000000002', '7e570000-0000-0000-00aa-000000000001', '7e570000-0000-0000-01aa-000000000001', 'Caixa', 12, 'real', '7e570000-0000-0000-02aa-000000000001'),
  ('7e570000-0000-0000-02bb-000000000001', '7e570000-0000-0000-00bb-000000000001', '7e570000-0000-0000-01bb-000000000001', 'Bandeja', 30, 'real', null);

-- Signs in as one of the people above.
create function pg_temp.sign_in(user_id text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', user_id, 'role', 'authenticated')::text, true);
$$;

-- How many rows a statement wrote.
create function pg_temp.rows_of(statement text) returns int language plpgsql as $$
declare n int;
begin
  execute statement;
  get diagnostics n = row_count;
  return n;
end;
$$;

-- ---------------------------------------------------------------------------
-- RLS and grants
-- ---------------------------------------------------------------------------

select ok((select relrowsecurity from pg_class where oid = 'public.items'::regclass), 'RLS on items');
select ok((select relrowsecurity from pg_class where oid = 'public.item_packages'::regclass), 'RLS on item_packages');
select ok(
  not exists (
    select 1 from information_schema.role_table_grants
    where table_schema = 'public' and table_name in ('items', 'item_packages')
      and (grantee in ('PUBLIC', 'anon', 'service_role')
        or (grantee = 'authenticated' and privilege_type <> 'SELECT'))
  ),
  'table grants: only select, only to authenticated'
);
select ok(
  not exists (
    select 1 from information_schema.column_privileges
    where table_schema = 'public' and table_name in ('items', 'item_packages')
      and grantee in ('PUBLIC', 'anon', 'service_role')
  ),
  'no column grant to anon or service_role'
);
select is(
  (select string_agg(distinct column_name::text, ',' order by column_name::text)
   from information_schema.column_privileges
   where table_schema = 'public' and table_name in ('items', 'item_packages')
     and grantee = 'authenticated' and privilege_type = 'UPDATE'
     and column_name in ('id', 'company_id', 'item_id', 'created_at')),
  null,
  'id, company_id, item_id and created_at can never be updated'
);
select ok(
  not has_function_privilege('authenticated', 'public.item_packages_no_cycle()', 'execute')
  and not has_function_privilege('authenticated', 'public.items_base_unit_locked()', 'execute')
  and not has_function_privilege('authenticated', 'public.stamp_archived_at()', 'execute'),
  'nobody calls the trigger functions directly'
);

-- ---------------------------------------------------------------------------
-- Owner and admin of A: read, insert, update, archive, restore
-- ---------------------------------------------------------------------------

set local role authenticated;

select pg_temp.sign_in('7e570000-0000-0000-0011-000000000001');
select is((select count(*) from public.items), 2::bigint, 'owner of A reads the 2 items of A');
select is((select count(*) from public.item_packages), 2::bigint, 'owner of A reads the 2 packages of A');
select lives_ok(
  $$insert into public.items (company_id, name, kind, base_unit) values ('7e570000-0000-0000-00aa-000000000001', 'Leite', 'purchased', 'ml')$$,
  'owner inserts an item');
select lives_ok(
  $$insert into public.item_packages (company_id, item_id, name, quantity, quantity_status) values ('7e570000-0000-0000-00aa-000000000001', '7e570000-0000-0000-01aa-000000000001', 'Pente', 20, 'informed')$$,
  'owner inserts a package');
select is(pg_temp.rows_of($$update public.items set name = 'Leite integral' where name = 'Leite'$$), 1, 'owner updates an item');
select is(pg_temp.rows_of($$update public.item_packages set quantity = 24 where name = 'Pente'$$), 1, 'owner updates a package');
select is(pg_temp.rows_of($$update public.items set archived_at = now() where name = 'Leite integral'$$), 1, 'owner archives an item');
select is(pg_temp.rows_of($$update public.items set archived_at = null where name = 'Leite integral'$$), 1, 'owner restores an item');
select is(pg_temp.rows_of($$update public.item_packages set archived_at = now() where name = 'Pente'$$), 1, 'owner archives a package');
select is(pg_temp.rows_of($$update public.item_packages set archived_at = null where name = 'Pente'$$), 1, 'owner restores a package');
select throws_ok('delete from public.items', '42501', null, 'owner cannot delete items');
select throws_ok('delete from public.item_packages', '42501', null, 'owner cannot delete packages');

select pg_temp.sign_in('7e570000-0000-0000-0011-000000000002');
select is((select count(*) from public.items), 3::bigint, 'admin of A reads the items of A');
select lives_ok(
  $$insert into public.items (company_id, name, kind, base_unit) values ('7e570000-0000-0000-00aa-000000000001', 'Molho branco', 'prepared', 'g')$$,
  'admin inserts a prepared item');
select lives_ok(
  $$insert into public.item_packages (company_id, item_id, name) values ('7e570000-0000-0000-00aa-000000000001', '7e570000-0000-0000-01aa-000000000001', 'Balde')$$,
  'admin inserts a package of unknown quantity');
select is(pg_temp.rows_of($$update public.items set archived_at = now() where name = 'Molho branco'$$), 1, 'admin archives an item');
select is(pg_temp.rows_of($$update public.items set archived_at = null where name = 'Molho branco'$$), 1, 'admin restores an item');
select is(pg_temp.rows_of($$update public.item_packages set archived_at = now() where name = 'Balde'$$), 1, 'admin archives a package');
select throws_ok('delete from public.items', '42501', null, 'admin cannot delete items');

-- ---------------------------------------------------------------------------
-- Manager and chef of A: read only
-- ---------------------------------------------------------------------------

select pg_temp.sign_in('7e570000-0000-0000-0011-000000000003');
select is((select count(*) from public.items), 4::bigint, 'manager reads the items of A');
select is((select count(*) from public.item_packages), 4::bigint, 'manager reads the packages of A');
select throws_ok(
  $$insert into public.items (company_id, name, kind, base_unit) values ('7e570000-0000-0000-00aa-000000000001', 'Sal', 'purchased', 'g')$$,
  '42501', null, 'manager cannot insert an item');
select throws_ok(
  $$insert into public.item_packages (company_id, item_id, name) values ('7e570000-0000-0000-00aa-000000000001', '7e570000-0000-0000-01aa-000000000001', 'Saco')$$,
  '42501', null, 'manager cannot insert a package');
select is(pg_temp.rows_of($$update public.items set archived_at = now()$$), 0, 'manager archives no item');
select is(pg_temp.rows_of($$update public.item_packages set quantity = 1, quantity_status = 'real'$$), 0, 'manager updates no package');
select throws_ok('delete from public.items', '42501', null, 'manager cannot delete items');

select pg_temp.sign_in('7e570000-0000-0000-0011-000000000004');
select is((select count(*) from public.items), 4::bigint, 'chef reads the items of A');
select is((select count(*) from public.item_packages), 4::bigint, 'chef reads the packages of A');
select throws_ok(
  $$insert into public.items (company_id, name, kind, base_unit) values ('7e570000-0000-0000-00aa-000000000001', 'Sal', 'purchased', 'g')$$,
  '42501', null, 'chef cannot insert an item');
select throws_ok(
  $$insert into public.item_packages (company_id, item_id, name) values ('7e570000-0000-0000-00aa-000000000001', '7e570000-0000-0000-01aa-000000000001', 'Saco')$$,
  '42501', null, 'chef cannot insert a package');
select is(pg_temp.rows_of($$update public.items set archived_at = now()$$), 0, 'chef archives no item');
select is(pg_temp.rows_of($$update public.item_packages set archived_at = now()$$), 0, 'chef archives no package');
select throws_ok('delete from public.item_packages', '42501', null, 'chef cannot delete packages');

-- ---------------------------------------------------------------------------
-- Owner of B, and a person with no company: nothing of A
-- ---------------------------------------------------------------------------

select pg_temp.sign_in('7e570000-0000-0000-0022-000000000001');
select is((select count(*) from public.items where company_id = '7e570000-0000-0000-00aa-000000000001'), 0::bigint, 'owner of B reads no item of A');
select is((select count(*) from public.item_packages where company_id = '7e570000-0000-0000-00aa-000000000001'), 0::bigint, 'owner of B reads no package of A');
select throws_ok(
  $$insert into public.items (company_id, name, kind, base_unit) values ('7e570000-0000-0000-00aa-000000000001', 'Sal', 'purchased', 'g')$$,
  '42501', null, 'owner of B cannot insert an item in A');
select is(pg_temp.rows_of($$update public.items set archived_at = now() where company_id = '7e570000-0000-0000-00aa-000000000001'$$), 0, 'owner of B archives nothing of A');
select is(pg_temp.rows_of($$update public.item_packages set archived_at = now() where company_id = '7e570000-0000-0000-00aa-000000000001'$$), 0, 'owner of B updates no package of A');
select throws_ok(
  $$insert into public.item_packages (company_id, item_id, name) values ('7e570000-0000-0000-00bb-000000000001', '7e570000-0000-0000-01aa-000000000001', 'Saco')$$,
  '23503', null, 'owner of B cannot link a package of B to an item of A');
select throws_ok(
  $$insert into public.item_packages (company_id, item_id, name, of_package_id) values ('7e570000-0000-0000-00bb-000000000001', '7e570000-0000-0000-01bb-000000000001', 'Saco', '7e570000-0000-0000-02aa-000000000001')$$,
  '23503', null, 'owner of B cannot put a package of A inside one of B');
select throws_ok(
  $$update public.items set count_package_id = '7e570000-0000-0000-02aa-000000000001' where id = '7e570000-0000-0000-01bb-000000000001'$$,
  '23503', null, 'owner of B cannot count in a package of A');

select pg_temp.sign_in('7e570000-0000-0000-0033-000000000001');
select is((select count(*) from public.items), 0::bigint, 'a person with no company reads no items');
select is((select count(*) from public.item_packages), 0::bigint, 'a person with no company reads no packages');
select throws_ok(
  $$insert into public.items (company_id, name, kind, base_unit) values ('7e570000-0000-0000-00aa-000000000001', 'Sal', 'purchased', 'g')$$,
  '42501', null, 'a person with no company cannot insert an item');

reset role;
set local role anon;
select throws_ok('select 1 from public.items', '42501', null, 'anon cannot read items');
select throws_ok('select 1 from public.item_packages', '42501', null, 'anon cannot read packages');
reset role;

-- ---------------------------------------------------------------------------
-- Values and status (as the owner of A)
-- ---------------------------------------------------------------------------

set local role authenticated;
select pg_temp.sign_in('7e570000-0000-0000-0011-000000000001');

-- Sets loss on the flour.
create function pg_temp.loss(value numeric, status text) returns void language sql as $$
  update public.items set loss_percent = value, loss_status = status::public.data_status
  where id = '7e570000-0000-0000-01aa-000000000002';
$$;
-- Sets the quantity of the tray.
create function pg_temp.quantity(value numeric, status text) returns void language sql as $$
  update public.item_packages set quantity = value, quantity_status = status::public.data_status
  where id = '7e570000-0000-0000-02aa-000000000001';
$$;
-- Sets the unit size of an item: egg (un) or flour (g).
create function pg_temp.unit_size(item int, value numeric, unit text, status text) returns void language sql as $$
  update public.items set unit_size = value, unit_size_unit = unit::public.base_unit, unit_size_status = status::public.data_status
  where id = ('7e570000-0000-0000-01aa-00000000000' || item)::uuid;
$$;

select results_eq(
  $$select loss_percent, loss_status::text from public.items where id = '7e570000-0000-0000-01aa-000000000002'$$,
  $$values (null::numeric, 'missing')$$,
  'loss starts empty and missing');
select lives_ok($$select pg_temp.loss(0, 'informed')$$, 'loss 0 is a value');
select lives_ok($$select pg_temp.loss(90, 'simulated')$$, 'loss 90 is accepted');
select throws_ok($$select pg_temp.loss(-1, 'real')$$, '23514', null, 'loss below 0 is refused');
select throws_ok($$select pg_temp.loss(90.01, 'real')$$, '23514', null, 'loss above 90 is refused');
select throws_ok($$select pg_temp.loss('NaN', 'real')$$, '23514', null, 'loss NaN is refused');
select throws_ok($$select pg_temp.loss(5, 'missing')$$, '23514', null, 'a loss with status missing is refused');
select throws_ok($$select pg_temp.loss(null, 'real')$$, '23514', null, 'an empty loss cannot be real');

select lives_ok($$select pg_temp.quantity(0.5, 'simulated')$$, 'a quantity above 0 is accepted');
select lives_ok($$select pg_temp.quantity(null, 'missing')$$, 'an unknown quantity is empty and missing');
select throws_ok($$select pg_temp.quantity(0, 'real')$$, '23514', null, 'quantity 0 is refused');
select throws_ok($$select pg_temp.quantity(-1, 'real')$$, '23514', null, 'a negative quantity is refused');
select throws_ok($$select pg_temp.quantity('NaN', 'real')$$, '23514', null, 'quantity NaN is refused');
select throws_ok($$select pg_temp.quantity('Infinity', 'real')$$, '23514', null, 'an infinite quantity is refused');
select throws_ok($$select pg_temp.quantity(12, 'missing')$$, '23514', null, 'a quantity with status missing is refused');
select throws_ok($$select pg_temp.quantity(null, 'informed')$$, '23514', null, 'an empty quantity cannot be informed');

select lives_ok($$select pg_temp.unit_size(1, 50, 'g', 'simulated')$$, 'an item in un can have a unit size');
select throws_ok($$select pg_temp.unit_size(1, 50, null, 'real')$$, '23514', null, 'a unit size needs g or ml');
select throws_ok($$select pg_temp.unit_size(1, 50, 'un', 'real')$$, '23514', null, 'a unit size cannot be in un');
select throws_ok($$select pg_temp.unit_size(1, null, null, 'real')$$, '23514', null, 'an empty unit size cannot be real');
select throws_ok($$select pg_temp.unit_size(1, null, null, null)$$, '23514', null, 'an item in un needs a unit size status');
select throws_ok($$select pg_temp.unit_size(2, 50, 'g', 'real')$$, '23514', null, 'an item in g has no unit size');

-- ---------------------------------------------------------------------------
-- Links and cycles inside company A
-- ---------------------------------------------------------------------------

select throws_ok(
  $$insert into public.item_packages (company_id, item_id, name, of_package_id) values ('7e570000-0000-0000-00aa-000000000001', '7e570000-0000-0000-01aa-000000000002', 'Saco', '7e570000-0000-0000-02aa-000000000001')$$,
  '23503', null, 'a package cannot hold a package of another item');
select throws_ok(
  $$update public.items set count_package_id = '7e570000-0000-0000-02aa-000000000001' where id = '7e570000-0000-0000-01aa-000000000002'$$,
  '23503', null, 'an item cannot be counted in a package of another item');
select lives_ok(
  $$update public.items set count_package_id = '7e570000-0000-0000-02aa-000000000001' where id = '7e570000-0000-0000-01aa-000000000001'$$,
  'an item can be counted in its own package');

reset role;
insert into public.item_packages (id, company_id, item_id, name, quantity, quantity_status, of_package_id) values
  ('7e570000-0000-0000-02aa-000000000003', '7e570000-0000-0000-00aa-000000000001', '7e570000-0000-0000-01aa-000000000001', 'Palete', 10, 'real', '7e570000-0000-0000-02aa-000000000002');
set local role authenticated;

select throws_ok(
  $$update public.item_packages set of_package_id = id where id = '7e570000-0000-0000-02aa-000000000001'$$,
  '23514', 'a package cannot contain itself, directly or through others', 'a package cannot contain itself');
select throws_ok(
  $$update public.item_packages set of_package_id = '7e570000-0000-0000-02aa-000000000002' where id = '7e570000-0000-0000-02aa-000000000001'$$,
  '23514', 'a package cannot contain itself, directly or through others', 'a loop of two is refused');
select throws_ok(
  $$update public.item_packages set of_package_id = '7e570000-0000-0000-02aa-000000000003' where id = '7e570000-0000-0000-02aa-000000000001'$$,
  '23514', 'a package cannot contain itself, directly or through others', 'a loop of three is refused');

-- ---------------------------------------------------------------------------
-- Base unit: free until the first package, then locked
-- ---------------------------------------------------------------------------

select lives_ok(
  $$update public.items set base_unit = 'ml' where id = '7e570000-0000-0000-01aa-000000000002'$$,
  'the base unit can change while there is no package');
insert into public.item_packages (company_id, item_id, name, quantity, quantity_status) values
  ('7e570000-0000-0000-00aa-000000000001', '7e570000-0000-0000-01aa-000000000002', 'Saco', 5000, 'real');
update public.item_packages set archived_at = now() where name = 'Saco';
select throws_ok(
  $$update public.items set base_unit = 'g' where id = '7e570000-0000-0000-01aa-000000000002'$$,
  '23514', 'the base unit cannot change after the item has a package', 'the base unit is locked by a package, even archived');

-- ---------------------------------------------------------------------------
-- Names, archive and restore
-- ---------------------------------------------------------------------------

select throws_ok(
  $$insert into public.items (company_id, name, kind, base_unit) values ('7e570000-0000-0000-00aa-000000000001', '  FARINHA ', 'prepared', 'g')$$,
  '23505', null, 'two active items cannot have the same name');
select throws_ok(
  $$insert into public.item_packages (company_id, item_id, name) values ('7e570000-0000-0000-00aa-000000000001', '7e570000-0000-0000-01aa-000000000001', 'caixa ')$$,
  '23505', null, 'two active packages of one item cannot have the same name');
update public.items set archived_at = '2000-01-01' where id = '7e570000-0000-0000-01aa-000000000002';
select is(
  (select archived_at from public.items where id = '7e570000-0000-0000-01aa-000000000002'), now(),
  'archiving stamps the real time');
select lives_ok(
  $$insert into public.items (company_id, name, kind, base_unit) values ('7e570000-0000-0000-00aa-000000000001', 'Farinha', 'purchased', 'g')$$,
  'an archived item frees its name');
select throws_ok(
  $$update public.items set archived_at = null where id = '7e570000-0000-0000-01aa-000000000002'$$,
  '23505', null, 'restoring is refused while another active item has the name');

reset role;

select * from finish();
rollback;
