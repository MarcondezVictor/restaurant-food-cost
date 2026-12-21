-- #72: the food cost consumed and sold. The cases of section 13 of
-- docs/unit-cases.md by number, and who can and who cannot. How a stock is
-- valued is in r24_stock_value.test.sql and stored_costs.test.sql.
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
-- `total`: what the invoice says, when it is not the value of its line.
create function pg_temp.buy(name text, day date, quantity numeric, cost numeric, doubt boolean default false, total numeric default null)
returns uuid language plpgsql as $$
declare n bigint := nextval('ids');
begin
  insert into public.purchases (id, company_id, supplier_id, invoice_date, total, state)
  values (pg_temp.id('05aa', n), pg_temp.company(), pg_temp.supplier(), day, coalesce(buy.total, cost),
    case when doubt then 'to_check' else 'checked' end::public.purchase_state);
  insert into public.purchase_lines (company_id, purchase_id, supplier_id, position, supplier_item_id, quantity, value, in_doubt)
  select pg_temp.company(), pg_temp.id('05aa', n), pg_temp.supplier(), 1, s.id, quantity * pg_temp.k(buy.name), cost, doubt
  from public.supplier_items s where s.item_id = pg_temp.item(buy.name) and s.package_id is null;
  return pg_temp.id('05aa', n);
end;
$$;
-- `lines`: {"name": kg}.
create function pg_temp.made(name text, yields numeric, lines jsonb, own public.item_group default 'food')
returns void language plpgsql as $$
declare n bigint := nextval('ids');
begin
  insert into public.items (id, company_id, name, kind, item_group, base_unit, loss_percent, loss_status)
  values (pg_temp.id('01aa', n), pg_temp.company(), made.name, 'prepared', own, 'g', 0, 'informed');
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
    values (pg_temp.company(), pg_temp.count_id(n), pg_temp.item(stock.name), last.id,
      case when exists (select 1 from public.stock_count_amounts a where a.line_id = last.id and a.quantity is not null)
        then 'counted_wrong' else 'late' end::public.stock_adjustment_reason)
    returning id into line;
  end if;
  insert into public.stock_count_amounts (company_id, line_id, item_id, package_id, quantity)
  values (pg_temp.company(), line, pg_temp.item(stock.name), null, stock.quantity * pg_temp.k(stock.name))
  on conflict on constraint stock_count_amounts_key do update set quantity = excluded.quantity;
  -- What the end of the transaction does: the costs are stored again.
  set constraints all immediate;
  set constraints all deferred;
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

-- What was entered: a value, or kg of an ingredient.
create function pg_temp.spent(kind text, day date, cost numeric, own public.item_group default null)
returns uuid language sql as $$
  insert into public.stock_outflows (company_id, kind, outflow_date, item_group, value)
  values (pg_temp.company(), spent.kind::public.stock_outflow_kind, day, own, cost)
  returning id;
$$;
create function pg_temp.took(kind text, day date, name text, quantity numeric) returns uuid language sql as $$
  insert into public.stock_outflows (company_id, kind, outflow_date, item_id, base_unit, quantity)
  select pg_temp.company(), took.kind::public.stock_outflow_kind, day, i.id, i.base_unit, took.quantity * pg_temp.k(took.name)
  from public.items i where i.id = pg_temp.item(took.name)
  returning id;
$$;
create function pg_temp.confirm(n int) returns void language sql as $$
  insert into public.stock_outflow_confirmations (company_id, count_id) values (pg_temp.company(), pg_temp.count_id(n));
$$;

-- "R$ status" of a group ('none' and 'total' too), in the period that ends in
-- count n.
create function pg_temp.consumed(n int, own text) returns text language sql as $$
  select coalesce(p.consumed_value::text, '-') || ' ' || p.consumed_status
  from public.food_cost_period(pg_temp.company(), pg_temp.count_id(n)) p
  where case when p.is_total then 'total' else coalesce(p.item_group::text, 'none') end = own;
$$;
create function pg_temp.sold(n int, own text) returns text language sql as $$
  select coalesce(p.sold_value::text, '-') || ' ' || p.sold_status
  from public.food_cost_period(pg_temp.company(), pg_temp.count_id(n)) p
  where case when p.is_total then 'total' else coalesce(p.item_group::text, 'none') end = own;
$$;
-- "opening + bought - closing = consumed status, why" of one item.
create function pg_temp.of_item(n int, name text) returns text language sql as $$
  select coalesce(i.opening_value::text, '?') || ' + ' || coalesce(i.bought_value::text, '?') || ' - '
    || coalesce(i.closing_value::text, '?') || ' = ' || coalesce(i.consumed_value::text, '?') || ' ' || i.status
    || coalesce(', ' || i.reason, '')
  from public.food_cost_items(pg_temp.company(), pg_temp.count_id(n)) i
  where i.item_id = pg_temp.item(of_item.name);
$$;
-- "ingredient > preparation kind certain|maybe entered|missing", one per line.
create function pg_temp.crossings(n int) returns text language sql as $$
  select coalesce(string_agg(
    a.name || ' > ' || b.name || ' ' || c.kind || ' ' || case when c.is_certain then 'certain' else 'maybe' end
      || ' ' || case when c.is_entered then 'entered' else 'missing' end, '; ' order by a.name, b.name), '-')
  from public.food_cost_crossings(pg_temp.company(), pg_temp.count_id(n)) c
  join public.items a on a.id = c.item_id
  join public.items b on b.id = c.into_item_id;
