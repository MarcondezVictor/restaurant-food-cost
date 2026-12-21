-- #73: what left the stock, per item, between two counts. The cases of section
-- 12 of docs/unit-cases.md by number, and who can and who cannot. How a cost is
-- calculated is in r24_stock_value.test.sql and stored_costs.test.sql.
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
-- Base units in one kg, or in one unit.
create function pg_temp.k(name text) returns numeric language sql as $$
  select case when i.base_unit = 'un' then 1 else 1000 end from public.items i where i.id = pg_temp.item(k.name);
$$;

create function pg_temp.bought(name text, unit text default 'g') returns void language plpgsql as $$
declare n bigint := nextval('ids');
begin
  insert into public.items (id, company_id, name, kind, item_group, base_unit, unit_size_status, loss_percent, loss_status)
  values (pg_temp.id('01aa', n), pg_temp.company(), bought.name, 'purchased', 'food', unit::public.base_unit,
    case when unit = 'un' then 'missing' end::public.data_status, 0, 'informed');
  insert into public.supplier_items (id, company_id, supplier_id, item_id, loose_unit)
  values (pg_temp.id('04aa', n), pg_temp.company(), pg_temp.supplier(), pg_temp.id('01aa', n), unit::public.base_unit);
end;
$$;
create function pg_temp.buy(name text, day date, quantity numeric, cost numeric, doubt boolean default false)
returns uuid language plpgsql as $$
declare n bigint := nextval('ids');
begin
  insert into public.purchases (id, company_id, supplier_id, invoice_date, total, state)
  values (pg_temp.id('05aa', n), pg_temp.company(), pg_temp.supplier(), day, cost, 'checked');
  insert into public.purchase_lines (company_id, purchase_id, supplier_id, position, supplier_item_id, quantity, value, in_doubt)
  select pg_temp.company(), pg_temp.id('05aa', n), pg_temp.supplier(), 1, s.id, quantity * pg_temp.k(buy.name), cost, doubt
  from public.supplier_items s where s.item_id = pg_temp.item(buy.name) and s.package_id is null;
  return pg_temp.id('05aa', n);
end;
$$;
-- `lines`: {"name": kg}.
create function pg_temp.made(name text, yields numeric, lines jsonb) returns void language plpgsql as $$
declare n bigint := nextval('ids');
begin
  insert into public.items (id, company_id, name, kind, item_group, base_unit, loss_percent, loss_status)
  values (pg_temp.id('01aa', n), pg_temp.company(), made.name, 'prepared', 'food', 'g', 0, 'informed');
  insert into public.recipes (id, company_id, item_id, yield_quantity, yield_status, base_unit)
  values (pg_temp.id('0aaa', n), pg_temp.company(), pg_temp.id('01aa', n), yields * 1000, 'informed', 'g');
  insert into public.recipe_lines (company_id, recipe_id, item_id, base_unit, position, quantity, quantity_status)
  select pg_temp.company(), pg_temp.id('0aaa', n), pg_temp.item(l.key), 'g', row_number() over (order by l.key), l.value::numeric * 1000, 'informed'
  from jsonb_each_text(lines) as l;
end;
$$;

-- A quantity of a count. After closing, it is an adjustment, as
-- save_count_lines writes it (count_adjustments.test.sql).
create function pg_temp.stock(n int, name text, quantity numeric) returns void language plpgsql as $$
declare
  line uuid;
  last public.stock_count_lines%rowtype;
begin
  if not public.stock_count_is_sealed(pg_temp.count_id(n)) then
    insert into public.stock_count_lines as l (company_id, count_id, item_id)
    values (pg_temp.company(), pg_temp.count_id(n), pg_temp.item(stock.name))
    on conflict (count_id, item_id, place_id) where replaces_id is null do update set removed_at = null
    returning l.id into line;
  else
    select * into last from public.stock_count_line_at(pg_temp.count_id(n), pg_temp.item(stock.name), null);
    insert into public.stock_count_lines (company_id, count_id, item_id, replaces_id, reason)
    values (pg_temp.company(), pg_temp.count_id(n), pg_temp.item(stock.name), last.id, 'counted_wrong')
    returning id into line;
  end if;
  insert into public.stock_count_amounts (company_id, line_id, item_id, package_id, quantity)
  values (pg_temp.company(), line, pg_temp.item(stock.name), null, stock.quantity * pg_temp.k(stock.name))
  on conflict on constraint stock_count_amounts_key do update set quantity = excluded.quantity;
end;
$$;
-- Opened, counted and closed. `had`: {"name": kg}.
create function pg_temp.count(n int, day date, had jsonb) returns void language plpgsql as $$
begin
  insert into public.stock_counts (id, company_id, count_date) values (pg_temp.count_id(n), pg_temp.company(), day);
  perform pg_temp.stock(n, h.key, h.value::numeric) from jsonb_each_text(had) as h;
  update public.stock_counts set finished_at = now() where id = pg_temp.count_id(n);
