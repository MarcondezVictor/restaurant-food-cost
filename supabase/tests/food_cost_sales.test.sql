-- #113, part B: the sales of a period and the food cost as a percentage of
-- them. The cases of section 14 of docs/unit-cases.md by number, and who can
-- and who cannot. The sold itself is in food_cost.test.sql.
begin;

select no_plan();

insert into auth.users (id, email, email_confirmed_at, aud, role) values
  ('7e570000-0000-0000-0011-000000000001', 'pgtap-owner@restaurante-x.test', now(), 'authenticated', 'authenticated'),
  ('7e570000-0000-0000-0011-000000000002', 'pgtap-admin@restaurante-x.test', now(), 'authenticated', 'authenticated'),
  ('7e570000-0000-0000-0011-000000000003', 'pgtap-manager@restaurante-x.test', now(), 'authenticated', 'authenticated'),
  ('7e570000-0000-0000-0011-000000000004', 'pgtap-chef@restaurante-x.test', now(), 'authenticated', 'authenticated'),
  ('7e570000-0000-0000-0022-000000000001', 'pgtap-owner@restaurante-y.test', now(), 'authenticated', 'authenticated'),
  ('7e570000-0000-0000-0033-000000000001', 'pgtap-outsider@restaurante-x.test', now(), 'authenticated', 'authenticated');

-- ---------------------------------------------------------------------------
-- Writing in short. Each case has its own company, so it has its own counts.
-- Quantities in kg, or in units for an item in `un`.
-- ---------------------------------------------------------------------------

create function pg_temp.id(kind text, n bigint) returns uuid language sql as $$
  select ('7e570000-0000-0000-' || kind || '-' || lpad(n::text, 12, '0'))::uuid;
$$;
create temp sequence ids;
create temp sequence cases;
grant usage, select on sequence ids, cases to authenticated;
create function pg_temp.company() returns uuid language sql as $$ select pg_temp.id('00aa', currval('cases')); $$;
create function pg_temp.supplier() returns uuid language sql as $$ select pg_temp.id('03aa', currval('cases')); $$;
create function pg_temp.count_id(n int) returns uuid language sql as $$ select pg_temp.id('08aa', currval('cases') * 100 + n); $$;
create function pg_temp.new_case() returns void language sql as $$
  insert into public.companies (id, name) values (pg_temp.id('00aa', nextval('cases')), 'Restaurante X');
  insert into public.memberships (company_id, user_id, role)
  select pg_temp.company(), pg_temp.id('0011', n), (array['owner', 'admin', 'manager', 'chef'])[n]::public.member_role
  from generate_series(1, 4) n;
  insert into public.suppliers (id, company_id, name) values (pg_temp.supplier(), pg_temp.company(), 'Atacado Exemplo');
$$;
create function pg_temp.item(name text) returns uuid language sql as $$
  select i.id from public.items i where i.company_id = pg_temp.company() and i.name = item.name;
$$;
create function pg_temp.k(name text) returns numeric language sql as $$
  select case when i.base_unit = 'un' then 1 else 1000 end from public.items i where i.id = pg_temp.item(k.name);
$$;
create function pg_temp.bought(name text, own public.item_group default 'food', unit text default 'g')
returns void language plpgsql as $$
declare n bigint := nextval('ids');
begin
  insert into public.items (id, company_id, name, kind, item_group, base_unit, unit_size_status, loss_percent, loss_status)
  values (pg_temp.id('01aa', n), pg_temp.company(), bought.name, 'purchased', own, unit::public.base_unit,
    case when unit = 'un' then 'missing' end::public.data_status, 0, 'informed');
  insert into public.supplier_items (id, company_id, supplier_id, item_id, loose_unit)
  values (pg_temp.id('04aa', n), pg_temp.company(), pg_temp.supplier(), pg_temp.id('01aa', n), unit::public.base_unit);
