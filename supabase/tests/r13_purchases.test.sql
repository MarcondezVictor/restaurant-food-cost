-- R13: purchases, purchase_lines, save_purchase and the two reads. Who can and
-- who cannot, links, what the database calculates, the sum of a checked
-- invoice, saving once, correcting, cancelling.
-- pgTAP runs in one session: two people saving at the same time is not
-- covered here (checked by hand, see the PR of #64).
begin;

select no_plan();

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

-- Ovo (box of 12 trays of 30), Farinha (by weight), Hambúrguer (by the unit,
-- one weighs 150 g), Banana (by the unit, weight unknown), Azeite (bottle with
-- no size).
insert into public.items (id, company_id, name, kind, base_unit, unit_size, unit_size_unit, unit_size_status) values
  ('7e570000-0000-0000-01aa-000000000001', '7e570000-0000-0000-00aa-000000000001', 'Ovo', 'purchased', 'un', null, null, 'missing'),
  ('7e570000-0000-0000-01aa-000000000002', '7e570000-0000-0000-00aa-000000000001', 'Farinha', 'purchased', 'g', null, null, null),
  ('7e570000-0000-0000-01aa-000000000003', '7e570000-0000-0000-00aa-000000000001', 'Hambúrguer', 'purchased', 'un', 150, 'g', 'informed'),
  ('7e570000-0000-0000-01aa-000000000004', '7e570000-0000-0000-00aa-000000000001', 'Banana', 'purchased', 'un', null, null, 'missing'),
  ('7e570000-0000-0000-01aa-000000000005', '7e570000-0000-0000-00aa-000000000001', 'Azeite', 'purchased', 'ml', null, null, null),
  ('7e570000-0000-0000-01bb-000000000001', '7e570000-0000-0000-00bb-000000000001', 'Ovo', 'purchased', 'un', null, null, 'missing');
insert into public.item_packages (id, company_id, item_id, name, quantity, quantity_status, of_package_id) values
  ('7e570000-0000-0000-02aa-000000000001', '7e570000-0000-0000-00aa-000000000001', '7e570000-0000-0000-01aa-000000000001', 'Bandeja', 30, 'simulated', null),
  ('7e570000-0000-0000-02aa-000000000002', '7e570000-0000-0000-00aa-000000000001', '7e570000-0000-0000-01aa-000000000001', 'Caixa', 12, 'real', '7e570000-0000-0000-02aa-000000000001'),
  ('7e570000-0000-0000-02aa-000000000005', '7e570000-0000-0000-00aa-000000000001', '7e570000-0000-0000-01aa-000000000005', 'Garrafa', null, 'missing', null);

-- Suppliers 1 and 2 of A, and one of B.
insert into public.suppliers (id, company_id, name) values
  ('7e570000-0000-0000-03aa-000000000001', '7e570000-0000-0000-00aa-000000000001', 'Atacado Exemplo'),
  ('7e570000-0000-0000-03aa-000000000002', '7e570000-0000-0000-00aa-000000000001', 'Hortifruti Exemplo'),
  ('7e570000-0000-0000-03bb-000000000001', '7e570000-0000-0000-00bb-000000000001', 'Atacado Exemplo');
insert into public.supplier_items (id, company_id, supplier_id, item_id, package_id, loose_unit) values
  ('7e570000-0000-0000-04aa-000000000001', '7e570000-0000-0000-00aa-000000000001', '7e570000-0000-0000-03aa-000000000001', '7e570000-0000-0000-01aa-000000000001', '7e570000-0000-0000-02aa-000000000002', null),
  ('7e570000-0000-0000-04aa-000000000002', '7e570000-0000-0000-00aa-000000000001', '7e570000-0000-0000-03aa-000000000001', '7e570000-0000-0000-01aa-000000000002', null, 'g'),
  ('7e570000-0000-0000-04aa-000000000003', '7e570000-0000-0000-00aa-000000000001', '7e570000-0000-0000-03aa-000000000001', '7e570000-0000-0000-01aa-000000000003', null, 'g'),
  ('7e570000-0000-0000-04aa-000000000004', '7e570000-0000-0000-00aa-000000000001', '7e570000-0000-0000-03aa-000000000001', '7e570000-0000-0000-01aa-000000000004', null, 'g'),
  ('7e570000-0000-0000-04aa-000000000005', '7e570000-0000-0000-00aa-000000000001', '7e570000-0000-0000-03aa-000000000001', '7e570000-0000-0000-01aa-000000000005', '7e570000-0000-0000-02aa-000000000005', null),
  ('7e570000-0000-0000-04aa-000000000021', '7e570000-0000-0000-00aa-000000000001', '7e570000-0000-0000-03aa-000000000002', '7e570000-0000-0000-01aa-000000000001', '7e570000-0000-0000-02aa-000000000001', null),
  ('7e570000-0000-0000-04bb-000000000001', '7e570000-0000-0000-00bb-000000000001', '7e570000-0000-0000-03bb-000000000001', '7e570000-0000-0000-01bb-000000000001', null, 'un');

-- One invoice of each company, "para conferir".
insert into public.purchases (id, company_id, supplier_id, invoice_date, total) values
  ('7e570000-0000-0000-05aa-000000000001', '7e570000-0000-0000-00aa-000000000001', '7e570000-0000-0000-03aa-000000000001', '2026-01-05', 100),
  ('7e570000-0000-0000-05bb-000000000001', '7e570000-0000-0000-00bb-000000000001', '7e570000-0000-0000-03bb-000000000001', '2026-01-05', 100);
insert into public.purchase_lines (id, company_id, purchase_id, supplier_id, position, description, value) values
  ('7e570000-0000-0000-06aa-000000000001', '7e570000-0000-0000-00aa-000000000001', '7e570000-0000-0000-05aa-000000000001', '7e570000-0000-0000-03aa-000000000001', 1, 'Descartáveis', 40),
  ('7e570000-0000-0000-06bb-000000000001', '7e570000-0000-0000-00bb-000000000001', '7e570000-0000-0000-05bb-000000000001', '7e570000-0000-0000-03bb-000000000001', 1, 'Descartáveis', 40);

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

-- Short ids: id('05aa', 1).
create function pg_temp.id(kind text, n int) returns uuid language sql as $$
  select ('7e570000-0000-0000-' || kind || '-' || lpad(n::text, 12, '0'))::uuid;
$$;

-- A line as the app sends it. `product` null: not an item.
create function pg_temp.line(n int, product int, quantity numeric, value numeric, extra jsonb default '{}')
returns jsonb language sql as $$
  select jsonb_build_object(
    'id', pg_temp.id('06aa', n),
    'supplier_item_id', case when product is not null then pg_temp.id('04aa', product) end,
    'description', case when product is null then 'Descartáveis' end,
    'quantity', quantity::text, 'value', value::text
  ) || extra;
$$;

-- save_purchase for company A, supplier 1. The deferred checks run at once, as
-- at the end of a real request.
create function pg_temp.save(n int, seen int, total numeric, lines jsonb, extra jsonb default '{}')
returns text language plpgsql as $$
declare result text;
begin
  result := public.save_purchase(
    pg_temp.id('00aa', 1), pg_temp.id('05aa', n), seen,
    jsonb_build_object(
      'supplier_id', pg_temp.id('03aa', 1), 'invoice_date', '2026-01-10',
      'total', total::text, 'state', 'checked'
    ) || extra,
    lines
  );
  set constraints all immediate;
  set constraints all deferred;
  return result;
end;
$$;

-- "base|status" of a line.
create function pg_temp.base(n int) returns text language sql as $$
  select coalesce(trim_scale(base_quantity)::text, '-') || '|' || base_quantity_status
  from public.purchase_lines where id = pg_temp.id('06aa', n);
$$;

-- ---------------------------------------------------------------------------
-- RLS and grants
-- ---------------------------------------------------------------------------

select ok((select relrowsecurity from pg_class where oid = 'public.purchases'::regclass), 'RLS on purchases');
select ok((select relrowsecurity from pg_class where oid = 'public.purchase_lines'::regclass), 'RLS on purchase_lines');
select ok(
  not exists (
    select 1 from information_schema.role_table_grants
    where table_schema = 'public' and table_name in ('purchases', 'purchase_lines')
      and (grantee in ('PUBLIC', 'anon', 'service_role')
        or (grantee = 'authenticated' and privilege_type <> 'SELECT'))
  ),
  'table grants: only select, only to authenticated'
);
select ok(
  not exists (
    select 1 from information_schema.column_privileges
    where table_schema = 'public' and table_name in ('purchases', 'purchase_lines')
      and grantee in ('PUBLIC', 'anon', 'service_role')
  ),
  'no column grant to anon or service_role'
);
select is(
  (select string_agg(column_name, ',' order by column_name)
   from information_schema.column_privileges
   where table_schema = 'public' and table_name = 'purchases'
     and grantee = 'authenticated' and privilege_type = 'UPDATE'),
  'arrival_date,cancelled_at,charges,discount,freight,invoice_date,number,repeat_confirmed,state,total',
  'the company, the supplier, the version and the day in the stock of an invoice cannot be written'
);
select is(
  (select string_agg(column_name, ',' order by column_name)
   from information_schema.column_privileges
   where table_schema = 'public' and table_name = 'purchase_lines'
     and grantee = 'authenticated' and privilege_type = 'UPDATE'),
  'description,discount,in_doubt,position,price_confirmed,quantity,quantity_confirmed,removed_at,value',
  'the product of a line and what is calculated cannot be written'
);
select ok(
  not exists (
    select 1 from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('purchase_lines_base_quantity', 'fill_missing_purchase_lines', 'purchases_checked_adds_up', 'purchases_stamp', 'purchase_lines_stamp_removed_at')
      and has_function_privilege('authenticated', p.oid, 'execute')
  ),
  'nobody calls the trigger functions directly'
);
select ok(
  not exists (
    select 1 from pg_proc p, unnest(array['anon', 'service_role']) as who
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('save_purchase', 'last_purchases', 'product_history')
      and has_function_privilege(who, p.oid, 'execute')
  ),
  'anon and service_role call none of the functions'
);
select ok(
  not exists (
    select 1 from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.prosecdef
  ),
  'no security definer outside of access'
);

set local role authenticated;

-- ---------------------------------------------------------------------------
-- owner and admin of A: read, insert, correct, cancel, bring back, no delete
-- ---------------------------------------------------------------------------

create function pg_temp.writes(who text, n int) returns setof text language plpgsql as $$
declare
  invoice uuid := pg_temp.id('05aa', n);
  written uuid := pg_temp.id('06aa', n);
begin
  return next ok((select count(*) from public.purchases) >= 1, who || ' reads the invoices of A');
  return next is((select count(*) from public.purchases where company_id <> pg_temp.id('00aa', 1)), 0::bigint, who || ' reads no invoice of B');
  return next is((select count(*) from public.purchase_lines where company_id <> pg_temp.id('00aa', 1)), 0::bigint, who || ' reads no line of B');
  return next lives_ok(
    format($q$insert into public.purchases (id, company_id, supplier_id, invoice_date, total) values (%L, pg_temp.id('00aa', 1), pg_temp.id('03aa', 1), '2026-01-06', 10)$q$, invoice),
    who || ' inserts an invoice');
  return next lives_ok(
    format($q$insert into public.purchase_lines (id, company_id, purchase_id, supplier_id, position, supplier_item_id, quantity, value) values (%L, pg_temp.id('00aa', 1), %L, pg_temp.id('03aa', 1), 1, pg_temp.id('04aa', 1), 1, 10)$q$, written, invoice),
    who || ' inserts a line');
  return next is(pg_temp.rows_of(format('update public.purchases set total = 11 where id = %L', invoice)), 1, who || ' corrects an invoice');
  return next is(pg_temp.rows_of(format('update public.purchase_lines set value = 11 where id = %L', written)), 1, who || ' corrects a line');
  return next is(pg_temp.rows_of(format('update public.purchase_lines set removed_at = now() where id = %L', written)), 1, who || ' takes a line out');
  return next is(pg_temp.rows_of(format('update public.purchase_lines set removed_at = null where id = %L', written)), 1, who || ' brings a line back');
  return next is(pg_temp.rows_of(format('update public.purchases set cancelled_at = now() where id = %L', invoice)), 1, who || ' cancels an invoice');
  return next is(pg_temp.rows_of(format('update public.purchases set cancelled_at = null where id = %L', invoice)), 1, who || ' brings an invoice back');
  return next is(pg_temp.rows_of(format('update public.purchases set cancelled_at = now() where id = %L', invoice)), 1, who || ' cancels it again');
  return next is(pg_temp.save(n + 1, null, 36, jsonb_build_array(pg_temp.line(n + 1, null, null, 36))), 'created', who || ' saves with save_purchase');
  return next is(pg_temp.save(n + 1, 1, 37, jsonb_build_array(pg_temp.line(n + 1, null, null, 37))), 'corrected', who || ' corrects with save_purchase');
  return next throws_ok('delete from public.purchases', '42501', null, who || ' cannot delete invoices');
  return next throws_ok('delete from public.purchase_lines', '42501', null, who || ' cannot delete lines');
end;
$$;

select pg_temp.sign_in('7e570000-0000-0000-0011-000000000001');
select pg_temp.writes('owner', 11);
select pg_temp.sign_in('7e570000-0000-0000-0011-000000000002');
select pg_temp.writes('admin', 13);

-- ---------------------------------------------------------------------------
-- manager and chef read; the owner of B and an outsider see nothing
-- ---------------------------------------------------------------------------

create function pg_temp.cannot_write(who text, invoices bigint, lines bigint) returns setof text language plpgsql as $$
begin
  return next is((select count(*) from public.purchases where company_id = pg_temp.id('00aa', 1)), invoices, who || ': invoices of A they read');
  return next is((select count(*) from public.purchase_lines where company_id = pg_temp.id('00aa', 1)), lines, who || ': lines of A they read');
  return next throws_ok(
    $q$insert into public.purchases (company_id, supplier_id, invoice_date, total) values (pg_temp.id('00aa', 1), pg_temp.id('03aa', 1), '2026-01-06', 10)$q$,
    '42501', null, who || ' cannot insert an invoice');
  return next throws_ok(
    $q$insert into public.purchase_lines (company_id, purchase_id, supplier_id, position, description, value) values (pg_temp.id('00aa', 1), pg_temp.id('05aa', 1), pg_temp.id('03aa', 1), 2, 'Outro', 10)$q$,
    '42501', null, who || ' cannot insert a line');
  return next is(pg_temp.rows_of($q$update public.purchases set total = 1 where company_id = pg_temp.id('00aa', 1)$q$), 0, who || ' corrects no invoice');
  return next is(pg_temp.rows_of($q$update public.purchases set cancelled_at = now() where company_id = pg_temp.id('00aa', 1)$q$), 0, who || ' cancels no invoice');
  return next is(pg_temp.rows_of($q$update public.purchases set cancelled_at = null where company_id = pg_temp.id('00aa', 1)$q$), 0, who || ' brings no invoice back');
  return next is(pg_temp.rows_of($q$update public.purchase_lines set value = 1 where company_id = pg_temp.id('00aa', 1)$q$), 0, who || ' corrects no line');
  return next is(pg_temp.rows_of($q$update public.purchase_lines set removed_at = now() where company_id = pg_temp.id('00aa', 1)$q$), 0, who || ' takes no line out');
  return next throws_ok(
    $q$select pg_temp.save(90, null, 36, jsonb_build_array(pg_temp.line(90, null, null, 36)))$q$,
    '42501', null, who || ' cannot save with save_purchase');
  return next is(
    pg_temp.save(12, 2, 99, jsonb_build_array(pg_temp.line(12, null, null, 99))),
    'taken', who || ' cannot correct with save_purchase');
  return next throws_ok('delete from public.purchases', '42501', null, who || ' cannot delete invoices');
  return next throws_ok('delete from public.purchase_lines', '42501', null, who || ' cannot delete lines');
end;
$$;

select pg_temp.sign_in('7e570000-0000-0000-0011-000000000003');
select pg_temp.cannot_write('manager', 5, 5);
select pg_temp.sign_in('7e570000-0000-0000-0011-000000000004');
select pg_temp.cannot_write('chef', 5, 5);
select pg_temp.sign_in('7e570000-0000-0000-0022-000000000001');
select pg_temp.cannot_write('owner of B', 0, 0);
select is((select count(*) from public.last_purchases(pg_temp.id('00aa', 1), array[pg_temp.id('01aa', 1)])), 0::bigint, 'owner of B reads no last purchase of A');
select is((select count(*) from public.product_history(pg_temp.id('00aa', 1), pg_temp.id('03aa', 1))), 0::bigint, 'owner of B reads no history of A');
select pg_temp.sign_in('7e570000-0000-0000-0033-000000000001');
select pg_temp.cannot_write('a person with no company', 0, 0);

reset role;
set local role anon;
select throws_ok($$select 1 from public.purchases$$, '42501', null, 'anon cannot read invoices');
select throws_ok($$select 1 from public.purchase_lines$$, '42501', null, 'anon cannot read lines');
select throws_ok(
  $$select public.save_purchase('7e570000-0000-0000-00aa-000000000001', gen_random_uuid(), null, '{}', '[]')$$,
  '42501', null, 'anon cannot call save_purchase');
reset role;

set local role authenticated;
select pg_temp.sign_in('7e570000-0000-0000-0011-000000000001');

-- ---------------------------------------------------------------------------
-- Links: the same company, the same supplier
-- ---------------------------------------------------------------------------

select throws_ok(
  $$insert into public.purchases (company_id, supplier_id, invoice_date, total) values (pg_temp.id('00aa', 1), pg_temp.id('03bb', 1), '2026-01-06', 10)$$,
  '23503', null, 'an invoice of A cannot point to a supplier of B');
select throws_ok(
  $$insert into public.purchase_lines (company_id, purchase_id, supplier_id, position, description, value) values (pg_temp.id('00aa', 1), pg_temp.id('05bb', 1), pg_temp.id('03aa', 1), 2, 'Outro', 10)$$,
  '23503', null, 'a line of A cannot point to an invoice of B');
select throws_ok(
  $$insert into public.purchase_lines (company_id, purchase_id, supplier_id, position, supplier_item_id, quantity, value) values (pg_temp.id('00aa', 1), pg_temp.id('05aa', 1), pg_temp.id('03aa', 1), 2, pg_temp.id('04bb', 1), 1, 10)$$,
  '23503', null, 'a line of A cannot point to a product of B');
select throws_ok(
  $$insert into public.purchase_lines (company_id, purchase_id, supplier_id, position, supplier_item_id, quantity, value) values (pg_temp.id('00aa', 1), pg_temp.id('05aa', 1), pg_temp.id('03aa', 1), 2, pg_temp.id('04aa', 21), 1, 10)$$,
  '23503', null, 'a line cannot point to a product of another supplier');
select throws_ok(
  $$insert into public.purchase_lines (company_id, purchase_id, supplier_id, position, supplier_item_id, quantity, value) values (pg_temp.id('00aa', 1), pg_temp.id('05aa', 1), pg_temp.id('03aa', 2), 2, pg_temp.id('04aa', 21), 1, 10)$$,
  '23503', null, 'nor have a supplier that is not the one of the invoice');

-- ---------------------------------------------------------------------------
-- What a row may have
-- ---------------------------------------------------------------------------

create function pg_temp.refused(columns text, vals text, why text) returns text language sql as $$
  select throws_ok(
    format(
      $q$insert into public.purchase_lines (company_id, purchase_id, supplier_id, position, %s) values (pg_temp.id('00aa', 1), pg_temp.id('05aa', 1), pg_temp.id('03aa', 1), 2, %s)$q$,
      columns, vals),
    '23514', null, why);
$$;
select pg_temp.refused('value', '10', 'neither a product nor a description: refused');
select pg_temp.refused('supplier_item_id, description, quantity, value', $$pg_temp.id('04aa', 1), 'Ovo', 1, 10$$, 'a product and a description: refused');
select pg_temp.refused('supplier_item_id, value', $$pg_temp.id('04aa', 1), 10$$, 'a product with no quantity: refused');
select pg_temp.refused('description, quantity, value', $$'Descartáveis', 1, 10$$, 'a quantity of something that is not an item: refused');
select pg_temp.refused('supplier_item_id, quantity, value', $$pg_temp.id('04aa', 1), 0, 10$$, 'a quantity of zero: refused');
select pg_temp.refused('supplier_item_id, quantity, value', $$pg_temp.id('04aa', 1), 1, -1$$, 'a value below zero: refused');
select pg_temp.refused('supplier_item_id, quantity, value, discount', $$pg_temp.id('04aa', 1), 1, 10, 10.01$$, 'a discount above the value: refused');
select pg_temp.refused('description, value', $$'  ', 10$$, 'an empty description: refused');
select throws_ok(
  $$insert into public.purchases (company_id, supplier_id, invoice_date, total) values (pg_temp.id('00aa', 1), pg_temp.id('03aa', 1), '2026-01-06', 0)$$,
  '23514', null, 'a total of zero: refused');
select throws_ok(
  format($$insert into public.purchases (company_id, supplier_id, invoice_date, total, number) values (pg_temp.id('00aa', 1), pg_temp.id('03aa', 1), '2026-01-06', 10, %L)$$, bad),
  '23514', null, 'invoice number refused: ' || bad)
from unnest(array['', '0123', '12-A', '1234567890', '00000000000000']) as bad;

-- Money: up to 9,999,999.99, and NaN is not a number that can be saved. The
-- message says that it was the limit of that column.
select throws_ok(
  format(
    $$insert into public.purchases (company_id, supplier_id, invoice_date, total, %s) values (pg_temp.id('00aa', 1), pg_temp.id('03aa', 1), '2026-01-06', 10, %L)$$,
    col, bad),
  '23514', format('new row for relation "purchases" violates check constraint "purchases_%s_check"', col),
  format('%s of an invoice: %s refused', col, bad))
from unnest(array['freight', 'charges', 'discount']) as col, unnest(array['NaN', '10000000']) as bad;
select throws_ok(
  format($$insert into public.purchases (company_id, supplier_id, invoice_date, total) values (pg_temp.id('00aa', 1), pg_temp.id('03aa', 1), '2026-01-06', %L)$$, bad),
  '23514', 'new row for relation "purchases" violates check constraint "purchases_total_check"',
  format('total of an invoice: %s refused', bad))
from unnest(array['NaN', '10000000']) as bad;
select throws_ok(
  format($$insert into public.purchase_lines (company_id, purchase_id, supplier_id, position, description, value, discount) values (pg_temp.id('00aa', 1), pg_temp.id('05aa', 1), pg_temp.id('03aa', 1), 2, 'Outro', %L, %L)$$, value, discount),
  '23514', format('new row for relation "purchase_lines" violates check constraint "purchase_lines_%s_check"', col),
  format('%s of a line: %s refused', col, bad))
from (values
  ('value', 'NaN', 'NaN', '0'), ('value', '10000000', '10000000', '0'),
  ('discount', 'NaN', '10', 'NaN'), ('discount', '10000000', '10', '10000000')
) as t (col, bad, value, discount);
select throws_ok(
  $$update public.purchases set total = 'NaN' where id = pg_temp.id('05aa', 1)$$,
  '23514', null, 'nor in a correction of an invoice');
select throws_ok(
  $$update public.purchase_lines set value = 'NaN' where id = pg_temp.id('06aa', 1)$$,
  '23514', null, 'nor of a line');
select throws_ok(
  $$select pg_temp.save(19, null, 'NaN', jsonb_build_array(pg_temp.line(19, null, null, 'NaN')))$$,
  '23514', null, 'nor through save_purchase, where NaN = NaN would add up');
select lives_ok(
  $$insert into public.purchases (company_id, supplier_id, invoice_date, total) values (pg_temp.id('00aa', 1), pg_temp.id('03aa', 1), '2026-01-06', 9999999.99)$$,
  'the limit itself is accepted');

-- ---------------------------------------------------------------------------
-- Calculated by the database, never accepted
-- ---------------------------------------------------------------------------

select throws_ok(
  format($$insert into public.purchase_lines (company_id, purchase_id, supplier_id, position, supplier_item_id, quantity, value, %s) values (pg_temp.id('00aa', 1), pg_temp.id('05aa', 1), pg_temp.id('03aa', 1), 2, pg_temp.id('04aa', 1), 1, 10, %s)$$, col, val),
  code, null, col || ' cannot be inserted')
from (values
  -- A generated column has its own error, before the grants.
  ('net_total', '1', '428C9'), ('base_quantity', '1', '42501'), ('base_quantity_status', $$'real'$$, '42501')
) as t (col, val, code);
select throws_ok(
  format('update public.purchase_lines set %s = %s', col, val),
  code, null, col || ' cannot be updated')
from (values
  ('net_total', '1', '428C9'), ('base_quantity', '1', '42501'), ('base_quantity_status', $$'real'$$, '42501'), ('supplier_item_id', 'null', '42501')
) as t (col, val, code);

select is(
  pg_temp.save(20, null, 1000, jsonb_build_array(
    pg_temp.line(20, 1, 2, 576, '{"discount": "14.40", "base_quantity": 5, "net_total": 1}'),
    pg_temp.line(21, 2, 1500.5, 54),
    pg_temp.line(22, 3, 6000, 240),
    pg_temp.line(23, 4, 6000, 30),
    pg_temp.line(24, 5, 3, 60),
    pg_temp.line(25, null, null, 40)
  ), '{"state": "to_check"}'),
  'created', 'an invoice with one line of each kind');
select is((select net_total from public.purchase_lines where id = pg_temp.id('06aa', 20)), 561.60, '7a. net total: value minus discount, whatever was sent');
select is(pg_temp.base(20), '720|simulated', '6b. nested package, with the weakest status');
select is(pg_temp.base(21), '1500.5|real', 'loose, by weight');
select is(pg_temp.base(22), '40|informed', '6c. bought by weight, used by the unit');
select is(pg_temp.base(23), '-|missing', 'the weight of one is not known');
select is(pg_temp.base(24), '-|missing', '5f. nobody knows how much fits in the package');
select is(pg_temp.base(25), null, 'not an item: no quantity at all');

-- ---------------------------------------------------------------------------
-- A package corrected later, and an answer that was missing
-- ---------------------------------------------------------------------------

update public.item_packages set quantity = 10 where id = pg_temp.id('02aa', 2);
select is(pg_temp.base(20), '720|simulated', '5b. the box is corrected: the old line stays');
select is(pg_temp.save(26, null, 576, jsonb_build_array(pg_temp.line(26, 1, 2, 576))), 'created', 'a new invoice after the change');
select is(pg_temp.base(26), '600|simulated', '5c. it uses the new box');
update public.purchase_lines set quantity = quantity where id = pg_temp.id('06aa', 20);
select is(pg_temp.base(20), '600|simulated', 'writing the quantity again calculates the line again');
update public.item_packages set quantity = 12 where id = pg_temp.id('02aa', 2);

update public.item_packages set quantity = 500, quantity_status = 'real' where id = pg_temp.id('02aa', 5);
select is(pg_temp.base(24), '1500|real', 'the size is answered: the line that was missing gets it');
select is(pg_temp.base(20), '600|simulated', 'and no other line changes');
update public.item_packages set quantity = 750 where id = pg_temp.id('02aa', 5);
select is(pg_temp.base(24), '1500|real', 'corrected again, it keeps the first answer (ADR 0012)');
update public.items set unit_size = 120, unit_size_unit = 'ml', unit_size_status = 'real' where id = pg_temp.id('01aa', 4);
select is(pg_temp.base(23), '-|missing', 'a volume says nothing about a weight');
update public.items set unit_size_unit = 'g' where id = pg_temp.id('01aa', 4);
select is(pg_temp.base(23), '50|real', 'the weight of one is answered: the line gets it');
select is((select version from public.purchases where id = pg_temp.id('05aa', 20)), 1, 'filling a line is not a correction of the invoice');

-- ---------------------------------------------------------------------------
-- The base unit of an item that was bought
-- ---------------------------------------------------------------------------

update public.supplier_items set archived_at = now() where id = pg_temp.id('04aa', 2);
select throws_ok(
  $$update public.items set base_unit = 'ml' where id = pg_temp.id('01aa', 2)$$,
  '23514', null, 'an item that was bought keeps its base unit, also after it left the catalog');
update public.supplier_items set archived_at = null where id = pg_temp.id('04aa', 2);

-- ---------------------------------------------------------------------------
-- A checked invoice adds up
-- ---------------------------------------------------------------------------

select is(
  pg_temp.save(30, null, 611.60, jsonb_build_array(
    pg_temp.line(30, 1, 2, 576), pg_temp.line(31, null, null, 36)
  ), '{"freight": "20.00", "charges": "12.00", "discount": "32.40"}'),
  'created', '7c. lines + freight + charges - discount = total: checked');
select throws_ok(
  $$select pg_temp.save(32, null, 576.01, jsonb_build_array(pg_temp.line(32, 1, 2, 576)))$$,
  '23514', 'a checked invoice must add up to its total', '7e. one cent off is not checked');
select is((select count(*) from public.purchases where id = pg_temp.id('05aa', 32)), 0::bigint, 'and nothing was saved');
select throws_ok(
  $$select pg_temp.save(32, null, 576, jsonb_build_array(pg_temp.line(32, 1, 2, 576, '{"in_doubt": true}')))$$,
  '23514', 'a checked invoice has no line in doubt', 'a line in doubt is not checked');

-- Straight to the tables, with the check that would run at the end.
create function pg_temp.now(statement text) returns void language plpgsql as $$
begin
  execute statement;
  set constraints all immediate;
  set constraints all deferred;
end;
$$;
select throws_ok(
  format('select pg_temp.now(%L)', statement), '23514', null, 'checked, and then: ' || what)
from (values
  ('a line costs more', $$update public.purchase_lines set value = 577 where id = pg_temp.id('06aa', 30)$$),
  ('a line gets a discount', $$update public.purchase_lines set discount = 1 where id = pg_temp.id('06aa', 30)$$),
  ('a line is taken out', $$update public.purchase_lines set removed_at = now() where id = pg_temp.id('06aa', 31)$$),
  ('a line is in doubt', $$update public.purchase_lines set in_doubt = true where id = pg_temp.id('06aa', 30)$$),
  ('a line is added', $$insert into public.purchase_lines (company_id, purchase_id, supplier_id, position, description, value) values (pg_temp.id('00aa', 1), pg_temp.id('05aa', 30), pg_temp.id('03aa', 1), 3, 'Outro', 1)$$),
  ('the total changes', $$update public.purchases set total = 1 where id = pg_temp.id('05aa', 30)$$),
  ('the freight changes', $$update public.purchases set freight = 1 where id = pg_temp.id('05aa', 30)$$),
  ('another one says that it is checked', $$update public.purchases set state = 'checked' where id = pg_temp.id('05aa', 20)$$)
) as t (what, statement);
select lives_ok(
  $$select pg_temp.now($q$update public.purchases set state = 'to_check', total = 1 where id = pg_temp.id('05aa', 30)$q$)$$,
  'for checking, it may be off');

-- ---------------------------------------------------------------------------
-- Saving once, all or nothing
-- ---------------------------------------------------------------------------

create temp table sent as
select jsonb_build_array(pg_temp.line(40, 1, 2, 576), pg_temp.line(41, null, null, 36)) as lines;
select is(pg_temp.save(40, null, 612, lines, '{"number": "4040"}'), 'created', 'a new invoice') from sent;
select is(pg_temp.save(40, null, 612, lines, '{"number": "4040"}'), 'same', 'sent again: the same one') from sent;
select is((select count(*) from public.purchase_lines where purchase_id = pg_temp.id('05aa', 40)), 2::bigint, 'with no line twice');
select is(
  pg_temp.save(40, null, 613, jsonb_build_array(pg_temp.line(40, 1, 2, 577), pg_temp.line(41, null, null, 36)), '{"number": "4040"}'),
  'different', 'the same draft with other answers is not written over');
select is((select total from public.purchases where id = pg_temp.id('05aa', 40)), 612.00, 'what was saved stays');
select throws_ok(
  $$select pg_temp.save(42, null, 612, jsonb_build_array(pg_temp.line(42, 1, 2, 576), pg_temp.line(43, 21, 1, 36)))$$,
  '23503', null, 'one line that is not of this supplier');
select is((select count(*) from public.purchases where id = pg_temp.id('05aa', 42)), 0::bigint, 'saves nothing');
select throws_ok(
  $$select pg_temp.save(42, null, 612, (select jsonb_agg(pg_temp.line(1000 + n, null, null, 1)) from generate_series(1, 201) as n))$$,
  '23514', null, 'too many lines');
select throws_ok(
  $$select pg_temp.save(44, null, 36, jsonb_build_array(pg_temp.line(44, null, null, 36)), '{"number": "4040"}')$$,
  '23505', null, 'the same number of the same supplier: refused');
select lives_ok(
  $$insert into public.purchases (company_id, supplier_id, invoice_date, total, number) values (pg_temp.id('00aa', 1), pg_temp.id('03aa', 2), '2026-01-10', 36, '4040')$$,
  'the same number of another supplier');

-- ---------------------------------------------------------------------------
-- Correcting
-- ---------------------------------------------------------------------------

update public.item_packages set quantity = 10 where id = pg_temp.id('02aa', 2);
select is(
  pg_temp.save(40, 1, 640, jsonb_build_array(pg_temp.line(45, 2, 1000, 60), pg_temp.line(40, 1, 2, 580)), '{"number": "4040"}'),
  'corrected', 'one line out, one in, one corrected');
select is(
  (select string_agg(position || ':' || value, ' ' order by position) from public.purchase_lines where purchase_id = pg_temp.id('05aa', 40) and removed_at is null),
  '1:60.00 2:580.00', 'the lines are the ones that were sent, in that order');
select ok((select removed_at is not null from public.purchase_lines where id = pg_temp.id('06aa', 41)), 'the other one was taken out, not deleted');
select is(pg_temp.base(40), '720|simulated', 'a corrected value does not calculate the quantity again');
select is((select version from public.purchases where id = pg_temp.id('05aa', 40)), 2, 'the version went up');
select is(
  pg_temp.save(40, 1, 640, jsonb_build_array(pg_temp.line(45, 2, 1000, 60), pg_temp.line(40, 1, 2, 580)), '{"number": "4040"}'),
  'same', 'the correction sent again, after its answer was lost');
select is(
  pg_temp.save(40, 1, 612, lines, '{"number": "4040"}'),
  'conflict', 'a correction of an old version is not written') from sent;
select is(pg_temp.save(40, 2, 612, lines, '{"number": "4040"}'), 'corrected', 'the undo: the answers of before') from sent;
select is(
  (select string_agg(position || ':' || value, ' ' order by position) from public.purchase_lines where purchase_id = pg_temp.id('05aa', 40) and removed_at is null),
  '1:576.00 2:36.00', 'the line that was out is back');
select is(
  pg_temp.save(40, 3, 612, jsonb_build_array(pg_temp.line(40, 1, 3, 576), pg_temp.line(41, null, null, 36)), '{"number": "4040"}'),
  'corrected', 'a corrected quantity');
select is(pg_temp.base(40), '900|simulated', 'is calculated with the package of now');
select throws_ok(
  $$select pg_temp.save(40, 4, 612, jsonb_build_array(pg_temp.line(40, 2, 2, 576), pg_temp.line(41, null, null, 36)))$$,
  '23514', null, 'the product of a line does not change');
select throws_ok(
  $$select pg_temp.save(40, 4, 612, jsonb_build_array(pg_temp.line(41, null, null, 612)), jsonb_build_object('supplier_id', pg_temp.id('03aa', 2)))$$,
  '23514', 'the supplier and the product of a line cannot change', 'nor the supplier of an invoice');

-- No lines at all: cancelling is what takes everything out.
select throws_ok(
  format($$select pg_temp.save(46, null, 20, %s, '{"freight": "20"}')$$, none),
  '23514', 'an invoice has at least one line', 'a new invoice, lines ' || none || ': refused')
from unnest(array['null', $$'null'$$, $$'[]'$$]) as none;
select is((select count(*) from public.purchases where id = pg_temp.id('05aa', 46)), 0::bigint, 'and nothing was saved');
select throws_ok(
  format($$select pg_temp.save(40, 4, 612, %s, '{"number": "4040", "state": "to_check"}')$$, none),
  '23514', 'an invoice has at least one line', 'a correction, lines ' || none || ': refused')
from unnest(array['null', $$'null'$$, $$'[]'$$]) as none;
select is(
  (select string_agg(position || ':' || value, ' ' order by position) from public.purchase_lines where purchase_id = pg_temp.id('05aa', 40) and removed_at is null),
  '1:576.00 2:36.00', 'and its lines are still there');
update public.item_packages set quantity = 12 where id = pg_temp.id('02aa', 2);

-- ---------------------------------------------------------------------------
-- Cancelling
-- ---------------------------------------------------------------------------

update public.purchases set cancelled_at = '2000-01-01' where id = pg_temp.id('05aa', 40);
select ok((select cancelled_at > now() - interval '1 minute' from public.purchases where id = pg_temp.id('05aa', 40)), 'cancelled with the real time, not the one sent');
select is(pg_temp.save(40, 5, 612, lines, '{"number": "4040"}'), 'conflict', 'a cancelled invoice is not corrected') from sent;
select is(pg_temp.save(44, null, 36, jsonb_build_array(pg_temp.line(44, null, null, 36)), '{"number": "4040"}'), 'created', 'cancelling frees the number');
select throws_ok(
  $$update public.purchases set cancelled_at = null where id = pg_temp.id('05aa', 40)$$,
  '23505', null, 'it does not come back while the number is taken');

-- ---------------------------------------------------------------------------
-- The last purchases of an item
-- ---------------------------------------------------------------------------

-- Farinha: one purchase a day, each with something about it.
create function pg_temp.flour(n int, day date, value numeric, extra jsonb default '{}', quantity numeric default 1000) returns text language sql as $$
  select pg_temp.save(n, null, 999, jsonb_build_array(pg_temp.line(n, 2, quantity, value, extra)),
    jsonb_build_object('invoice_date', day, 'state', 'to_check'));
$$;
create function pg_temp.last_flour(until date default 'infinity', except_purchase uuid default null) returns text language sql as $$
  select string_agg(invoice_date || ' ' || net_total, ', ' order by net_total)
  from public.last_purchases(pg_temp.id('00aa', 1), array[pg_temp.id('01aa', 2)], until, except_purchase);
$$;
select pg_temp.flour(50, '2026-02-01', 6);
select pg_temp.flour(51, '2026-02-02', 7);
select pg_temp.flour(52, '2026-02-02', 9, '{"discount": "1.00"}');
select is(pg_temp.last_flour(), '2026-02-02 7.00, 2026-02-02 8.00', 'every purchase of the last day, net');
select pg_temp.flour(53, '2026-02-03', 0);
select is(pg_temp.last_flour(), '2026-02-02 7.00, 2026-02-02 8.00', 'free goods are no price');
select pg_temp.flour(54, '2026-02-04', 60, '{"in_doubt": true}');
select is(pg_temp.last_flour(), '2026-02-02 7.00, 2026-02-02 8.00', 'a line in doubt does not count: the price before it stays');
update public.purchase_lines set in_doubt = false where id = pg_temp.id('06aa', 54);
select is(pg_temp.last_flour(), '2026-02-04 60.00', 'answered, it counts');
select is(pg_temp.last_flour('2026-02-01'), '2026-02-01 6.00', 'up to a date');
select is(pg_temp.last_flour('infinity', pg_temp.id('05aa', 54)), '2026-02-02 7.00, 2026-02-02 8.00', 'without one invoice');
update public.purchases set cancelled_at = now() where id = pg_temp.id('05aa', 54);
select is(pg_temp.last_flour(), '2026-02-02 7.00, 2026-02-02 8.00', 'a cancelled invoice leaves the last price');
update public.purchase_lines set removed_at = now() where id = pg_temp.id('06aa', 51);
select is(pg_temp.last_flour(), '2026-02-02 8.00', 'and so does a line that was taken out');
-- The date on the paper, not the day it was typed.
select pg_temp.flour(55, '2026-01-20', 5);
select is(pg_temp.last_flour(), '2026-02-02 8.00', 'an old invoice typed today is not the last price');

-- ---------------------------------------------------------------------------
-- The history of the products of a supplier
-- ---------------------------------------------------------------------------

-- Hambúrguer: 10 invoices, 1 to 10 kg, the last one free.
select pg_temp.save(60 + n, null, 999,
  jsonb_build_array(pg_temp.line(60 + n, 3, n * 1000, case when n < 10 then n * 40 else 0 end)),
  jsonb_build_object('invoice_date', '2026-03-01'::date + n, 'state', 'to_check'))
from generate_series(1, 10) as n;
create function pg_temp.history(until date default 'infinity') returns text language sql as $$
  select last_date || ' ' || quantities::text || ' ' || paid_date || ' ' || paid_total || ' ' || paid_quantity
  from public.product_history(pg_temp.id('00aa', 1), pg_temp.id('03aa', 1), until)
  where supplier_item_id = pg_temp.id('04aa', 3);
$$;
select is(pg_temp.history(), '2026-03-11 {10000,9000,8000,7000,6000,5000,4000,3000} 2026-03-10 360.00 9000',
  'the last 8 quantities, newest first, and the last day it was paid for');
select is(pg_temp.history('2026-03-03'), '2026-03-03 {2000,1000,6000} 2026-03-03 80.00 2000', 'up to a date');
-- Two lines of one invoice are one quantity.
select pg_temp.save(80, null, 999,
  jsonb_build_array(pg_temp.line(80, 3, 2000, 80), pg_temp.line(81, 3, 500, 0), pg_temp.line(82, 3, 9000, 1, '{"in_doubt": true}')),
  '{"invoice_date": "2026-03-20", "state": "to_check"}');
select is(pg_temp.history(), '2026-03-20 {2500,10000,9000,8000,7000,6000,5000,4000} 2026-03-20 80.00 2000',
  'paid and free together in the quantity, and only the paid one in the price');
select pg_temp.sign_in('7e570000-0000-0000-0011-000000000003');
select is(pg_temp.history(), '2026-03-20 {2500,10000,9000,8000,7000,6000,5000,4000} 2026-03-20 80.00 2000', 'a manager reads it too');

select * from finish();
rollback;
