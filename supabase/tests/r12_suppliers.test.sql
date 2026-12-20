-- R12: suppliers and supplier_items. Who can and who cannot, links, loose
-- units, repeats, the base unit lock, names, archive and restore.
-- pgTAP runs in one session: two people saving at the same time is not
-- covered here (checked by hand, see the PR of #60).
begin;

select plan(99);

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

insert into public.items (id, company_id, name, kind, base_unit, unit_size_status) values
  ('7e570000-0000-0000-01aa-000000000001', '7e570000-0000-0000-00aa-000000000001', 'Ovo', 'purchased', 'un', 'missing'),
  ('7e570000-0000-0000-01aa-000000000004', '7e570000-0000-0000-00aa-000000000001', 'Banana', 'purchased', 'un', 'missing'),
  ('7e570000-0000-0000-01bb-000000000001', '7e570000-0000-0000-00bb-000000000001', 'Ovo', 'purchased', 'un', 'missing');
insert into public.items (id, company_id, name, kind, base_unit) values
  ('7e570000-0000-0000-01aa-000000000002', '7e570000-0000-0000-00aa-000000000001', 'Farinha', 'purchased', 'g'),
  ('7e570000-0000-0000-01aa-000000000003', '7e570000-0000-0000-00aa-000000000001', 'Leite', 'purchased', 'ml'),
  ('7e570000-0000-0000-01aa-000000000005', '7e570000-0000-0000-00aa-000000000001', 'Sal', 'purchased', 'g');
insert into public.item_packages (id, company_id, item_id, name, quantity, quantity_status, of_package_id) values
  ('7e570000-0000-0000-02aa-000000000001', '7e570000-0000-0000-00aa-000000000001', '7e570000-0000-0000-01aa-000000000001', 'Bandeja', 30, 'real', null),
  ('7e570000-0000-0000-02aa-000000000002', '7e570000-0000-0000-00aa-000000000001', '7e570000-0000-0000-01aa-000000000001', 'Caixa', 12, 'real', '7e570000-0000-0000-02aa-000000000001'),
  ('7e570000-0000-0000-02bb-000000000001', '7e570000-0000-0000-00bb-000000000001', '7e570000-0000-0000-01bb-000000000001', 'Bandeja', 30, 'real', null);

insert into public.suppliers (id, company_id, name) values
  ('7e570000-0000-0000-03aa-000000000001', '7e570000-0000-0000-00aa-000000000001', 'Atacado Exemplo'),
  ('7e570000-0000-0000-03aa-000000000002', '7e570000-0000-0000-00aa-000000000001', 'Hortifruti Exemplo'),
  ('7e570000-0000-0000-03bb-000000000001', '7e570000-0000-0000-00bb-000000000001', 'Atacado Exemplo');
insert into public.supplier_items (company_id, supplier_id, item_id, package_id, loose_unit) values ('7e570000-0000-0000-00aa-000000000001', '7e570000-0000-0000-03aa-000000000001', '7e570000-0000-0000-01aa-000000000001', '7e570000-0000-0000-02aa-000000000002', null);
insert into public.supplier_items (company_id, supplier_id, item_id, package_id, loose_unit) values ('7e570000-0000-0000-00bb-000000000001', '7e570000-0000-0000-03bb-000000000001', '7e570000-0000-0000-01bb-000000000001', '7e570000-0000-0000-02bb-000000000001', null);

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

select ok((select relrowsecurity from pg_class where oid = 'public.suppliers'::regclass), 'RLS on suppliers');
select ok((select relrowsecurity from pg_class where oid = 'public.supplier_items'::regclass), 'RLS on supplier_items');
select ok(
  not exists (
    select 1 from information_schema.role_table_grants
    where table_schema = 'public' and table_name in ('suppliers', 'supplier_items')
      and (grantee in ('PUBLIC', 'anon', 'service_role')
        or (grantee = 'authenticated' and privilege_type <> 'SELECT'))
  ),
  'table grants: only select, only to authenticated'
);
select ok(
  not exists (
    select 1 from information_schema.column_privileges
    where table_schema = 'public' and table_name in ('suppliers', 'supplier_items')
      and grantee in ('PUBLIC', 'anon', 'service_role')
  ),
  'no column grant to anon or service_role'
);
select is(
  (select string_agg(table_name || '.' || column_name, ',' order by table_name, column_name)
   from information_schema.column_privileges
   where table_schema = 'public' and table_name in ('suppliers', 'supplier_items')
     and grantee = 'authenticated' and privilege_type = 'UPDATE'),
  'supplier_items.archived_at,supplier_items.invoice_name,suppliers.archived_at,suppliers.name',
  'only the two names and archived_at can be updated'
);
select ok(
  not has_function_privilege('authenticated', 'public.supplier_items_unit_fits()', 'execute')
  and not has_function_privilege('authenticated', 'public.items_base_unit_locked_by_suppliers()', 'execute'),
  'nobody calls the trigger functions directly'
);

set local role authenticated;

-- ---------------------------------------------------------------------------
-- owner of A: read, insert, rename, archive, restore
-- ---------------------------------------------------------------------------

select pg_temp.sign_in('7e570000-0000-0000-0011-000000000001');
select is((select count(*) from public.suppliers), 2::bigint, 'owner reads the suppliers of A');
select is((select count(*) from public.supplier_items), 1::bigint, 'owner reads the products of A');
select lives_ok(
  $$insert into public.suppliers (company_id, name) values ('7e570000-0000-0000-00aa-000000000001', 'Fornecedor owner')$$,
  'owner inserts a supplier');
select lives_ok(
  $$insert into public.supplier_items (company_id, supplier_id, item_id, package_id, loose_unit) values ('7e570000-0000-0000-00aa-000000000001', '7e570000-0000-0000-03aa-000000000002', '7e570000-0000-0000-01aa-000000000002', null, 'g')$$,
  'owner inserts a product');
select is(pg_temp.rows_of($$update public.suppliers set name = 'Fornecedor owner novo' where name = 'Fornecedor owner'$$), 1, 'owner renames a supplier');
select is(pg_temp.rows_of($$update public.supplier_items set invoice_name = 'NOME NA NOTA' where item_id = '7e570000-0000-0000-01aa-000000000002'$$), 1, 'owner writes an invoice name');
select is(pg_temp.rows_of($$update public.suppliers set archived_at = now() where name = 'Fornecedor owner novo'$$), 1, 'owner archives in suppliers');
select is(pg_temp.rows_of($$update public.suppliers set archived_at = null where name = 'Fornecedor owner novo'$$), 1, 'owner restores in suppliers');
select throws_ok(
  $$delete from public.suppliers$$,
  '42501', null, 'owner cannot delete from suppliers');
select is(pg_temp.rows_of($$update public.supplier_items set archived_at = now() where item_id = '7e570000-0000-0000-01aa-000000000002'$$), 1, 'owner archives in supplier_items');
select is(pg_temp.rows_of($$update public.supplier_items set archived_at = null where item_id = '7e570000-0000-0000-01aa-000000000002'$$), 1, 'owner restores in supplier_items');
select throws_ok(
  $$delete from public.supplier_items$$,
  '42501', null, 'owner cannot delete from supplier_items');

-- ---------------------------------------------------------------------------
-- admin of A: read, insert, rename, archive, restore
-- ---------------------------------------------------------------------------

select pg_temp.sign_in('7e570000-0000-0000-0011-000000000002');
select is((select count(*) from public.suppliers), 3::bigint, 'admin reads the suppliers of A');
select is((select count(*) from public.supplier_items), 2::bigint, 'admin reads the products of A');
select lives_ok(
  $$insert into public.suppliers (company_id, name) values ('7e570000-0000-0000-00aa-000000000001', 'Fornecedor admin')$$,
  'admin inserts a supplier');
select lives_ok(
  $$insert into public.supplier_items (company_id, supplier_id, item_id, package_id, loose_unit) values ('7e570000-0000-0000-00aa-000000000001', '7e570000-0000-0000-03aa-000000000002', '7e570000-0000-0000-01aa-000000000005', null, 'g')$$,
  'admin inserts a product');
select is(pg_temp.rows_of($$update public.suppliers set name = 'Fornecedor admin novo' where name = 'Fornecedor admin'$$), 1, 'admin renames a supplier');
select is(pg_temp.rows_of($$update public.supplier_items set invoice_name = 'NOME NA NOTA' where item_id = '7e570000-0000-0000-01aa-000000000005'$$), 1, 'admin writes an invoice name');
select is(pg_temp.rows_of($$update public.suppliers set archived_at = now() where name = 'Fornecedor admin novo'$$), 1, 'admin archives in suppliers');
select is(pg_temp.rows_of($$update public.suppliers set archived_at = null where name = 'Fornecedor admin novo'$$), 1, 'admin restores in suppliers');
select throws_ok(
  $$delete from public.suppliers$$,
  '42501', null, 'admin cannot delete from suppliers');
select is(pg_temp.rows_of($$update public.supplier_items set archived_at = now() where item_id = '7e570000-0000-0000-01aa-000000000005'$$), 1, 'admin archives in supplier_items');
select is(pg_temp.rows_of($$update public.supplier_items set archived_at = null where item_id = '7e570000-0000-0000-01aa-000000000005'$$), 1, 'admin restores in supplier_items');
select throws_ok(
  $$delete from public.supplier_items$$,
  '42501', null, 'admin cannot delete from supplier_items');

-- ---------------------------------------------------------------------------
-- manager of A: read only
-- ---------------------------------------------------------------------------

select pg_temp.sign_in('7e570000-0000-0000-0011-000000000003');
select is((select count(*) from public.suppliers), 4::bigint, 'manager reads the suppliers of A');
select is((select count(*) from public.supplier_items), 3::bigint, 'manager reads the products of A');
select throws_ok(
  $$insert into public.suppliers (company_id, name) values ('7e570000-0000-0000-00aa-000000000001', 'Outro')$$,
  '42501', null, 'manager cannot insert a supplier');
select throws_ok(
  $$insert into public.supplier_items (company_id, supplier_id, item_id, package_id, loose_unit) values ('7e570000-0000-0000-00aa-000000000001', '7e570000-0000-0000-03aa-000000000002', '7e570000-0000-0000-01aa-000000000001', '7e570000-0000-0000-02aa-000000000002', null)$$,
  '42501', null, 'manager cannot insert a product');
select is(pg_temp.rows_of($$update public.suppliers set name = name$$), 0, 'manager renames no supplier');
select is(pg_temp.rows_of($$update public.suppliers set archived_at = now()$$), 0, 'manager archives no supplier');
select is(pg_temp.rows_of($$update public.supplier_items set invoice_name = 'X'$$), 0, 'manager writes no invoice name');
select is(pg_temp.rows_of($$update public.supplier_items set archived_at = now()$$), 0, 'manager archives no product');
select throws_ok(
  $$delete from public.suppliers$$,
  '42501', null, 'manager cannot delete suppliers');
select throws_ok(
  $$delete from public.supplier_items$$,
  '42501', null, 'manager cannot delete products');

-- ---------------------------------------------------------------------------
-- chef of A: read only
-- ---------------------------------------------------------------------------

select pg_temp.sign_in('7e570000-0000-0000-0011-000000000004');
select is((select count(*) from public.suppliers), 4::bigint, 'chef reads the suppliers of A');
select is((select count(*) from public.supplier_items), 3::bigint, 'chef reads the products of A');
select throws_ok(
  $$insert into public.suppliers (company_id, name) values ('7e570000-0000-0000-00aa-000000000001', 'Outro')$$,
  '42501', null, 'chef cannot insert a supplier');
select throws_ok(
  $$insert into public.supplier_items (company_id, supplier_id, item_id, package_id, loose_unit) values ('7e570000-0000-0000-00aa-000000000001', '7e570000-0000-0000-03aa-000000000002', '7e570000-0000-0000-01aa-000000000001', '7e570000-0000-0000-02aa-000000000002', null)$$,
  '42501', null, 'chef cannot insert a product');
select is(pg_temp.rows_of($$update public.suppliers set name = name$$), 0, 'chef renames no supplier');
select is(pg_temp.rows_of($$update public.suppliers set archived_at = now()$$), 0, 'chef archives no supplier');
select is(pg_temp.rows_of($$update public.supplier_items set invoice_name = 'X'$$), 0, 'chef writes no invoice name');
select is(pg_temp.rows_of($$update public.supplier_items set archived_at = now()$$), 0, 'chef archives no product');
select throws_ok(
  $$delete from public.suppliers$$,
  '42501', null, 'chef cannot delete suppliers');
select throws_ok(
  $$delete from public.supplier_items$$,
  '42501', null, 'chef cannot delete products');

-- ---------------------------------------------------------------------------
-- owner of B: nothing of A
-- ---------------------------------------------------------------------------

select pg_temp.sign_in('7e570000-0000-0000-0022-000000000001');
select is((select count(*) from public.suppliers), 1::bigint, 'owner of B reads only their own suppliers');
select is((select count(*) from public.supplier_items), 1::bigint, 'owner of B reads only their own products');
select throws_ok(
  $$insert into public.suppliers (company_id, name) values ('7e570000-0000-0000-00aa-000000000001', 'Outro')$$,
  '42501', null, 'owner of B cannot insert a supplier in A');
select throws_ok(
  $$insert into public.supplier_items (company_id, supplier_id, item_id, package_id, loose_unit) values ('7e570000-0000-0000-00aa-000000000001', '7e570000-0000-0000-03aa-000000000002', '7e570000-0000-0000-01aa-000000000001', '7e570000-0000-0000-02aa-000000000002', null)$$,
  '42501', null, 'owner of B cannot insert a product in A');
select is(pg_temp.rows_of($$update public.suppliers set archived_at = now() where company_id = '7e570000-0000-0000-00aa-000000000001'$$), 0, 'owner of B archives no supplier of A');
select is(pg_temp.rows_of($$update public.supplier_items set archived_at = now() where company_id = '7e570000-0000-0000-00aa-000000000001'$$), 0, 'owner of B archives no product of A');
select throws_ok(
  $$delete from public.suppliers$$,
  '42501', null, 'owner of B cannot delete suppliers');

-- ---------------------------------------------------------------------------
-- a person with no company: nothing of A
-- ---------------------------------------------------------------------------

select pg_temp.sign_in('7e570000-0000-0000-0033-000000000001');
select is((select count(*) from public.suppliers), 0::bigint, 'a person with no company reads only their own suppliers');
select is((select count(*) from public.supplier_items), 0::bigint, 'a person with no company reads only their own products');
select throws_ok(
  $$insert into public.suppliers (company_id, name) values ('7e570000-0000-0000-00aa-000000000001', 'Outro')$$,
  '42501', null, 'a person with no company cannot insert a supplier in A');
select throws_ok(
  $$insert into public.supplier_items (company_id, supplier_id, item_id, package_id, loose_unit) values ('7e570000-0000-0000-00aa-000000000001', '7e570000-0000-0000-03aa-000000000002', '7e570000-0000-0000-01aa-000000000001', '7e570000-0000-0000-02aa-000000000002', null)$$,
  '42501', null, 'a person with no company cannot insert a product in A');
select is(pg_temp.rows_of($$update public.suppliers set archived_at = now() where company_id = '7e570000-0000-0000-00aa-000000000001'$$), 0, 'a person with no company archives no supplier of A');
select is(pg_temp.rows_of($$update public.supplier_items set archived_at = now() where company_id = '7e570000-0000-0000-00aa-000000000001'$$), 0, 'a person with no company archives no product of A');
select throws_ok(
  $$delete from public.suppliers$$,
  '42501', null, 'a person with no company cannot delete suppliers');

reset role;
set local role anon;
select throws_ok(
  $$select 1 from public.suppliers$$,
  '42501', null, 'anon cannot read suppliers');
select throws_ok(
  $$select 1 from public.supplier_items$$,
  '42501', null, 'anon cannot read products');
select throws_ok(
  $$insert into public.suppliers (company_id, name) values ('7e570000-0000-0000-00aa-000000000001', 'Outro')$$,
  '42501', null, 'anon cannot insert a supplier');
reset role;

-- ---------------------------------------------------------------------------
-- Links: the same company, and a package of the same item
-- ---------------------------------------------------------------------------

set local role authenticated;
select pg_temp.sign_in('7e570000-0000-0000-0022-000000000001');
select throws_ok(
  $$insert into public.supplier_items (company_id, supplier_id, item_id, package_id, loose_unit) values ('7e570000-0000-0000-00bb-000000000001', '7e570000-0000-0000-03aa-000000000001', '7e570000-0000-0000-01bb-000000000001', '7e570000-0000-0000-02bb-000000000001', null)$$,
  '23503', null, 'a product of B cannot point to a supplier of A');
select throws_ok(
  $$insert into public.supplier_items (company_id, supplier_id, item_id, package_id, loose_unit) values ('7e570000-0000-0000-00bb-000000000001', '7e570000-0000-0000-03bb-000000000001', '7e570000-0000-0000-01aa-000000000001', null, 'un')$$,
  '23503', null, 'a product of B cannot point to an item of A');
select throws_ok(
  $$insert into public.supplier_items (company_id, supplier_id, item_id, package_id, loose_unit) values ('7e570000-0000-0000-00bb-000000000001', '7e570000-0000-0000-03bb-000000000001', '7e570000-0000-0000-01bb-000000000001', '7e570000-0000-0000-02aa-000000000002', null)$$,
  '23503', null, 'a product of B cannot point to a package of A');
select pg_temp.sign_in('7e570000-0000-0000-0011-000000000001');
select throws_ok(
  $$insert into public.supplier_items (company_id, supplier_id, item_id, package_id, loose_unit) values ('7e570000-0000-0000-00aa-000000000001', '7e570000-0000-0000-03aa-000000000001', '7e570000-0000-0000-01aa-000000000004', '7e570000-0000-0000-02aa-000000000002', null)$$,
  '23503', null, 'a product cannot point to a package of another item');

-- ---------------------------------------------------------------------------
-- In a package or loose, and the unit of a loose one
-- ---------------------------------------------------------------------------

select throws_ok(
  $$insert into public.supplier_items (company_id, supplier_id, item_id, package_id, loose_unit) values ('7e570000-0000-0000-00aa-000000000001', '7e570000-0000-0000-03aa-000000000001', '7e570000-0000-0000-01aa-000000000004', null, null)$$,
  '23514', null, 'neither a package nor a loose unit: refused');
select throws_ok(
  $$insert into public.supplier_items (company_id, supplier_id, item_id, package_id, loose_unit) values ('7e570000-0000-0000-00aa-000000000001', '7e570000-0000-0000-03aa-000000000001', '7e570000-0000-0000-01aa-000000000001', '7e570000-0000-0000-02aa-000000000001', 'un')$$,
  '23514', null, 'a package and a loose unit: refused');
select lives_ok(
  $$insert into public.supplier_items (company_id, supplier_id, item_id, package_id, loose_unit) values ('7e570000-0000-0000-00aa-000000000001', '7e570000-0000-0000-03aa-000000000001', '7e570000-0000-0000-01aa-000000000004', null, 'un')$$,
  'an item in units is sold by the unit');
select lives_ok(
  $$insert into public.supplier_items (company_id, supplier_id, item_id, package_id, loose_unit) values ('7e570000-0000-0000-00aa-000000000001', '7e570000-0000-0000-03aa-000000000001', '7e570000-0000-0000-01aa-000000000004', null, 'g')$$,
  'and by weight, side by side');
select throws_ok(
  $$insert into public.supplier_items (company_id, supplier_id, item_id, package_id, loose_unit) values ('7e570000-0000-0000-00aa-000000000001', '7e570000-0000-0000-03aa-000000000001', '7e570000-0000-0000-01aa-000000000004', null, 'un')$$,
  '23505', null, 'by the unit twice: refused');
select throws_ok(
  $$insert into public.supplier_items (company_id, supplier_id, item_id, package_id, loose_unit) values ('7e570000-0000-0000-00aa-000000000001', '7e570000-0000-0000-03aa-000000000001', '7e570000-0000-0000-01aa-000000000004', null, 'g')$$,
  '23505', null, 'by weight twice: refused');
select throws_ok(
  $$insert into public.supplier_items (company_id, supplier_id, item_id, package_id, loose_unit) values ('7e570000-0000-0000-00aa-000000000001', '7e570000-0000-0000-03aa-000000000001', '7e570000-0000-0000-01aa-000000000002', null, 'un')$$,
  '23514', null, 'an item in g is not sold loose in un');
select throws_ok(
  $$insert into public.supplier_items (company_id, supplier_id, item_id, package_id, loose_unit) values ('7e570000-0000-0000-00aa-000000000001', '7e570000-0000-0000-03aa-000000000001', '7e570000-0000-0000-01aa-000000000002', null, 'ml')$$,
  '23514', null, 'an item in g is not sold loose in ml');
select throws_ok(
  $$insert into public.supplier_items (company_id, supplier_id, item_id, package_id, loose_unit) values ('7e570000-0000-0000-00aa-000000000001', '7e570000-0000-0000-03aa-000000000001', '7e570000-0000-0000-01aa-000000000003', null, 'un')$$,
  '23514', null, 'an item in ml is not sold loose in un');
select throws_ok(
  $$insert into public.supplier_items (company_id, supplier_id, item_id, package_id, loose_unit) values ('7e570000-0000-0000-00aa-000000000001', '7e570000-0000-0000-03aa-000000000001', '7e570000-0000-0000-01aa-000000000003', null, 'g')$$,
  '23514', null, 'an item in ml is not sold loose in g');

-- ---------------------------------------------------------------------------
-- Repeats, archive and restore
-- ---------------------------------------------------------------------------

select throws_ok(
  $$insert into public.supplier_items (company_id, supplier_id, item_id, package_id, loose_unit) values ('7e570000-0000-0000-00aa-000000000001', '7e570000-0000-0000-03aa-000000000001', '7e570000-0000-0000-01aa-000000000001', '7e570000-0000-0000-02aa-000000000002', null)$$,
  '23505', null, 'the same item and package twice: refused');
select lives_ok(
  $$insert into public.supplier_items (company_id, supplier_id, item_id, package_id, loose_unit) values ('7e570000-0000-0000-00aa-000000000001', '7e570000-0000-0000-03aa-000000000001', '7e570000-0000-0000-01aa-000000000001', '7e570000-0000-0000-02aa-000000000001', null)$$,
  'the same item in another package');
select lives_ok(
  $$insert into public.supplier_items (company_id, supplier_id, item_id, package_id, loose_unit) values ('7e570000-0000-0000-00aa-000000000001', '7e570000-0000-0000-03aa-000000000002', '7e570000-0000-0000-01aa-000000000001', '7e570000-0000-0000-02aa-000000000002', null)$$,
  'the same item and package from another supplier');
select is(pg_temp.rows_of($$update public.supplier_items set archived_at = now() where item_id = '7e570000-0000-0000-01aa-000000000004' and loose_unit = 'g'$$), 1, 'a product is taken out');
select throws_ok(
  $$insert into public.supplier_items (company_id, supplier_id, item_id, package_id, loose_unit) values ('7e570000-0000-0000-00aa-000000000001', '7e570000-0000-0000-03aa-000000000001', '7e570000-0000-0000-01aa-000000000004', null, 'g')$$,
  '23505', null, 'taken out, it is still the same row: refused as new');
select is(pg_temp.rows_of($$update public.supplier_items set archived_at = null where item_id = '7e570000-0000-0000-01aa-000000000004' and loose_unit = 'g'$$), 1, 'and it comes back');
select throws_ok(
  $$insert into public.suppliers (company_id, name) values ('7e570000-0000-0000-00aa-000000000001', '  ATACADO exemplo ')$$,
  '23505', null, 'a repeated supplier name: refused');
select is(pg_temp.rows_of($$update public.suppliers set archived_at = '2000-01-01' where id = '7e570000-0000-0000-03aa-000000000001'$$), 1, 'a supplier is archived');
select ok((select archived_at > now() - interval '1 minute' from public.suppliers where id = '7e570000-0000-0000-03aa-000000000001'), 'with the real time, not the one sent');
select is((select count(*) from public.supplier_items where supplier_id = '7e570000-0000-0000-03aa-000000000001' and archived_at is null), 4::bigint, 'its products wait for it');
select lives_ok(
  $$insert into public.suppliers (company_id, name) values ('7e570000-0000-0000-00aa-000000000001', 'Atacado Exemplo')$$,
  'archiving frees the name');
select throws_ok(
  $$update public.suppliers set archived_at = null where id = '7e570000-0000-0000-03aa-000000000001'$$,
  '23505', null, 'it does not come back while the name is taken');
select throws_ok(
  $$insert into public.suppliers (company_id, name) values ('7e570000-0000-0000-00aa-000000000001', '   ')$$,
  '23514', null, 'an empty supplier name: refused');
select throws_ok(
  $$update public.supplier_items set invoice_name = ' '$$,
  '23514', null, 'an empty invoice name: refused, unknown is null');

-- ---------------------------------------------------------------------------
-- The base unit of an item in the catalog
-- ---------------------------------------------------------------------------

select throws_ok(
  $$update public.items set base_unit = 'ml' where id = '7e570000-0000-0000-01aa-000000000002'$$,
  '23514', null, 'an item sold loose keeps its base unit');
update public.supplier_items set archived_at = now() where item_id = '7e570000-0000-0000-01aa-000000000002';
select throws_ok(
  $$update public.items set base_unit = 'ml' where id = '7e570000-0000-0000-01aa-000000000002'$$,
  '23514', null, 'also after the product is taken out');
select is(pg_temp.rows_of($$update public.items set base_unit = 'g' where id = '7e570000-0000-0000-01aa-000000000003'$$), 1, 'an item no supplier sells can change');

-- ---------------------------------------------------------------------------
-- Archiving an item or a package changes nothing in the catalog
-- ---------------------------------------------------------------------------

update public.items set archived_at = now() where id = '7e570000-0000-0000-01aa-000000000001';
update public.item_packages set archived_at = now() where id = '7e570000-0000-0000-02aa-000000000001';
select is((select count(*) from public.supplier_items where item_id = '7e570000-0000-0000-01aa-000000000001' and archived_at is null), 3::bigint, 'the products stay');

select * from finish();
rollback;