end;
$$;
create function pg_temp.buy(name text, day date, quantity numeric, cost numeric) returns void language plpgsql as $$
declare n bigint := nextval('ids');
begin
  insert into public.purchases (id, company_id, supplier_id, invoice_date, total, state)
  values (pg_temp.id('05aa', n), pg_temp.company(), pg_temp.supplier(), day, cost, 'checked');
  insert into public.purchase_lines (company_id, purchase_id, supplier_id, position, supplier_item_id, quantity, value)
  select pg_temp.company(), pg_temp.id('05aa', n), pg_temp.supplier(), 1, s.id, quantity * pg_temp.k(buy.name), cost
  from public.supplier_items s where s.item_id = pg_temp.item(buy.name) and s.package_id is null;
end;
$$;
-- Opened, counted and closed. `had`: {"name": kg}.
create function pg_temp.count(n int, day date, had jsonb) returns void language plpgsql as $$
declare line uuid; h record;
begin
  insert into public.stock_counts (id, company_id, count_date) values (pg_temp.count_id(n), pg_temp.company(), day);
  for h in select * from jsonb_each_text(had) loop
    insert into public.stock_count_lines (company_id, count_id, item_id)
    values (pg_temp.company(), pg_temp.count_id(n), pg_temp.item(h.key))
    returning id into line;
    insert into public.stock_count_amounts (company_id, line_id, item_id, package_id, quantity)
    values (pg_temp.company(), line, pg_temp.item(h.key), null, h.value::numeric * pg_temp.k(h.key));
  end loop;
  update public.stock_counts set finished_at = now() where id = pg_temp.count_id(n);
end;
$$;
create function pg_temp.confirm(n int) returns void language sql as $$
  insert into public.stock_outflow_confirmations (company_id, count_id) values (pg_temp.company(), pg_temp.count_id(n));
$$;
create function pg_temp.sell(n int, total numeric, food numeric default null) returns uuid language sql as $$
  insert into public.food_cost_sales (company_id, count_id, total, food)
  values (pg_temp.company(), pg_temp.count_id(n), total, food)
  returning id;
$$;
-- As the screen sends them: with the two days it asked about.
create function pg_temp.sell_for(n int, total numeric, opening date, closing date) returns uuid language sql as $$
  insert into public.food_cost_sales (company_id, count_id, total, opening_date, closing_date)
  values (pg_temp.company(), pg_temp.count_id(n), total, opening, closing)
  returning id;
$$;
-- "percent status" of a group ('none' and 'total' too), in the period that ends
-- in count n, with one decimal as the screen shows it.
create function pg_temp.percent(n int, own text) returns text language sql as $$
  select coalesce(round(r.percent, 1)::text, '-') || ' ' || r.percent_status
  from public.food_cost_result(pg_temp.company(), pg_temp.count_id(n)) r
  where case when r.is_total then 'total' else coalesce(r.item_group::text, 'none') end = own;
$$;
create function pg_temp.sales(n int, own text) returns text language sql as $$
  select coalesce(r.sales_value::text, '-')
  from public.food_cost_result(pg_temp.company(), pg_temp.count_id(n)) r
  where case when r.is_total then 'total' else coalesce(r.item_group::text, 'none') end = own;
