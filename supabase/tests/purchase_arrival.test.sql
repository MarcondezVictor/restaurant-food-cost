-- #113, part A: the day the goods arrived. The columns, who can and who cannot
-- write them, and the cases 10x, 10y and 10z of docs/unit-cases.md in the
-- three functions that put a purchase on a day of the stock.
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
-- Writing in short. Each case has its own company. Quantities in kg.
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
create function pg_temp.bought(name text) returns void language plpgsql as $$
declare n bigint := nextval('ids');
begin
  insert into public.items (id, company_id, name, kind, item_group, base_unit, loss_percent, loss_status)
  values (pg_temp.id('01aa', n), pg_temp.company(), bought.name, 'purchased', 'food', 'g', 0, 'informed');
  insert into public.supplier_items (id, company_id, supplier_id, item_id, loose_unit)
  values (pg_temp.id('04aa', n), pg_temp.company(), pg_temp.supplier(), pg_temp.id('01aa', n), 'g');
end;
$$;
-- One checked invoice of one line. `arrived`: empty, the same day.
create function pg_temp.buy(name text, day date, kg numeric, cost numeric, arrived date default null)
returns uuid language plpgsql as $$
declare n bigint := nextval('ids');
begin
  insert into public.purchases (id, company_id, supplier_id, invoice_date, arrival_date, total, state)
  values (pg_temp.id('05aa', n), pg_temp.company(), pg_temp.supplier(), day, arrived, cost, 'checked');
  insert into public.purchase_lines (company_id, purchase_id, supplier_id, position, supplier_item_id, quantity, value)
  select pg_temp.company(), pg_temp.id('05aa', n), pg_temp.supplier(), 1, s.id, kg * 1000, cost
  from public.supplier_items s where s.item_id = pg_temp.item(buy.name);
  return pg_temp.id('05aa', n);
end;
$$;
-- Opened, counted and closed. `had`: {"name": kg}.
create function pg_temp.count(n int, day date, had jsonb) returns void language plpgsql as $$
declare line uuid;
begin
  insert into public.stock_counts (id, company_id, count_date) values (pg_temp.count_id(n), pg_temp.company(), day);
  for line in
    insert into public.stock_count_lines (company_id, count_id, item_id)
    select pg_temp.company(), pg_temp.count_id(n), pg_temp.item(h.key) from jsonb_each_text(had) as h
    returning id
  loop
    insert into public.stock_count_amounts (company_id, line_id, item_id, package_id, quantity)
    select pg_temp.company(), line, l.item_id, null, (had ->> i.name)::numeric * 1000
    from public.stock_count_lines l join public.items i on i.id = l.item_id where l.id = line;
  end loop;
  update public.stock_counts set finished_at = now() where id = pg_temp.count_id(n);
end;
$$;

-- What each function puts in the period that ends in count n.
create function pg_temp.period_kg(n int, name text) returns numeric language sql as $$
  select trim_scale(p.bought_quantity / 1000)
  from public.stock_count_period(pg_temp.company(), pg_temp.count_id(n)) p
  where p.item_id = pg_temp.item(period_kg.name);
$$;
create function pg_temp.food_cost(n int) returns numeric language sql as $$
  select coalesce(sum(p.cost_total), 0)
  from public.food_cost_purchases(pg_temp.company(), pg_temp.count_id(n)) p;
$$;
-- The average cost of one kg on the day of count n. `many`: with 20 more ids,
-- so the invoices are picked the other way (more than 20 items).
create function pg_temp.average(n int, name text, many boolean default false) returns numeric language sql as $$
  select round((public.stock_bought_costs(
    pg_temp.company(), pg_temp.count_id(n),
    array[pg_temp.item(average.name)]
      || case when many then array(select pg_temp.id('0fff', g) from generate_series(1, 20) g) else '{}'::uuid[] end
  ) -> pg_temp.item(average.name)::text ->> 'unit_cost')::numeric * 1000, 2);
$$;
create function pg_temp.changed(n int) returns bigint language sql as $$
  select coalesce((select c.changed from public.stock_count_cost_changes(pg_temp.company(), pg_temp.count_id(n)) c
    where c.is_total), 0);