end;
$$;
create function pg_temp.update_costs(n int) returns void language sql as $$
  insert into public.stock_valuations (company_id, count_id) values (pg_temp.company(), pg_temp.count_id(n));
$$;

-- "kg used, R$ status, why", in the period that ends in count n.
create function pg_temp.used(n int, name text) returns text language sql as $$
  select coalesce(trim_scale(u.used_quantity / pg_temp.k(used.name))::text, '-') || ' kg, '
    || coalesce(u.value::text, '-') || ' ' || u.value_status || coalesce(', ' || u.reason, '')
  from public.stock_count_usage(pg_temp.company(), pg_temp.count_id(n)) u
  where u.item_id = pg_temp.item(used.name);
$$;
-- The same, of the period before.
create function pg_temp.before(n int, name text) returns text language sql as $$
  select coalesce(trim_scale(u.previous_used_quantity / pg_temp.k(before.name))::text, '-') || ' kg, '
    || coalesce(u.previous_value::text, '-') || ' ' || coalesce(u.previous_value_status::text, '-')
    || coalesce(', ' || u.previous_reason, '')
  from public.stock_count_usage(pg_temp.company(), pg_temp.count_id(n)) u
  where u.item_id = pg_temp.item(before.name);
$$;
-- "opening + bought − closing", with "?" for what is not known.
create function pg_temp.sum(n int, name text) returns text language sql as $$
  select coalesce(trim_scale(u.opening_quantity / pg_temp.k(sum.name))::text, '?') || ' + ' || coalesce(trim_scale(u.bought_quantity / pg_temp.k(sum.name))::text, '?')
    || ' - ' || coalesce(trim_scale(u.closing_quantity / pg_temp.k(sum.name))::text, '?')
  from public.stock_count_usage(pg_temp.company(), pg_temp.count_id(n)) u
  where u.item_id = pg_temp.item(sum.name);
$$;
create function pg_temp.rows(n int) returns bigint language sql as $$
  select count(*) from public.stock_count_usage(pg_temp.company(), pg_temp.count_id(n));