$$;
create function pg_temp.sign_in(user_id uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', user_id, 'role', 'authenticated')::text, true);
$$;

-- ---------------------------------------------------------------------------
-- 13a. The example, and the answer of the week
-- ---------------------------------------------------------------------------

create function pg_temp.kitchen() returns void language plpgsql as $$
begin
  perform pg_temp.new_case();
  perform pg_temp.bought('Arroz');
  perform pg_temp.bought('Cerveja', 'beverage', 'un');
  perform pg_temp.buy('Arroz', '2026-10-20', 400, 4000);
  perform pg_temp.buy('Cerveja', '2026-10-20', 200, 2000);
  perform pg_temp.count(1, '2026-11-01', '{"Arroz": 400, "Cerveja": 200}');
  perform pg_temp.buy('Arroz', '2026-11-05', 260, 2600);
  perform pg_temp.buy('Cerveja', '2026-11-05', 90, 900);
  perform pg_temp.count(2, '2026-11-08', '{"Arroz": 360, "Cerveja": 190}');
end;
$$;

select pg_temp.kitchen();
select is(pg_temp.consumed(2, 'food'), '3000.00 real', '13a. food: 4,000.00 + 2,600.00 − 3,600.00');
select is(pg_temp.consumed(2, 'beverage'), '1000.00 real', '13a. beverage: 2,000.00 + 900.00 − 1,900.00');
select is(pg_temp.consumed(2, 'total'), '4000.00 real', '13a. total');
select is(
  (select p.opening_value || ' ' || p.bought_value || ' ' || p.closing_value
   from public.food_cost_period(pg_temp.company(), pg_temp.count_id(2)) p where p.is_total),
  '6000.00 3500.00 5500.00', 'the values that the counts show');
select is(
  (select count(*) from public.food_cost_period(pg_temp.company(), pg_temp.count_id(2))),
  3::bigint, 'with no line for what has no group, when there is nothing in it');

select is(pg_temp.sold(2, 'total'), '4000.00 simulated', '13k. nothing entered and nobody asked: an estimate');
select is(
  (select p.outflows || ' ' || p.is_confirmed from public.food_cost_period(pg_temp.company(), pg_temp.count_id(2)) p where p.is_total),
  '0 false', '13k. and it says so');
select pg_temp.confirm(2);
select is(pg_temp.sold(2, 'total'), '4000.00 real', '13k. "Não teve nada": the sold is what was consumed');
select throws_ok($$select pg_temp.confirm(2)$$, '23505', null, '13k. two phones at once: one answer');
update public.stock_outflow_confirmations set undone_at = now() where count_id = pg_temp.count_id(2);
select is(pg_temp.sold(2, 'total'), '4000.00 simulated', '13k. undone, it is an estimate again');
update public.stock_outflow_confirmations set undone_at = null where count_id = pg_temp.count_id(2);
select is(pg_temp.sold(2, 'total'), '4000.00 simulated', 'an undone answer does not come back');
select lives_ok($$select pg_temp.confirm(2)$$, 'a new one goes in');

select pg_temp.spent('staff_meal', '2026-11-03', 300, 'food'), pg_temp.spent('courtesy', '2026-11-04', 100, 'food'),
  pg_temp.spent('courtesy', '2026-11-04', 50, 'beverage'), pg_temp.spent('to_bar', '2026-11-05', 80);
select is(pg_temp.sold(2, 'food'), '2520.00 informed', '13a. food: 3,000.00 − 300.00 − 100.00 − 80.00');
select is(pg_temp.sold(2, 'beverage'), '1030.00 informed', '13a. beverage: 1,000.00 − 50.00 + 80.00');
select is(pg_temp.sold(2, 'total'), '3550.00 informed', '13a. total: the transfer changes nothing');
select is(pg_temp.consumed(2, 'food'), '3000.00 real', 'and nothing changes in the consumed');
select is(
  (select string_agg(p.staff_value || ' ' || p.courtesy_value || ' ' || p.transfer_value, ' | ' order by p.is_total, p.item_group)
   from public.food_cost_period(pg_temp.company(), pg_temp.count_id(2)) p),
  '300.00 100.00 -80.00 | 0 50.00 80.00 | 300.00 150.00 0', 'each kind in its place');

-- The other way, taken out, and brought back.
select pg_temp.spent('to_kitchen', '2026-11-06', 30);
select is(pg_temp.sold(2, 'food') || ', ' || pg_temp.sold(2, 'beverage'), '2550.00 informed, 1000.00 informed', 'wine from the bar to the kitchen');
update public.stock_outflows set removed_at = '2000-01-01' where company_id = pg_temp.company() and kind = 'to_kitchen';
select is(pg_temp.sold(2, 'food'), '2520.00 informed', 'taken out');
select ok((select o.removed_at = now() from public.stock_outflows o where o.company_id = pg_temp.company() and o.kind = 'to_kitchen'), 'at the real time');
update public.stock_outflows set removed_at = null where company_id = pg_temp.company() and kind = 'to_kitchen';
select is(pg_temp.sold(2, 'food'), '2550.00 informed', 'and brought back');

-- ---------------------------------------------------------------------------
-- 13b and 13c. In money, and not the list of #73
-- ---------------------------------------------------------------------------

select pg_temp.new_case();
select pg_temp.bought('Leite');
select pg_temp.made('Molho', 1, '{"Leite": 1}');
select pg_temp.buy('Leite', '2026-10-25', 100, 400);
select pg_temp.count(1, '2026-11-01', '{"Leite": 10, "Molho": 20}');
select pg_temp.buy('Leite', '2026-11-05', 50, 300);
select pg_temp.count(2, '2026-11-08', '{"Leite": 10, "Molho": 20}');
select is(pg_temp.of_item(2, 'Leite'), '40.00 + 300.00 - 56.67 = 283.33 real', '13b. the milk');
select is(pg_temp.of_item(2, 'Molho'), '80.00 + 0.00 - 113.33 = -33.33 informed', '13b. the sauce is worth more now');
select is(pg_temp.consumed(2, 'total'), '250.00 informed', '13b. 120.00 + 300.00 − 170.00');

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
select pg_temp.picanha();
select is(pg_temp.of_item(3, 'Picanha'), '305.00 + 2800.00 - 207.00 = 2898.00 real', '13d. the invoice of the day of the count is in, the one of the day after is not');
select pg_temp.buy('Picanha', '2026-11-12', 10, 700);
select is(pg_temp.of_item(3, 'Picanha'), '305.00 + 3500.00 - 207.00 = 3598.00 real', '13c. an invoice entered after closing');
insert into public.stock_valuations (company_id, count_id) values (pg_temp.company(), pg_temp.count_id(3));
select is(pg_temp.of_item(3, 'Picanha'), '305.00 + 3500.00 - 207.55 = 3597.45 real', '13c. and after "Atualizar o valor"');

-- ---------------------------------------------------------------------------
-- 13e to 13g. A line in doubt
-- ---------------------------------------------------------------------------

create function pg_temp.doubt(quantity numeric, cost numeric, total numeric default null) returns void language plpgsql as $$
begin
  perform pg_temp.new_case();
  perform pg_temp.bought('Picanha');
  perform pg_temp.buy('Picanha', '2026-10-25', 5, 300);
  perform pg_temp.count(1, '2026-11-01', '{"Picanha": 5}');
  perform pg_temp.buy('Picanha', '2026-11-05', doubt.quantity, doubt.cost, doubt => true, total => doubt.total);
  perform pg_temp.count(2, '2026-11-08', '{"Picanha": 3}');
end;
$$;
select pg_temp.doubt(200, 1200);
select is(pg_temp.of_item(2, 'Picanha'), '300.00 + 1200.00 - 180.00 = 1320.00 simulated, in_doubt', '13e. 20 kg typed as 200 kg: the money of the invoice');
select pg_temp.doubt(20, 1560);
select is(pg_temp.of_item(2, 'Picanha'), '300.00 + 1560.00 - 180.00 = 1680.00 simulated, in_doubt', '13f. a real rise, with the question open');

create function pg_temp.rice(total numeric) returns void language plpgsql as $$
begin
  perform pg_temp.new_case();
  perform pg_temp.bought('Arroz');
  perform pg_temp.buy('Arroz', '2026-10-25', 10, 50);
  perform pg_temp.count(1, '2026-11-01', '{"Arroz": 10}');
  perform pg_temp.buy('Arroz', '2026-11-05', 10, 500, doubt => true, total => rice.total);
  perform pg_temp.count(2, '2026-11-08', '{"Arroz": 5}');
end;
$$;
select pg_temp.rice(50);
select is(pg_temp.of_item(2, 'Arroz'), '50.00 + 50.00 - 25.00 = 75.00 simulated, in_doubt', '13g. R$ 50.00 typed as R$ 500.00 does not add up: the average cost');

-- With no size, and with no average yet.
create function pg_temp.box_in_doubt(total numeric) returns void language plpgsql as $$
declare n bigint;
begin
  perform pg_temp.new_case();
  n := nextval('ids');
  perform pg_temp.bought('Leite');
  insert into public.item_packages (id, company_id, item_id, name, quantity, quantity_status)
  values (pg_temp.id('02aa', n), pg_temp.company(), pg_temp.item('Leite'), 'Caixa', null, 'missing');
  insert into public.supplier_items (id, company_id, supplier_id, item_id, package_id)
  values (pg_temp.id('04bb', n), pg_temp.company(), pg_temp.supplier(), pg_temp.item('Leite'), pg_temp.id('02aa', n));
  perform pg_temp.buy('Leite', '2026-10-25', 10, 40);
  perform pg_temp.count(1, '2026-11-01', '{"Leite": 10}');
  insert into public.purchases (id, company_id, supplier_id, invoice_date, total, state)
  values (pg_temp.id('05bb', n), pg_temp.company(), pg_temp.supplier(), '2026-11-05', box_in_doubt.total, 'to_check');
  insert into public.purchase_lines (company_id, purchase_id, supplier_id, position, supplier_item_id, quantity, value, in_doubt)
  values (pg_temp.company(), pg_temp.id('05bb', n), pg_temp.supplier(), 1, pg_temp.id('04bb', n), 2, 60, true);
  perform pg_temp.count(2, '2026-11-08', '{"Leite": 0}');
end;
$$;
select pg_temp.box_in_doubt(60);
select is(pg_temp.of_item(2, 'Leite'), '40.00 + 60.00 - 0.00 = 100.00 simulated, in_doubt', 'in doubt, in a box of unknown size: the money of the invoice');
select pg_temp.box_in_doubt(70);
select is(pg_temp.of_item(2, 'Leite'), '40.00 + ? - 0.00 = ? missing, purchase_size', 'and with an invoice that does not add up, no value');

select pg_temp.new_case();
select pg_temp.bought('Arroz');
select pg_temp.count(1, '2026-11-01', '{"Arroz": 0}');
select pg_temp.buy('Arroz', '2026-11-05', 10, 50, doubt => true);
select pg_temp.count(2, '2026-11-08', '{"Arroz": 0}');
select is(pg_temp.of_item(2, 'Arroz'), '0.00 + 50.00 - 0.00 = 50.00 simulated, in_doubt', 'in doubt, with no average yet: the money of the invoice');

-- ---------------------------------------------------------------------------
-- 13h to 13l. What is made with something of the other group
-- ---------------------------------------------------------------------------

-- 20 kg of lemon become 20 kg of juice in week 1, used in week 2.
create function pg_temp.lemons() returns void language plpgsql as $$
begin
  perform pg_temp.new_case();
  perform pg_temp.bought('Limão');
  perform pg_temp.bought('Hortelã');
  perform pg_temp.made('Suco', 1, '{"Limão": 1}', 'beverage');
  perform pg_temp.buy('Limão', '2026-10-25', 20, 100);
  perform pg_temp.buy('Hortelã', '2026-10-25', 2, 20);
  perform pg_temp.count(1, '2026-11-01', '{"Limão": 20, "Suco": 0, "Hortelã": 2}');
  perform pg_temp.count(2, '2026-11-08', '{"Limão": 0, "Suco": 20, "Hortelã": 1}');
  perform pg_temp.count(3, '2026-11-15', '{"Limão": 0, "Suco": 0, "Hortelã": 1}');
  perform pg_temp.confirm(2), pg_temp.confirm(3);
end;
$$;
select pg_temp.lemons();
select is(pg_temp.crossings(2), 'Limão > Suco to_bar certain missing', '13h. more juice at the end: lemon crossed for sure');
select is(pg_temp.sold(2, 'food') || ', ' || pg_temp.sold(2, 'beverage'), '110.00 simulated, -100.00 simulated', '13h. week 1, nothing entered (with R$ 10.00 of mint)');
select is(pg_temp.sold(2, 'total'), '10.00 informed', '13h. the total is right');
select pg_temp.took('to_bar', '2026-11-04', 'Hortelã', 1);
select is(pg_temp.crossings(2), 'Limão > Suco to_bar certain missing', '13l. mint does not answer for the lemon');
select is(pg_temp.sold(2, 'food'), '100.00 simulated', '13l. and food is still an estimate');
select pg_temp.took('to_bar', '2026-11-04', 'Limão', 20);
select is(pg_temp.crossings(2), 'Limão > Suco to_bar certain entered', '13h. the lemon was entered');
select is(pg_temp.sold(2, 'food') || ', ' || pg_temp.sold(2, 'beverage'), '0.00 real, 10.00 informed', '13h. week 1: the lemon goes to the bar, and is in the juice');

select is(pg_temp.crossings(3), 'Limão > Suco to_bar maybe missing', '13i. week 2: the juice was there, only a reminder');
select is(pg_temp.sold(3, 'food') || ', ' || pg_temp.sold(3, 'beverage'), '0.00 real, 100.00 informed', '13i. and the answer of the week ends it');

select pg_temp.lemons();
select pg_temp.spent('to_kitchen', '2026-11-04', 100);
select is(pg_temp.crossings(2), 'Limão > Suco to_bar certain missing', '13l. nor does a transfer the other way');
select pg_temp.spent('to_bar', '2026-11-09', 100);
select is(pg_temp.crossings(2), 'Limão > Suco to_bar certain missing', '13l. nor one of the next period');
select pg_temp.spent('to_bar', '2026-11-08', 100);
select is(pg_temp.crossings(2), 'Limão > Suco to_bar certain entered', '13l. one entered as a value does');

-- Syrup (beverage) of juice (beverage) of lemon (food).
create function pg_temp.syrup(juice_before numeric, juice_after numeric) returns void language plpgsql as $$
begin
  perform pg_temp.new_case();
  perform pg_temp.bought('Limão');
  perform pg_temp.made('Suco', 3, '{"Limão": 3}', 'beverage');
  perform pg_temp.made('Xarope', 3, '{"Suco": 1}', 'beverage');
  perform pg_temp.buy('Limão', '2026-10-25', 40, 200);
  perform pg_temp.count(1, '2026-11-01', jsonb_build_object('Limão', 20, 'Suco', juice_before, 'Xarope', 0));
  perform pg_temp.count(2, '2026-11-08', jsonb_build_object('Limão', 10, 'Suco', juice_after, 'Xarope', 6));
end;
$$;
select pg_temp.syrup(0, 0);
select is(pg_temp.crossings(2), 'Limão > Suco to_bar certain missing', '13j. all the juice became syrup: the lemon is still seen');
select pg_temp.syrup(2, 0);
select is(pg_temp.crossings(2), 'Limão > Suco to_bar maybe missing', '13j. 6 kg of syrup from the 2 kg of juice that were there: no lemon for sure');
select pg_temp.syrup(1, 0);
select is(pg_temp.crossings(2), 'Limão > Suco to_bar certain missing', '13j. with 1 kg of juice, another one was made');

-- The juice is registered in the week it is made for the first time.
select pg_temp.new_case();
select pg_temp.bought('Limão');
select pg_temp.buy('Limão', '2026-10-25', 20, 100);
select pg_temp.count(1, '2026-11-01', '{"Limão": 20}');
select pg_temp.made('Suco', 1, '{"Limão": 1}', 'beverage');
select pg_temp.count(2, '2026-11-08', '{"Limão": 0, "Suco": 20}');
select pg_temp.confirm(2);
select is(pg_temp.crossings(2), 'Limão > Suco to_bar certain missing', '13w. not in the opening count: it was made for sure');
select is(pg_temp.sold(2, 'food'), '100.00 simulated', '13w. so food is an estimate');
select pg_temp.stock(1, 'Suco', 0);
select is(pg_temp.crossings(2), 'Limão > Suco to_bar certain missing', '13w. "Não tinha" says the same');
select is(pg_temp.sold(2, 'food') || ', ' || pg_temp.sold(2, 'beverage'), '100.00 simulated, -100.00 simulated', '13w. and changes nothing in food');
select pg_temp.took('to_bar', '2026-11-04', 'Limão', 20);
select is(pg_temp.sold(2, 'food') || ', ' || pg_temp.sold(2, 'beverage'), '0.00 real, 0.00 informed', '13w. with the lemon entered, it is over');

-- The other way, and things that ask for nothing.
select pg_temp.new_case();
select pg_temp.bought('Vinho', 'beverage'), pg_temp.bought('Tomate'), pg_temp.bought('Carvão', 'other');
select pg_temp.made('Molho', 1, '{"Vinho": 0.2, "Tomate": 1, "Carvão": 0.1}');
select pg_temp.made('Caldo', 1, '{"Vinho": 0.2}');
select pg_temp.buy('Vinho', '2026-10-25', 10, 200), pg_temp.buy('Tomate', '2026-10-25', 10, 50), pg_temp.buy('Carvão', '2026-10-25', 10, 50);
select pg_temp.count(1, '2026-11-01', '{"Vinho": 10, "Tomate": 10, "Carvão": 10, "Molho": 0, "Caldo": 0}');
select pg_temp.count(2, '2026-11-08', '{"Vinho": 9, "Tomate": 5, "Carvão": 9, "Molho": 5, "Caldo": 0}');
select is(pg_temp.crossings(2), 'Vinho > Molho to_kitchen certain missing',
  '13v. wine in a sauce goes to the kitchen; not the tomato, the charcoal, nor what was never in the stock');

-- ---------------------------------------------------------------------------
-- 13m. The answer, when the period changes
-- ---------------------------------------------------------------------------

select pg_temp.new_case();
select pg_temp.bought('Arroz');
select pg_temp.buy('Arroz', '2026-10-25', 10, 50);
select pg_temp.count(1, '2026-11-01', '{"Arroz": 10}');
select pg_temp.count(3, '2026-11-15', '{"Arroz": 4}');
select pg_temp.count(2, '2026-11-08', '{"Arroz": 8}');
select pg_temp.confirm(3);
select is(pg_temp.sold(3, 'total'), '20.00 real', '13m. answered for November 8 to 15');
update public.stock_counts set cancelled_at = now() where id = pg_temp.count_id(2);
select is(pg_temp.sold(3, 'total'), '30.00 simulated', '13m. the count of November 8 is cancelled: the question comes back');
select lives_ok($$select pg_temp.confirm(3)$$, '13m. and is answered again, for November 1 to 15');
select is(pg_temp.sold(3, 'total'), '30.00 real', '13m. which is worth');
update public.stock_counts set cancelled_at = null where id = pg_temp.count_id(2);
select is(pg_temp.sold(3, 'total'), '20.00 simulated', '13m. with the count back, it is about other days');
select is(
  (select count(*) from public.stock_outflow_confirmations a where a.count_id = pg_temp.count_id(3) and a.undone_at is null),
  1::bigint, 'one answer, always');

select pg_temp.kitchen();
select pg_temp.confirm(2);
update public.stock_counts set count_date = '2026-11-09' where id = pg_temp.count_id(2);
select is(pg_temp.sold(2, 'total'), '4000.00 simulated', '13m. the count changes its day: the same');

select throws_ok($$select pg_temp.confirm(1)$$, '23514', null, 'the first count has no period to answer for');
insert into public.stock_counts (id, company_id, count_date) values (pg_temp.count_id(4), pg_temp.company(), '2026-11-20');
select throws_ok($$select pg_temp.confirm(4)$$, '23514', null, 'nor has an open one');
select is((select count(*) from public.food_cost_period(pg_temp.company(), pg_temp.count_id(4))), 0::bigint, 'an open count has no food cost');
select is((select count(*) from public.food_cost_period(pg_temp.company(), pg_temp.count_id(1))), 0::bigint, 'nor has the first one');
select is((select count(*) from public.food_cost_items(pg_temp.company(), pg_temp.count_id(1))), 0::bigint, 'and no items');

-- ---------------------------------------------------------------------------
-- 13n. Registered after the opening count
-- ---------------------------------------------------------------------------

select pg_temp.new_case();
select pg_temp.bought('Arroz');
select pg_temp.buy('Arroz', '2026-10-25', 10, 50);
select pg_temp.count(1, '2026-11-08', '{"Arroz": 10}');
select pg_temp.bought('Alho');
select pg_temp.buy('Alho', '2026-11-10', 2, 40);
select pg_temp.count(2, '2026-11-15', '{"Arroz": 4, "Alho": 1}');
select is(pg_temp.of_item(2, 'Alho'), '? + 40.00 - 20.00 = ? missing, not_counted', '13n. nobody said if there was garlic');
select is(
  (select i.in_opening || ' ' || i.in_closing from public.food_cost_items(pg_temp.company(), pg_temp.count_id(2)) i where i.item_id = pg_temp.item('Alho')),
  'false true', '13n. it has no line in the opening count');
select is(pg_temp.consumed(2, 'total'), '- missing', '13n. no total');
select is(
  (select p.known_value || ' without ' || p.no_value || ', from ' || p.opening_value
   from public.food_cost_period(pg_temp.company(), pg_temp.count_id(2)) p where p.is_total),
  '30.00 without 1, from 50.00', '13n. only what is known, and what the count showed');
select pg_temp.stock(1, 'Alho', 0);
select is(pg_temp.of_item(2, 'Alho'), '0.00 + 40.00 - 20.00 = 20.00 real', '13n. "Não tinha": a late zero');
select is(pg_temp.consumed(2, 'total'), '50.00 real', '13n. and the total is back');

-- ---------------------------------------------------------------------------
-- 13o to 13t. What is entered
-- ---------------------------------------------------------------------------

select pg_temp.new_case();
select pg_temp.bought('Limão'), pg_temp.bought('Arroz');
select pg_temp.buy('Limão', '2026-10-25', 40, 200), pg_temp.buy('Arroz', '2026-10-25', 400, 2000);
select pg_temp.count(1, '2026-11-01', '{"Limão": 40, "Arroz": 400}');
select pg_temp.count(2, '2026-11-08', '{"Limão": 20, "Arroz": 100}');
select pg_temp.confirm(2);
select pg_temp.took('staff_meal', '2026-11-04', 'Limão', 12);
select is(pg_temp.sold(2, 'food'), '1540.00 real', '13p. 12 kg at R$ 5.00: the status of the cost');
select pg_temp.took('courtesy', '2026-11-04', 'Limão', 9);
select is(
  (select string_agg(o.kind || ' ' || o.value || ' ' || o.status || ' ' || o.is_too_much, ' | ' order by o.kind)
   from public.food_cost_outflows(pg_temp.company(), pg_temp.count_id(2)) o),
  'staff_meal 60.00 simulated true | courtesy 45.00 simulated true', '13o. 21 kg entered, and 20 kg left the stock: both');
update public.stock_outflows set removed_at = now() where company_id = pg_temp.company();
select pg_temp.took('staff_meal', '2026-11-04', 'Limão', 20);
select is(pg_temp.sold(2, 'food'), '1500.00 real', '13o. all of it is fine');
update public.stock_outflows set removed_at = now() where company_id = pg_temp.company();
select pg_temp.took('staff_meal', '2026-11-04', 'Limão', 120);
select is(pg_temp.sold(2, 'food') || ', ' || pg_temp.sold(2, 'total'), '1000.00 simulated, 1000.00 simulated', '13o. 120 kg typed in place of 12 fits in the food, and is still seen');
update public.stock_outflows set removed_at = now() where company_id = pg_temp.company();
select pg_temp.spent('staff_meal', '2026-11-04', 1600.01, 'food');
select is(pg_temp.sold(2, 'total'), '-0.01 simulated', '13q. more entered than what left the stock');

-- The day of the count, and the day after.
update public.stock_outflows set removed_at = now() where company_id = pg_temp.company();
select pg_temp.spent('staff_meal', '2026-11-01', 1, 'food'), pg_temp.spent('staff_meal', '2026-11-02', 10, 'food'),
  pg_temp.spent('staff_meal', '2026-11-08', 100, 'food'), pg_temp.spent('staff_meal', '2026-11-09', 1000, 'food');
select is(pg_temp.sold(2, 'total'), '1490.00 informed', '13d. November 2 to 8, as the invoices');

-- With no cost: no value, and neither has the sold.
select pg_temp.new_case();
select pg_temp.bought('Arroz'), pg_temp.bought('Sal');
select pg_temp.buy('Arroz', '2026-10-25', 10, 50);
select pg_temp.count(1, '2026-11-01', '{"Arroz": 10, "Sal": 0}');
select pg_temp.count(2, '2026-11-08', '{"Arroz": 4, "Sal": 0}');
select pg_temp.confirm(2);
select pg_temp.took('to_bar', '2026-11-04', 'Sal', 1);
select is(pg_temp.consumed(2, 'food'), '30.00 real', '13p. what was consumed is known');
select is(pg_temp.sold(2, 'food'), '- missing', '13p. an ingredient with no cost: no sold');
select is(pg_temp.sold(2, 'total'), '30.00 real', '13p. a transfer leaves the total as it is');
select pg_temp.took('staff_meal', '2026-11-04', 'Sal', 1);
select is(pg_temp.sold(2, 'total'), '- missing', '13p. a staff meal does not');

-- The group of today.
select pg_temp.kitchen();
select pg_temp.confirm(2);
select pg_temp.took('to_bar', '2026-11-04', 'Arroz', 10);
select is(pg_temp.sold(2, 'food') || ', ' || pg_temp.sold(2, 'beverage'), '2900.00 real, 1100.00 real', 'a transfer of an ingredient');
update public.items set item_group = 'beverage' where id = pg_temp.item('Arroz');
select is(pg_temp.sold(2, 'beverage'), '4000.00 real', '13r. corrected to where it went: it moves nothing');
update public.items set item_group = null where id = pg_temp.item('Arroz');
select is(pg_temp.consumed(2, 'none') || ', ' || pg_temp.consumed(2, 'beverage') || ', ' || pg_temp.consumed(2, 'total'),
  '3000.00 real, 1000.00 simulated, 4000.00 simulated', '13s. with no group: a line of its own, and an estimate for the others');
select is(pg_temp.consumed(2, 'food'), '- missing', 'and no food at all is not zero');
update public.items set item_group = 'other' where id = pg_temp.item('Arroz');
select is(pg_temp.consumed(2, 'total') || ', ' || pg_temp.sold(2, 'total'), '1000.00 real, 1000.00 real', '13s. "Outra coisa" is out of everything');
select is(pg_temp.sold(2, 'beverage'), '1000.00 real', '13s. and so is what was entered of it');

-- ---------------------------------------------------------------------------
-- 13t. Bought, and not an ingredient
-- ---------------------------------------------------------------------------

select pg_temp.kitchen();
insert into public.purchases (id, company_id, supplier_id, invoice_date, total, freight, state)
values (pg_temp.id('05cc', 1), pg_temp.company(), pg_temp.supplier(), '2026-11-06', 210, 10, 'checked');
insert into public.purchase_lines (company_id, purchase_id, supplier_id, position, supplier_item_id, description, quantity, value)
select pg_temp.company(), pg_temp.id('05cc', 1), pg_temp.supplier(), 1, s.id, null, 12000, 120
from public.supplier_items s where s.item_id = pg_temp.item('Arroz');
insert into public.purchase_lines (company_id, purchase_id, supplier_id, position, description, value)
values (pg_temp.company(), pg_temp.id('05cc', 1), pg_temp.supplier(), 2, 'Tempero solto', 80);
select is(
  (select string_agg(distinct p.not_items_value::text, ', ') from public.food_cost_period(pg_temp.company(), pg_temp.count_id(2)) p),
  '84.00', '13t. R$ 80.00 and its part of the freight are said');
select is(pg_temp.consumed(2, 'food'), '3126.00 real', '13t. and are out of the food');

-- ---------------------------------------------------------------------------
-- 13u. Over three periods in a row, no money is lost
-- ---------------------------------------------------------------------------

select pg_temp.new_case();
select pg_temp.bought('Leite'), pg_temp.bought('Limão');
select pg_temp.made('Molho', 1, '{"Leite": 1.1}'), pg_temp.made('Suco', 0.7, '{"Limão": 1}', 'beverage');
select pg_temp.buy('Leite', '2026-10-20', 90, 371), pg_temp.buy('Limão', '2026-10-20', 30, 100);
select pg_temp.count(1, '2026-11-01', '{"Leite": 31, "Limão": 9, "Molho": 7, "Suco": 3}');
select pg_temp.buy('Leite', '2026-11-03', 47, 233), pg_temp.buy('Limão', '2026-11-04', 13, 71);
select pg_temp.count(2, '2026-11-08', '{"Leite": 17, "Limão": 5, "Molho": 11, "Suco": 8}');
select pg_temp.buy('Leite', '2026-11-10', 23, 97), pg_temp.buy('Limão', '2026-11-12', 19, 113);
select pg_temp.count(3, '2026-11-15', '{"Leite": 7, "Limão": 11, "Molho": 2, "Suco": 1}');
select pg_temp.buy('Leite', '2026-11-20', 61, 377);
select pg_temp.count(4, '2026-11-22', '{"Leite": 29, "Limão": 3, "Molho": 13, "Suco": 6}');
select is(
  (select sum(p.consumed_value) from generate_series(2, 4) n
   cross join lateral public.food_cost_period(pg_temp.company(), pg_temp.count_id(n)) p where p.is_total),
  (select t.value from public.stock_count_value_totals(pg_temp.company(), pg_temp.count_id(1)) t where t.is_total)
  + 891.00
  - (select t.value from public.stock_count_value_totals(pg_temp.company(), pg_temp.count_id(4)) t where t.is_total),
  '13u. consumed adds up to the first stock + all purchases − the last stock');

-- ---------------------------------------------------------------------------
-- What the tables refuse
-- ---------------------------------------------------------------------------

select pg_temp.kitchen();
select pg_temp.bought('Guardanapo', 'other', 'un'), pg_temp.bought('Pão', null);
select throws_ok($$select pg_temp.took('staff_meal', '2026-11-04', 'Pão', 1)$$, '23514', null, 'an ingredient with no group');
select throws_ok($$select pg_temp.took('staff_meal', '2026-11-04', 'Guardanapo', 1)$$, '23514', null, 'something that is not food nor beverage');
select throws_ok($$select pg_temp.took('to_bar', '2026-11-04', 'Cerveja', 1)$$, '23514', null, 'a beverage that goes to the bar');
select throws_ok($$select pg_temp.took('to_kitchen', '2026-11-04', 'Arroz', 1)$$, '23514', null, 'food that goes to the kitchen');
select throws_ok($$select pg_temp.took('staff_meal', '2026-11-04', 'Arroz', 0)$$, '23514', null, 'nothing of an ingredient');
select throws_ok($$select pg_temp.took('staff_meal', '2026-11-04', 'Arroz', 'NaN')$$, '23514', null, 'NaN');
select throws_ok($$select pg_temp.spent('staff_meal', '2026-11-04', 0, 'food')$$, '23514', null, 'a value of zero');
select throws_ok($$select pg_temp.spent('staff_meal', '2026-11-04', 10)$$, '23514', null, 'a staff meal with no group');
select throws_ok($$select pg_temp.spent('staff_meal', '2026-11-04', 10, 'other')$$, '23514', null, 'nor with "other"');
select throws_ok($$select pg_temp.spent('to_bar', '2026-11-04', 10, 'food')$$, '23514', null, 'a transfer with a group');
select throws_ok(
  $$insert into public.stock_outflows (company_id, kind, outflow_date) values (pg_temp.company(), 'to_bar', '2026-11-04')$$,
  '23514', null, 'no value and no ingredient');
select throws_ok(
  $$insert into public.stock_outflows (company_id, kind, outflow_date, value, item_id, base_unit, quantity)
    values (pg_temp.company(), 'to_bar', '2026-11-04', 10, pg_temp.item('Arroz'), 'g', 10)$$,
  '23514', null, 'both');
select throws_ok(
  $$insert into public.stock_outflows (company_id, kind, outflow_date, item_id, base_unit, quantity)
    values (pg_temp.company(), 'to_bar', '2026-11-04', pg_temp.item('Arroz'), 'ml', 10)$$,
  '23503', null, 'in another unit');
select throws_ok(
  $$insert into public.stock_outflows (company_id, kind, outflow_date, item_id, base_unit, quantity)
    values (pg_temp.id('00aa', currval('cases') - 1), 'to_bar', '2026-11-04', pg_temp.item('Arroz'), 'g', 10)$$,
  '23503', null, 'an ingredient of another company');
select throws_ok(
  $$insert into public.stock_outflow_confirmations (company_id, count_id)
    values (pg_temp.id('00aa', currval('cases') - 1), pg_temp.count_id(2))$$,
  '23514', null, 'a count of another company');
insert into public.items (id, company_id, name, kind, item_group, base_unit, loss_percent, loss_status)
values (pg_temp.id('01cc', 1), pg_temp.company(), 'Queijo', 'purchased', 'food', 'g', 0, 'informed');
select pg_temp.took('courtesy', '2026-11-04', 'Queijo', 1);
select throws_ok($$update public.items set base_unit = 'ml' where id = pg_temp.id('01cc', 1)$$, '23503', null, 'the unit of what was entered is locked');

-- ---------------------------------------------------------------------------
-- Who can and who cannot
-- ---------------------------------------------------------------------------

select is(
  (select count(*) from pg_proc p where p.pronamespace = 'public'::regnamespace
     and (p.proname like 'food\_cost\_%' or p.proname like 'stock\_outflow%') and (p.prosecdef
     or has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('service_role', p.oid, 'execute'))),
  0::bigint, 'no security definer, and nothing for anon or service_role');
select is(
  (select count(*) from information_schema.role_column_grants g
   where g.table_schema = 'public' and g.table_name in ('stock_outflows', 'stock_outflow_confirmations')
     and g.grantee in ('PUBLIC', 'anon', 'service_role')),
  0::bigint, 'no grant on the tables to anon or service_role');
select is(
  (select string_agg(g.table_name || '.' || g.column_name, ', ' order by g.table_name, g.column_name)
   from information_schema.role_column_grants g
   where g.table_schema = 'public' and g.table_name in ('stock_outflows', 'stock_outflow_confirmations')
     and g.grantee = 'authenticated' and g.privilege_type = 'UPDATE'),
  'stock_outflow_confirmations.undone_at, stock_outflows.removed_at', 'an entry is only taken out, and an answer only undone');
select is(
  (select count(*) from information_schema.role_column_grants g
   where g.table_schema = 'public' and g.table_name in ('stock_outflows', 'stock_outflow_confirmations')
     and g.grantee = 'authenticated' and g.privilege_type = 'INSERT'
     and g.column_name in ('created_at', 'created_by', 'removed_at', 'undone_at', 'opening_date', 'closing_date')),
  0::bigint, 'nobody says when, who, or which days');
select ok(
  not has_table_privilege('authenticated', 'public.stock_outflows', 'delete')
  and not has_table_privilege('authenticated', 'public.stock_outflow_confirmations', 'delete'), 'nobody deletes');

select pg_temp.kitchen();
select pg_temp.spent('staff_meal', '2026-11-03', 300, 'food');
select pg_temp.confirm(2);
create function pg_temp.reads() returns text language sql as $$
  select (select count(*) from public.stock_outflows where company_id = pg_temp.company()) || ' '
    || (select count(*) from public.stock_outflow_confirmations where company_id = pg_temp.company()) || ' '
    || (select count(*) from public.food_cost_period(pg_temp.company(), pg_temp.count_id(2))) || ' '
    || (select count(*) from public.food_cost_items(pg_temp.company(), pg_temp.count_id(2))) || ' '
    || (select count(*) from public.food_cost_outflows(pg_temp.company(), pg_temp.count_id(2))) || ' '
    || (select count(*) from public.food_cost_purchases(pg_temp.company(), pg_temp.count_id(2)));
$$;
-- How many rows were taken out, and how many answers undone.
create function pg_temp.takes_out() returns text language plpgsql as $$
declare a bigint; b bigint;
begin
  update public.stock_outflows set removed_at = now() where company_id = pg_temp.company() and removed_at is null;
  get diagnostics a = row_count;
  update public.stock_outflow_confirmations set undone_at = now() where company_id = pg_temp.company() and undone_at is null;
  get diagnostics b = row_count;
  return a || ' ' || b;
end;
$$;

set local role authenticated;
select pg_temp.sign_in(pg_temp.id('0011', 3));
select is(pg_temp.reads(), '1 1 3 2 1 2', 'the manager reads');
select throws_ok($$select pg_temp.spent('staff_meal', '2026-11-03', 1, 'food')$$, '42501', null, 'the manager enters nothing');
select is(pg_temp.takes_out(), '0 0', 'takes out nothing');
select throws_ok($$select pg_temp.confirm(2)$$, '42501', null, 'and answers nothing');
select pg_temp.sign_in(pg_temp.id('0011', 4));
select is(pg_temp.reads(), '1 1 3 2 1 2', 'the chef reads');
select throws_ok($$select pg_temp.took('to_bar', '2026-11-03', 'Arroz', 1)$$, '42501', null, 'the chef enters nothing');
select is(pg_temp.takes_out(), '0 0', 'takes out nothing');
select throws_ok($$select pg_temp.confirm(2)$$, '42501', null, 'and answers nothing');
select pg_temp.sign_in(pg_temp.id('0022', 1));
select is(pg_temp.reads(), '0 0 0 0 0 0', 'the owner of another company reads nothing');
select throws_ok($$select pg_temp.spent('staff_meal', '2026-11-03', 1, 'food')$$, '42501', null, 'enters nothing');
select is(pg_temp.takes_out(), '0 0', 'takes out nothing');
select throws_ok($$select pg_temp.confirm(2)$$, '23514', null, 'and answers nothing: there is no such period for them');
select pg_temp.sign_in(pg_temp.id('0033', 1));
select is(pg_temp.reads(), '0 0 0 0 0 0', 'nor does somebody with no company');
select throws_ok($$select pg_temp.spent('staff_meal', '2026-11-03', 1, 'food')$$, '42501', null, 'who enters nothing');

select pg_temp.sign_in(pg_temp.id('0011', 1));
select is(pg_temp.reads(), '1 1 3 2 1 2', 'the owner reads');
select is(pg_temp.takes_out(), '1 1', 'takes out, and undoes');
select lives_ok($$select pg_temp.confirm(2)$$, 'answers');
select pg_temp.sign_in(pg_temp.id('0011', 2));
select lives_ok($$select pg_temp.took('to_bar', '2026-11-03', 'Arroz', 1)$$, 'the admin enters');
select is(pg_temp.takes_out(), '1 1', 'takes out, and undoes');
select lives_ok($$select pg_temp.confirm(2)$$, 'and answers');
select is(
  (select o.created_by from public.stock_outflows o where o.company_id = pg_temp.company() and o.kind = 'to_bar'),
  pg_temp.id('0011', 2), 'with who did it');
-- The reply was lost, and the phone sends the same one again.
create function pg_temp.sends() returns void language sql as $$
  insert into public.stock_outflows (id, company_id, kind, outflow_date, item_group, value)
  values (pg_temp.id('0caa', 1), pg_temp.company(), 'staff_meal', '2026-11-03', 'food', 300);
$$;
select lives_ok($$select pg_temp.sends()$$, 'the phone says the id of an entry');
select throws_ok($$select pg_temp.sends()$$, '23505', null, 'the same one twice: refused');
select is(pg_temp.sold(2, 'total'), '3700.00 informed', 'and counted once');
select throws_ok($$update public.stock_outflows set value = 1$$, '42501', null, 'an entry never changes');
select throws_ok($$delete from public.stock_outflows$$, '42501', null, 'nor is deleted');

set local role anon;
select throws_ok($$select * from public.stock_outflows$$, '42501', null, 'anon: refused');
select throws_ok($$select * from public.stock_outflow_confirmations$$, '42501', null, 'anon: the answers refused');
select throws_ok($$select * from public.food_cost_period(null, null)$$, '42501', null, 'anon: the period refused');
reset role;

select * from finish();
rollback;