$$;
create function pg_temp.sign_in(user_id uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', user_id, 'role', 'authenticated')::text, true);
$$;

-- ---------------------------------------------------------------------------
-- The columns
-- ---------------------------------------------------------------------------

select is(
  (select attgenerated::text from pg_attribute where attrelid = 'public.purchases'::regclass and attname = 'stock_date'),
  's', 'stock_date is made by the database');
select has_index('public', 'purchases', 'purchases_company_id_stock_date_idx', 'the periods find their invoices by stock_date');
select ok(
  has_column_privilege('authenticated', 'public.purchases', 'arrival_date', 'INSERT')
    and has_column_privilege('authenticated', 'public.purchases', 'arrival_date', 'UPDATE'),
  'the arrival is written as the invoice date is');
select ok(
  not has_column_privilege('authenticated', 'public.purchases', 'stock_date', 'INSERT')
    and not has_column_privilege('authenticated', 'public.purchases', 'stock_date', 'UPDATE'),
  'nobody is granted stock_date');
select ok(
  not has_column_privilege('anon', 'public.purchases', 'arrival_date', 'INSERT')
    and not has_column_privilege('anon', 'public.purchases', 'arrival_date', 'UPDATE')
    and not has_column_privilege('anon', 'public.purchases', 'arrival_date', 'SELECT'),
  'anon: nothing');
select is(
  (select count(*) from pg_proc p where p.pronamespace = 'public'::regnamespace
     and p.proname = 'purchases_same_day_arrival' and (p.prosecdef
     or has_function_privilege('authenticated', p.oid, 'execute') or has_function_privilege('anon', p.oid, 'execute'))),
  0::bigint, 'the trigger is no security definer, and nobody calls it');

select pg_temp.new_case();
select pg_temp.bought('Carne');
select throws_ok(
  $$update public.purchases set stock_date = '2026-12-01' where company_id = pg_temp.company()$$,
  '428C9', null, 'not even postgres writes stock_date');

-- The same day is empty, whoever writes it.
-- Bought, then read in another statement, which sees it.
create function pg_temp.stored_as(day date, arrived date) returns text language plpgsql as $$
declare bought uuid := pg_temp.buy('Carne', day, 1, 40, arrived);
begin
  return (select coalesce(arrival_date::text, 'empty') || ' ' || stock_date from public.purchases where id = bought);
end;
$$;
select is(pg_temp.stored_as('2026-12-02', '2026-12-02'), 'empty 2026-12-02', 'an arrival on the invoice date is stored empty');
select is(pg_temp.stored_as('2026-12-03', '2026-12-05'), '2026-12-05 2026-12-05', 'another day is stored, and is the day in the stock');
update public.purchases set invoice_date = '2026-12-05'
where company_id = pg_temp.company() and arrival_date = '2026-12-05';
select is(
  (select coalesce(arrival_date::text, 'empty') || ' ' || stock_date
   from public.purchases where company_id = pg_temp.company() and invoice_date = '2026-12-05'),
  'empty 2026-12-05', 'the invoice date changed to the arrival: the arrival is emptied');
update public.purchases set invoice_date = '2026-12-07'
where company_id = pg_temp.company() and invoice_date = '2026-12-05';
select is(
  (select stock_date::text from public.purchases where company_id = pg_temp.company() and invoice_date = '2026-12-07'),
  '2026-12-07', 'and a later change of the invoice date leaves no old arrival behind');

-- More than 31 days away is a typing mistake.
select lives_ok($$select pg_temp.buy('Carne', '2026-12-10', 1, 40, '2027-01-10')$$, '31 days after: stored');
select lives_ok($$select pg_temp.buy('Carne', '2026-12-10', 1, 40, '2026-11-09')$$, '31 days before: stored');
select throws_ok($$select pg_temp.buy('Carne', '2026-12-10', 1, 40, '2027-01-11')$$,
  '23514', null, '32 days after: refused');
select throws_ok($$select pg_temp.buy('Carne', '2026-12-10', 1, 40, '2026-11-08')$$,
  '23514', null, '32 days before: refused');

-- ---------------------------------------------------------------------------
-- save_purchase
-- ---------------------------------------------------------------------------

create function pg_temp.save(seen int, arrived text) returns text language sql as $$
  select public.save_purchase(
    pg_temp.company(), pg_temp.id('06aa', 1), seen,
    jsonb_build_object('supplier_id', pg_temp.supplier(), 'invoice_date', '2026-12-20',
      'arrival_date', arrived, 'total', 30, 'state', 'to_check'),
    jsonb_build_array(jsonb_build_object('id', pg_temp.id('07aa', 1), 'description', 'Gelo', 'value', 30)));
$$;
create function pg_temp.saved() returns text language sql as $$
  select coalesce(arrival_date::text, 'empty') || ' v' || version from public.purchases where id = pg_temp.id('06aa', 1);
$$;

set local role authenticated;
select pg_temp.sign_in(pg_temp.id('0011', 1));
select is(pg_temp.save(null, '2026-12-22'), 'created', 'save_purchase: created with the arrival');
select is(pg_temp.saved(), '2026-12-22 v1', 'stored');
select is(pg_temp.save(null, '2026-12-22'), 'same', 'sent twice: the same');
select is(pg_temp.save(null, '2026-12-23'), 'different', 'another arrival is another answer');
select is(pg_temp.save(1, '2026-12-23'), 'corrected', 'a correction of the arrival only');
select is(pg_temp.saved(), '2026-12-23 v2', 'corrected');
select is(pg_temp.save(2, '2026-12-20'), 'corrected', 'the arrival back to the invoice date');
select is(pg_temp.saved(), 'empty v3', 'stored empty');
select is(pg_temp.save(3, null), 'same', 'and empty is the same answer');

-- Who can write it.
select pg_temp.sign_in(pg_temp.id('0011', 2));
update public.purchases set arrival_date = '2026-12-21' where id = pg_temp.id('06aa', 1);
select is(pg_temp.saved(), '2026-12-21 v4', 'the admin writes the arrival');
select pg_temp.sign_in(pg_temp.id('0011', 3));
update public.purchases set arrival_date = '2026-12-24' where id = pg_temp.id('06aa', 1);
select pg_temp.sign_in(pg_temp.id('0011', 4));
update public.purchases set arrival_date = '2026-12-24' where id = pg_temp.id('06aa', 1);
select pg_temp.sign_in(pg_temp.id('0022', 1));
update public.purchases set arrival_date = '2026-12-24' where id = pg_temp.id('06aa', 1);
select pg_temp.sign_in(pg_temp.id('0033', 1));
update public.purchases set arrival_date = '2026-12-24' where id = pg_temp.id('06aa', 1);
reset role;
select is(pg_temp.saved(), '2026-12-21 v4', 'the manager, the chef, another company and somebody with no company change nothing');
set local role anon;
select throws_ok($$update public.purchases set arrival_date = '2026-12-24'$$, '42501', null, 'anon: refused');
reset role;

-- ---------------------------------------------------------------------------
-- 10x, 10y and 10z. The day the goods arrived puts them in a period
-- ---------------------------------------------------------------------------

-- 2 kg at R$ 40.00 on December 1. Counts on December 20, December 29 and
-- January 5. 10x: invoice of December 28, 10 kg for R$ 500.00, arrived on
-- December 30. 10y: invoice of December 30, 5 kg for R$ 300.00, arrived on
-- December 28.
select pg_temp.new_case();
select pg_temp.bought('Carne');
select pg_temp.buy('Carne', '2026-12-01', 2, 80);
select pg_temp.count(1, '2026-12-20', '{"Carne": 2}');
select pg_temp.buy('Carne', '2026-12-28', 10, 500, '2026-12-30');
select pg_temp.buy('Carne', '2026-12-30', 5, 300, '2026-12-28');
select pg_temp.count(2, '2026-12-29', '{"Carne": 3}');
select pg_temp.count(3, '2027-01-05', '{"Carne": 4}');

select is(pg_temp.period_kg(2, 'Carne'), 5::numeric, '10y. What arrived on the 28th is in the period that ends on the 29th (usage)');
select is(pg_temp.period_kg(3, 'Carne'), 10::numeric, '10x. What arrived on the 30th is in the next one (usage)');
select is(pg_temp.food_cost(2), 300.00, '10y: the same in the food cost');
select is(pg_temp.food_cost(3), 500.00, '10x: the same in the food cost');
-- (2 kg × R$ 40.00 + R$ 300.00) ÷ 7 kg.
select is(pg_temp.average(2, 'Carne'), 54.29, '10x and 10y: the average cost of the 29th, with 20 items or fewer');
select is(pg_temp.average(2, 'Carne', true), 54.29, 'and with more than 20');
-- (3 kg × R$ 54.29 + R$ 500.00) ÷ 13 kg, with the stored cost of the 29th.
select is(pg_temp.average(3, 'Carne'), 50.99, 'the average cost of January 5 has 10x');
select is(pg_temp.average(3, 'Carne', true), 50.99, 'and with more than 20');
select is(pg_temp.changed(2), 0::bigint, 'nothing changed after the 29th closed');

-- 10z: the arrival of 10x is cleared, so it is in the period of the 29th, at a
-- price that is not the average.
update public.purchases set arrival_date = null
where company_id = pg_temp.company() and invoice_date = '2026-12-28';
select is(pg_temp.period_kg(2, 'Carne'), 15::numeric, '10z. 10x is in the period of the 29th now');
select is(pg_temp.food_cost(3), 0::numeric, 'and not in the next one');
select is(pg_temp.changed(2), 1::bigint, '10z: the count of the 29th says that the cost of 1 item changed');
insert into public.stock_valuations (company_id, count_id) values (pg_temp.company(), pg_temp.count_id(2));
select is(pg_temp.changed(2), 0::bigint, 'and the update takes it in');
-- (2 kg × R$ 40.00 + R$ 300.00 + R$ 500.00) ÷ 17 kg.
select is(pg_temp.average(2, 'Carne'), 51.76, 'at the cost with 10x');

-- A cancelled invoice is in no period, wherever it arrived.
update public.purchases set cancelled_at = now()
where company_id = pg_temp.company() and invoice_date = '2026-12-30';
select is(pg_temp.food_cost(2), 500.00, 'a cancelled invoice is out of its period');

select * from finish();
rollback;