$$;
create function pg_temp.sign_in(user_id uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', user_id, 'role', 'authenticated')::text, true);
$$;

-- Food sold R$ 24,000.00 and beverage R$ 4,000.00, both `real`: every
-- invoice was checked, and somebody said that everything was entered.
create function pg_temp.house(answered boolean default true) returns void language plpgsql as $$
begin
  perform pg_temp.new_case();
  perform pg_temp.bought('Arroz');
  perform pg_temp.bought('Cerveja', 'beverage', 'un');
  perform pg_temp.buy('Arroz', '2026-10-20', 400, 4000);
  perform pg_temp.buy('Cerveja', '2026-10-20', 200, 2000);
  perform pg_temp.count(1, '2026-11-01', '{"Arroz": 400, "Cerveja": 200}');
  perform pg_temp.buy('Arroz', '2026-11-05', 2400, 24000);
  perform pg_temp.buy('Cerveja', '2026-11-05', 400, 4000);
  perform pg_temp.count(2, '2026-11-08', '{"Arroz": 400, "Cerveja": 200}');
  if answered then
    perform pg_temp.confirm(2);
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 14c. No sales
-- ---------------------------------------------------------------------------

select pg_temp.house();
select is(
  (select r.sold_value || ' ' || r.sold_status from public.food_cost_result(pg_temp.company(), pg_temp.count_id(2)) r where r.is_total),
  '28000.00 real', 'the sold of the period, as food_cost_period gives it');
select is(
  (select count(*) from public.food_cost_result(pg_temp.company(), pg_temp.count_id(2))),
  (select count(*) from public.food_cost_period(pg_temp.company(), pg_temp.count_id(2))), 'one row for each row of the period');
select is(pg_temp.percent(2, 'total'), '- missing', '14c. no sales: missing, never 0%');
select is(pg_temp.percent(2, 'food'), '- missing', '14c. and no percentage for food');
select is(
  (select count(*) from public.food_cost_result(pg_temp.company(), pg_temp.count_id(2)) r where r.sales_id is not null),
  0::bigint, '14c. and no sales anywhere');

-- ---------------------------------------------------------------------------
-- 14a and 14d. Only the total
-- ---------------------------------------------------------------------------

select pg_temp.sell(2, 100000);
select is(pg_temp.percent(2, 'total'), '28.0 informed', '14a. 28,000.00 real ÷ 100,000.00: informed, because it was typed');
select is(
  (select r.percent from public.food_cost_result(pg_temp.company(), pg_temp.count_id(2)) r where r.is_total),
  28::numeric, 'stored in full');
select is(pg_temp.sales(2, 'total'), '100000.00', '14d. the sales of the total');
select is(pg_temp.sales(2, 'food') || ' ' || pg_temp.sales(2, 'beverage'), '- -', '14d. food and beverage have no sales of their own');
select is(pg_temp.percent(2, 'food') || ', ' || pg_temp.percent(2, 'beverage'), '- missing, - missing', '14d. nor a percentage');
select is(
  (select r.sold_value::text from public.food_cost_result(pg_temp.company(), pg_temp.count_id(2)) r where r.item_group = 'food'),
  '24000.00', '14d. but their money is there');

-- ---------------------------------------------------------------------------
-- 14e and 14f. Split, corrected, undone
-- ---------------------------------------------------------------------------

select pg_temp.sell(2, 100000, 80000);
select is(pg_temp.sales(2, 'food') || ' ' || pg_temp.sales(2, 'beverage'), '80000.00 20000.00', '14e. beverage is the rest');
select is(pg_temp.percent(2, 'food'), '30.0 informed', '14e. food: 24,000.00 ÷ 80,000.00');
select is(pg_temp.percent(2, 'beverage'), '20.0 informed', '14e. beverage: 4,000.00 ÷ 20,000.00');
select is(pg_temp.percent(2, 'total'), '28.0 informed', '14e. total');

create temp table corrected as select pg_temp.sell(2, 112000) as id;
select is(pg_temp.percent(2, 'total'), '25.0 informed', '14f. corrected to 112,000.00: the newest counts');
select is(pg_temp.percent(2, 'food'), '- missing', '14f. with only the total again');
update public.food_cost_sales set undone_at = now() where id = (select id from corrected);
select is(pg_temp.percent(2, 'total') || ', ' || pg_temp.percent(2, 'food'), '28.0 informed, 30.0 informed', '14f. undone: the one before counts again');
update public.food_cost_sales set undone_at = null where id = (select id from corrected);
select isnt(
  (select undone_at from public.food_cost_sales where id = (select id from corrected)), null, 'undone stays undone');
update public.food_cost_sales set undone_at = '2020-01-01' where id = (select id from corrected);
select ok(
  (select undone_at > '2026-01-01' from public.food_cost_sales where id = (select id from corrected)), 'with the time it was undone');

-- ---------------------------------------------------------------------------
-- 14b. The sold is an estimate
-- ---------------------------------------------------------------------------

select pg_temp.house(answered => false);
select pg_temp.sell(2, 100000, 80000);
select is(pg_temp.percent(2, 'total'), '28.0 simulated', '14b. nobody said that everything was entered: simulated');
select is(pg_temp.percent(2, 'food'), '30.0 simulated', '14b. in each group too');

-- ---------------------------------------------------------------------------
-- 14k and 14l. Below the cost, and no sales in a group
-- ---------------------------------------------------------------------------

select pg_temp.house();
select pg_temp.sell(2, 25000);
select is(pg_temp.percent(2, 'total'), '112.0 informed', '14k. sales below the cost: 112.0%');

select pg_temp.house();
select pg_temp.sell(2, 100000, 100000);
select is(pg_temp.percent(2, 'total'), '28.0 informed', '14l. food = total: the total is right');
select is(pg_temp.sales(2, 'beverage'), '0.00', '14l. beverage sold nothing');
select is(pg_temp.percent(2, 'beverage'), '- missing', '14l. and has no percentage, never Infinity');
select is(pg_temp.percent(2, 'food'), '24.0 informed', '14l. food has');

-- ---------------------------------------------------------------------------
-- 14g. The period changes
-- ---------------------------------------------------------------------------

select pg_temp.new_case();
select pg_temp.bought('Arroz');
select pg_temp.buy('Arroz', '2026-10-25', 10, 50);
select pg_temp.count(1, '2026-11-01', '{"Arroz": 10}');
select pg_temp.count(3, '2026-11-15', '{"Arroz": 4}');
select pg_temp.count(2, '2026-11-08', '{"Arroz": 8}');
select pg_temp.confirm(3);
select pg_temp.sell(3, 100);
select is(pg_temp.percent(3, 'total'), '20.0 informed', '14g. R$ 20.00 of November 8 to 15, over R$ 100.00');
update public.stock_counts set cancelled_at = now() where id = pg_temp.count_id(2);
select is(pg_temp.percent(3, 'total'), '- missing', '14g. the count of November 8 is cancelled: the sales no longer count');
select lives_ok($$select pg_temp.sell(3, 300)$$, '14g. the period asks again, for November 1 to 15');
select is(
  (select s.opening_date || ' ' || s.closing_date from public.food_cost_sales s
   where s.count_id = pg_temp.count_id(3) and s.total = 300),
  '2026-11-01 2026-11-15', 'with the days of the period, written by the database');
select is(pg_temp.percent(3, 'total'), '10.0 simulated', '14g. 30.00 ÷ 300.00, simulated: the answer was about other days');
select pg_temp.confirm(3);
select is(pg_temp.percent(3, 'total'), '10.0 informed', '14g. answered again');
update public.stock_counts set cancelled_at = null where id = pg_temp.count_id(2);
select is(
  (select s.sales_value::text from public.food_cost_result(pg_temp.company(), pg_temp.count_id(3)) s where s.is_total),
  '100.00', '14g. with the count back, the sales typed for those days count again');
update public.stock_counts set count_date = '2026-11-09' where id = pg_temp.count_id(2);
select is(pg_temp.sales(3, 'total'), '-', '14g. the count changes its day: the same');

-- ---------------------------------------------------------------------------
-- The days the screen asked about
-- ---------------------------------------------------------------------------

select pg_temp.new_case();
select pg_temp.bought('Arroz');
select pg_temp.buy('Arroz', '2026-10-25', 10, 50);
select pg_temp.count(1, '2026-11-01', '{"Arroz": 10}');
select pg_temp.count(3, '2026-11-15', '{"Arroz": 4}');
-- The screen asks for November 2 to 15. On another phone, November 8 closes.
select pg_temp.count(2, '2026-11-08', '{"Arroz": 8}');
select throws_ok(
  $$select pg_temp.sell_for(3, 100, '2026-11-01', '2026-11-15')$$,
  '23514', 'the period has other days now', 'a stale opening day: refused');
select throws_ok(
  $$select pg_temp.sell_for(3, 100, null, '2026-11-14')$$,
  '23514', 'the period has other days now', 'a stale closing day: refused');
select throws_ok(
  $$select pg_temp.sell_for(3, 100, '2026-11-01', null)$$,
  '23514', 'the period has other days now', 'only the opening day sent, and stale: refused');
select is(
  (select count(*) from public.food_cost_sales where company_id = pg_temp.company()),
  0::bigint, 'nothing was saved');
select lives_ok($$select pg_temp.sell_for(3, 100, '2026-11-08', '2026-11-15')$$, 'the right days: saved');
select is(pg_temp.sales(3, 'total'), '100.00', 'and they count');
update public.stock_counts set count_date = '2026-11-16' where id = pg_temp.count_id(3);
select throws_ok(
  $$select pg_temp.sell_for(3, 200, '2026-11-08', '2026-11-15')$$,
  '23514', 'the period has other days now', 'the closing count changed its day: the old closing day is refused');
select lives_ok($$select pg_temp.sell(3, 200)$$, 'a row with no days is not checked');
select is(
  (select s.opening_date || ' ' || s.closing_date from public.food_cost_sales s
   where s.company_id = pg_temp.company() and s.total = 200),
  '2026-11-08 2026-11-16', 'and gets the days of the period');
select lives_ok(
  $$select pg_temp.sell_for(3, 300, null, '2026-11-16')$$, 'only the closing day sent, and right: saved');

-- ---------------------------------------------------------------------------
-- What is refused
-- ---------------------------------------------------------------------------

select pg_temp.house();
select throws_ok($$select pg_temp.sell(1, 100)$$, '23514', null, 'the first count has no period to sell in');
insert into public.stock_counts (id, company_id, count_date) values (pg_temp.count_id(4), pg_temp.company(), '2026-11-20');
select throws_ok($$select pg_temp.sell(4, 100)$$, '23514', null, 'nor has an open one');
select throws_ok($$select pg_temp.sell(2, 0)$$, '23514', null, 'sales of zero');
select throws_ok($$select pg_temp.sell(2, -1)$$, '23514', null, 'below zero');
select throws_ok($$select pg_temp.sell(2, 100000000.01)$$, '23514', null, 'above R$ 100,000,000.00');
select lives_ok($$select pg_temp.sell(2, 100000000)$$, 'R$ 100,000,000.00 is the limit');
select throws_ok($$select pg_temp.sell(2, 'NaN')$$, '23514', null, 'NaN');
select throws_ok($$select pg_temp.sell(2, 'Infinity')$$, null, null, 'Infinity');
select throws_ok($$select pg_temp.sell(2, 100, 'NaN')$$, '23514', null, 'food NaN');
select throws_ok($$select pg_temp.sell(2, 100, 100.01)$$, '23514', null, 'food above the total');
select throws_ok($$select pg_temp.sell(2, 100, -0.01)$$, '23514', null, 'food below zero');
select throws_ok($$insert into public.food_cost_sales (company_id, count_id) values (pg_temp.company(), pg_temp.count_id(2))$$, '23502', null, 'no total');
select throws_ok(
  $$insert into public.food_cost_sales (company_id, count_id, total)
    values (pg_temp.id('00aa', currval('cases') - 1), pg_temp.count_id(2), 100)$$,
  '23514', null, 'a count of another company');

-- ---------------------------------------------------------------------------
-- Who can and who cannot
-- ---------------------------------------------------------------------------

select is(
  (select count(*) from pg_proc p where p.pronamespace = 'public'::regnamespace
     and (p.proname like 'food\_cost\_%') and (p.prosecdef
     or has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('service_role', p.oid, 'execute'))),
  0::bigint, 'no security definer, and nothing for anon or service_role');
select ok(
  not has_function_privilege('authenticated', 'public.food_cost_sales_fill()', 'execute')
  and not has_function_privilege('authenticated', 'public.food_cost_sales_undo()', 'execute'),
  'the triggers are not called by hand');
select is(
  (select count(*) from information_schema.role_column_grants g
   where g.table_schema = 'public' and g.table_name = 'food_cost_sales'
     and g.grantee in ('PUBLIC', 'anon', 'service_role')),
  0::bigint, 'no grant on the table to anon or service_role');
select is(
  (select string_agg(g.column_name, ', ' order by g.column_name)
   from information_schema.role_column_grants g
   where g.table_schema = 'public' and g.table_name = 'food_cost_sales'
     and g.grantee = 'authenticated' and g.privilege_type = 'UPDATE'),
  'undone_at', 'sales are only undone');
select is(
  (select string_agg(g.column_name, ', ' order by g.column_name)
   from information_schema.role_column_grants g
   where g.table_schema = 'public' and g.table_name = 'food_cost_sales'
     and g.grantee = 'authenticated' and g.privilege_type = 'INSERT'),
  'closing_date, company_id, count_id, food, opening_date, total', 'nobody says when or who');
select ok(
  (select count(*) = 0 from information_schema.role_column_grants g
   where g.table_schema = 'public' and g.table_name = 'food_cost_sales'
     and g.grantee = 'authenticated' and g.privilege_type = 'INSERT'
     and g.column_name in ('created_at', 'created_by', 'undone_at')),
  'the days sent are only checked, never stored as sent (above)');
select ok(not has_table_privilege('authenticated', 'public.food_cost_sales', 'delete'), 'nobody deletes');

select pg_temp.house();
select pg_temp.sell(2, 100000);
create function pg_temp.reads() returns text language sql as $$
  select (select count(*) from public.food_cost_sales where company_id = pg_temp.company()) || ' '
    || (select count(*) from public.food_cost_result(pg_temp.company(), pg_temp.count_id(2)) where sales_id is not null);
$$;
create function pg_temp.undoes() returns bigint language plpgsql as $$
declare n bigint;
begin
  update public.food_cost_sales set undone_at = now() where company_id = pg_temp.company() and undone_at is null;
  get diagnostics n = row_count;
  return n;
end;
$$;

set local role authenticated;
select pg_temp.sign_in(pg_temp.id('0011', 3));
select is(pg_temp.reads(), '1 3', 'the manager reads');
select throws_ok($$select pg_temp.sell(2, 1)$$, '42501', null, 'the manager types nothing');
select is(pg_temp.undoes(), 0::bigint, 'and undoes nothing');
select pg_temp.sign_in(pg_temp.id('0011', 4));
select is(pg_temp.reads(), '1 3', 'the chef reads');
select throws_ok($$select pg_temp.sell(2, 1)$$, '42501', null, 'the chef types nothing');
select is(pg_temp.undoes(), 0::bigint, 'and undoes nothing');
select pg_temp.sign_in(pg_temp.id('0022', 1));
select is(pg_temp.reads(), '0 0', 'the owner of another company reads nothing');
select throws_ok($$select pg_temp.sell(2, 1)$$, '23514', null, 'types nothing: there is no such period for them');
select is(pg_temp.undoes(), 0::bigint, 'and undoes nothing');
select pg_temp.sign_in(pg_temp.id('0033', 1));
select is(pg_temp.reads(), '0 0', 'nor does somebody with no company');
select throws_ok($$select pg_temp.sell(2, 1)$$, '23514', null, 'who types nothing');

select pg_temp.sign_in(pg_temp.id('0011', 1));
select is(pg_temp.reads(), '1 3', 'the owner reads');
select is(pg_temp.undoes(), 1::bigint, 'undoes');
select lives_ok($$select pg_temp.sell(2, 100000)$$, 'and types');
select pg_temp.sign_in(pg_temp.id('0011', 2));
select is(pg_temp.undoes(), 1::bigint, 'the admin undoes');
select lives_ok($$select pg_temp.sell(2, 90000, 70000)$$, 'and types');
select is(
  (select s.created_by from public.food_cost_sales s where s.company_id = pg_temp.company() and s.undone_at is null),
  pg_temp.id('0011', 2), 'with who did it');
select throws_ok($$update public.food_cost_sales set total = 1$$, '42501', null, 'sales never change');
select throws_ok(
  $$update public.food_cost_sales set opening_date = '2026-01-01'$$, '42501', null, 'nor their days');
select throws_ok($$delete from public.food_cost_sales$$, '42501', null, 'nor are deleted');

set local role anon;
select throws_ok($$select * from public.food_cost_sales$$, '42501', null, 'anon: refused');
select throws_ok($$select * from public.food_cost_result(null, null)$$, '42501', null, 'anon: the result refused');
reset role;

select * from finish();
rollback;