$$;
create function pg_temp.sign_in(user_id uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', user_id, 'role', 'authenticated')::text, true);
$$;

-- The example of the plan: picanha, weekly counts.
create function pg_temp.picanha() returns void language plpgsql as $$
begin
  perform pg_temp.new_case();
  perform pg_temp.bought('Picanha');
  perform pg_temp.buy('Picanha', '2026-10-25', 10, 580);
  perform pg_temp.count(1, '2026-11-01', '{"Picanha": 10}');
  perform pg_temp.buy('Picanha', '2026-11-08', 30, 1860);
  perform pg_temp.count(2, '2026-11-08', '{"Picanha": 5}');
  perform pg_temp.buy('Picanha', '2026-11-10', 20, 1400);
  perform pg_temp.buy('Picanha', '2026-11-15', 20, 1400);
  perform pg_temp.buy('Picanha', '2026-11-16', 10, 700);
  perform pg_temp.count(3, '2026-11-15', '{"Picanha": 3}');
end;
$$;

-- ---------------------------------------------------------------------------
-- 12a and 12b. The example, and the day of the count
-- ---------------------------------------------------------------------------

select pg_temp.picanha();
select is(pg_temp.used(3, 'Picanha'), '42 kg, 2898.00 real', '12a. 5 + 40 − 3 = 42 kg, at R$ 69.00');
select is(pg_temp.before(3, 'Picanha'), '35 kg, 2135.00 real', '12a. the week before: 10 + 30 − 5 = 35 kg, at R$ 61.00');
select is(
  (select u.opening_date || ' ' || u.closing_date || ' ' || u.previous_opening_date
   from public.stock_count_usage(pg_temp.company(), pg_temp.count_id(3)) u),
  '2026-11-08 2026-11-15 2026-11-01', 'the days of both periods');
select is(pg_temp.sum(3, 'Picanha'), '5 + 40 - 3', '12b. the invoice of 15/11 is in, the one of 16/11 is not');
select is(pg_temp.sum(2, 'Picanha'), '10 + 30 - 5', '12b. the invoice on the day of the count before is in its own period');
select is(pg_temp.before(2, 'Picanha'), '- kg, - -', 'the first period has none before it');
select is(pg_temp.rows(1), 0::bigint, 'the first count has no period');
select is(
  (select sum(u.value) from public.stock_count_usage(pg_temp.company(), pg_temp.count_id(3)) u)
  - (select (sum(v.value)) from public.stock_count_values(pg_temp.company(), pg_temp.count_id(2)) v)
  - 2800.00
  + (select (sum(v.value)) from public.stock_count_values(pg_temp.company(), pg_temp.count_id(3)) v),
  0.00, 'the same money as opening + purchases − closing: 305.00 + 2,800.00 − 207.00');

-- ---------------------------------------------------------------------------
-- 12g, 12h and 12j. What changes after closing
-- ---------------------------------------------------------------------------

select pg_temp.picanha();
select pg_temp.stock(3, 'Picanha', 4);
select is(pg_temp.used(3, 'Picanha'), '41 kg, 2829.00 real', '12h. corrected from 3 to 4 kg: the corrected number');

select pg_temp.picanha();
select pg_temp.buy('Picanha', '2026-11-12', 10, 700);
select is(pg_temp.used(3, 'Picanha'), '52 kg, 3588.00 real', '12g. an invoice entered after closing: the quantity at once, at the stored cost');
select pg_temp.update_costs(3);
select is(pg_temp.used(3, 'Picanha'), '52 kg, 3597.45 real', '12g. and the cost after the update: 3,805.00 ÷ 55 × 52');

select pg_temp.picanha();
update public.purchases set cancelled_at = now() where company_id = pg_temp.company() and invoice_date = '2026-11-10';
select is(pg_temp.sum(3, 'Picanha'), '5 + 20 - 3', '12j. a cancelled invoice is left out');

-- ---------------------------------------------------------------------------
-- 12c to 12f and 12i. Each kind of item
-- ---------------------------------------------------------------------------

select pg_temp.new_case();
select pg_temp.bought('Picanha'), pg_temp.bought('Alho'), pg_temp.bought('Refrigerante', 'un'), pg_temp.bought('Arroz');
select pg_temp.made('Molho', 1, '{"Picanha": 1}');
select pg_temp.buy('Picanha', '2026-10-01', 10, 600), pg_temp.buy('Alho', '2026-10-01', 2, 20),
  pg_temp.buy('Refrigerante', '2026-10-01', 24, 48), pg_temp.buy('Arroz', '2026-10-01', 5, 25);
select pg_temp.count(1, '2026-11-01', '{"Picanha": 10}');
select pg_temp.count(2, '2026-11-08', '{"Picanha": 8, "Molho": 4, "Refrigerante": 24, "Arroz": 5}');
select pg_temp.buy('Arroz', '2026-11-10', 10, 50, doubt => true);
select pg_temp.bought('Sal');
select pg_temp.buy('Sal', '2026-11-12', 1, 2);
select pg_temp.count(3, '2026-11-18', '{"Picanha": 6, "Molho": 6, "Refrigerante": 30, "Arroz": 7, "Alho": 1, "Sal": 1}');

select is(pg_temp.used(3, 'Alho'), '- kg, - missing, not_counted', '12c. not counted in the opening count: no number');
select is(pg_temp.used(3, 'Sal'), '- kg, - missing, not_counted', '12c. nor an item registered after it');
select is(pg_temp.before(3, 'Sal'), '- kg, - -, not_counted', '12c. nor in the period before');
select is(pg_temp.used(3, 'Molho'), '-2 kg, -120.00 informed', '12d. 2 kg more sauce: no warning, at the cost of its recipe');
select is(pg_temp.used(3, 'Refrigerante'), '-6 kg, -12.00 simulated, more_than_bought', '12e. 6 un more than could be there');
select is(pg_temp.used(3, 'Arroz'), '8 kg, 40.00 simulated, in_doubt', '12f. a line in doubt counts, as an estimate');
select is(pg_temp.used(3, 'Picanha'), '2 kg, 120.00 real', '12i. a period of 10 days');
select is(pg_temp.before(3, 'Picanha'), '2 kg, 120.00 real', '12i. and one of 7 days');
select is(
  (select u.closing_date - u.opening_date || ' ' || u.opening_date - u.previous_opening_date
   from public.stock_count_usage(pg_temp.company(), pg_temp.count_id(3)) u limit 1),
  '10 7', '12i. with the days of each');

-- In a box of unknown size, in an invoice and in the count of either side.
select pg_temp.new_case();
select pg_temp.bought('Leite');
insert into public.item_packages (id, company_id, item_id, name, quantity, quantity_status)
values (pg_temp.id('02aa', 1), pg_temp.company(), pg_temp.item('Leite'), 'Caixa', null, 'missing');
insert into public.supplier_items (id, company_id, supplier_id, item_id, package_id)
values (pg_temp.id('04bb', 1), pg_temp.company(), pg_temp.supplier(), pg_temp.item('Leite'), pg_temp.id('02aa', 1));
create function pg_temp.buy_boxes(day date, boxes int) returns void language plpgsql as $$
declare n bigint := nextval('ids');
begin
  insert into public.purchases (id, company_id, supplier_id, invoice_date, total, state)
  values (pg_temp.id('05aa', n), pg_temp.company(), pg_temp.supplier(), day, 20, 'checked');
  insert into public.purchase_lines (company_id, purchase_id, supplier_id, position, supplier_item_id, quantity, value)
  values (pg_temp.company(), pg_temp.id('05aa', n), pg_temp.supplier(), 1, pg_temp.id('04bb', 1), boxes, 20);
end;
$$;

select pg_temp.count(1, '2026-11-01', '{"Leite": 1}');
select pg_temp.buy('Leite', '2026-11-03', 10, 100);
select pg_temp.buy_boxes('2026-11-04', 2);
select pg_temp.count(2, '2026-11-08', '{"Leite": 1}');
select is(pg_temp.used(2, 'Leite'), '- kg, - missing, purchase_size', 'bought in a box of unknown size: no number');
select is(pg_temp.sum(2, 'Leite'), '1 + ? - 1', '10 kg loose and 2 boxes: what came in is not known, and not 10 kg');

select pg_temp.buy_boxes('2026-11-10', 2);
select pg_temp.count(3, '2026-11-15', '{"Leite": 1}');
select is(pg_temp.sum(3, 'Leite'), '1 + ? - 1', 'only boxes: not known, and not 0');

insert into public.stock_counts (id, company_id, count_date) values (pg_temp.count_id(4), pg_temp.company(), '2026-11-22');
insert into public.stock_count_lines (id, company_id, count_id, item_id)
values (pg_temp.id('09aa', 1), pg_temp.company(), pg_temp.count_id(4), pg_temp.item('Leite'));
insert into public.stock_count_amounts (company_id, line_id, item_id, package_id, quantity)
values (pg_temp.company(), pg_temp.id('09aa', 1), pg_temp.item('Leite'), pg_temp.id('02aa', 1), 2);
update public.stock_counts set finished_at = now() where id = pg_temp.count_id(4);
select pg_temp.count(5, '2026-11-29', '{"Leite": 1}');
select is(pg_temp.used(4, 'Leite'), '- kg, - missing, count_size', 'counted in that box in the closing count: no number');
select is(pg_temp.sum(4, 'Leite'), '1 + 0 - ?', 'and nothing bought is 0');
select is(pg_temp.used(5, 'Leite'), '- kg, - missing, count_size', 'nor in the opening count');
select is(pg_temp.sum(5, 'Leite'), '? + 0 - 1', 'with the side that is not known');

-- An open, and a cancelled, count give nothing.
select pg_temp.new_case();
select pg_temp.bought('Leite');
select pg_temp.count(1, '2026-11-01', '{"Leite": 1}');
select pg_temp.count(2, '2026-11-08', '{"Leite": 1}');
insert into public.stock_counts (id, company_id, count_date) values (pg_temp.count_id(3), pg_temp.company(), '2026-11-15');
select is(pg_temp.rows(3), 0::bigint, 'an open count has no period');
update public.stock_counts set cancelled_at = now() where id = pg_temp.count_id(2);
select is(pg_temp.rows(2), 0::bigint, 'nor a cancelled one');

-- ---------------------------------------------------------------------------
-- Who can and who cannot
-- ---------------------------------------------------------------------------

select is(
  (select count(*) from pg_proc p where p.pronamespace = 'public'::regnamespace
     and p.proname in ('stock_count_period', 'stock_count_usage') and (p.prosecdef
     or has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('service_role', p.oid, 'execute'))),
  0::bigint, 'no security definer, and nothing for anon or service_role');

select pg_temp.picanha();
set local role authenticated;
select pg_temp.sign_in(pg_temp.id('0011', 1));
select is(pg_temp.rows(3), 1::bigint, 'the owner reads');
select pg_temp.sign_in(pg_temp.id('0011', 2));
select is(pg_temp.rows(3), 1::bigint, 'the admin reads');
select pg_temp.sign_in(pg_temp.id('0011', 3));
select is(pg_temp.rows(3), 1::bigint, 'the manager reads');
select pg_temp.sign_in(pg_temp.id('0011', 4));
select is(pg_temp.rows(3), 1::bigint, 'the chef reads');
select pg_temp.sign_in(pg_temp.id('0022', 1));
select is(pg_temp.rows(3), 0::bigint, 'the owner of another company reads nothing');
select is(
  (select count(*) from public.stock_count_period(pg_temp.company(), pg_temp.count_id(3))),
  0::bigint, 'nor the period');
select pg_temp.sign_in(pg_temp.id('0033', 1));
select is(pg_temp.rows(3), 0::bigint, 'nor does somebody with no company');
set local role anon;
select throws_ok($$select * from public.stock_count_usage(null, null)$$, '42501', null, 'anon: refused');
select throws_ok($$select * from public.stock_count_period(null, null)$$, '42501', null, 'anon: the period refused');
reset role;

select * from finish();
rollback;
