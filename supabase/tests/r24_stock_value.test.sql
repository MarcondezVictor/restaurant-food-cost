-- R24: how the cost of a count is calculated, stock_count_values and
-- stock_count_value_totals, and the line that cost R$ 0.00 in last_purchases. The cases of section 10 of
-- docs/unit-cases.md and the ones of sections 4, 6 and 9 about the stock, by
-- number. Who can and who cannot is at the end.
begin;

select no_plan();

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
insert into public.suppliers (id, company_id, name) values
  ('7e570000-0000-0000-03aa-000000000001', '7e570000-0000-0000-00aa-000000000001', 'Atacado Exemplo');

-- ---------------------------------------------------------------------------
-- Writing in short. Items go by name; each case has its own.
-- ---------------------------------------------------------------------------

create function pg_temp.id(kind text, n bigint) returns uuid language sql as $$
  select ('7e570000-0000-0000-' || kind || '-' || lpad(n::text, 12, '0'))::uuid;
$$;
create function pg_temp.company() returns uuid language sql as $$ select pg_temp.id('00aa', 1); $$;
create temp sequence ids;
create function pg_temp.item(name text) returns uuid language sql as $$
  select i.id from public.items i where i.company_id = pg_temp.company() and i.name = item.name;
$$;

-- Bought loose, and in a "Caixa" whose size nobody knows.
create function pg_temp.bought(name text, unit text default 'ml', grp text default 'food')
returns void language plpgsql as $$
declare n bigint := nextval('ids');
begin
  insert into public.items (id, company_id, name, kind, item_group, base_unit, unit_size_status, loss_percent, loss_status)
  values (pg_temp.id('01aa', n), pg_temp.company(), bought.name, 'purchased', grp::public.item_group, unit::public.base_unit,
    case when unit = 'un' then 'missing' end::public.data_status, 0, 'informed');
  insert into public.item_packages (id, company_id, item_id, name, quantity, quantity_status)
  values (pg_temp.id('02aa', n), pg_temp.company(), pg_temp.id('01aa', n), 'Caixa', null, 'missing');
  insert into public.supplier_items (id, company_id, supplier_id, item_id, package_id, loose_unit) values
    (pg_temp.id('04aa', n), pg_temp.company(), pg_temp.id('03aa', 1), pg_temp.id('01aa', n), null, unit::public.base_unit),
    (pg_temp.id('14aa', n), pg_temp.company(), pg_temp.id('03aa', 1), pg_temp.id('01aa', n), pg_temp.id('02aa', n), null);
end;
$$;

-- An invoice with one line. `how`: to_check, doubt, box (the unknown size),
-- cancelled, or taken out.
create function pg_temp.buy(name text, day date, quantity numeric, cost numeric, how text default '')
returns void language plpgsql as $$
declare
  n bigint := nextval('ids');
  product text := right(pg_temp.item(buy.name)::text, 12);
begin
  insert into public.purchases (id, company_id, supplier_id, invoice_date, total, state, cancelled_at)
  values (pg_temp.id('05aa', n), pg_temp.company(), pg_temp.id('03aa', 1), day, greatest(cost, 0.01),
    case when how in ('to_check', 'doubt') then 'to_check' else 'checked' end::public.purchase_state,
    case when how = 'cancelled' then now() end);
  insert into public.purchase_lines (id, company_id, purchase_id, supplier_id, position, supplier_item_id, quantity, value, in_doubt, removed_at)
  values (pg_temp.id('06aa', n), pg_temp.company(), pg_temp.id('05aa', n), pg_temp.id('03aa', 1), 1,
    pg_temp.id(case when how = 'box' then '14aa' else '04aa' end, product::bigint), buy.quantity, cost, how = 'doubt',
    case when how = 'taken out' then now() end);
end;
$$;

-- Each case here changes the past on purpose. With its costs stored, a closed
-- count takes only adjustments (count_adjustments.test.sql), so they go first.
create function pg_temp.unseal() returns void language sql as $$
  delete from public.stock_valuations v where v.company_id = pg_temp.company();
$$;

-- What one item had in a count. Null: not counted. `box`: in the unknown size.
create function pg_temp.stock(count int, name text, quantity numeric, box boolean default false)
returns void language plpgsql as $$
declare n bigint := nextval('ids');
begin
  if public.stock_count_is_sealed(pg_temp.id('08aa', count)) then
    perform pg_temp.unseal();
  end if;
  insert into public.stock_count_lines (id, company_id, count_id, item_id)
  values (pg_temp.id('09aa', n), pg_temp.company(), pg_temp.id('08aa', count), pg_temp.item(stock.name));
  if stock.quantity is not null then
    insert into public.stock_count_amounts (company_id, line_id, item_id, package_id, quantity)
    values (pg_temp.company(), pg_temp.id('09aa', n), pg_temp.item(stock.name),
      case when box then (select p.id from public.item_packages p where p.item_id = pg_temp.item(stock.name) and p.name = 'Caixa') end,
      stock.quantity);
  end if;
end;
$$;

-- Made in the house. `lines`: {"name": quantity}, null when nobody knows it.
create function pg_temp.made(name text, yields numeric, lines jsonb, how text default 'informed', unit text default 'g')
returns void language plpgsql as $$
declare n bigint := nextval('ids');
begin
  insert into public.items (id, company_id, name, kind, item_group, base_unit, unit_size_status, loss_percent, loss_status)
  values (pg_temp.id('01aa', n), pg_temp.company(), made.name, 'prepared', 'food', unit::public.base_unit,
    case when unit = 'un' then 'missing' end::public.data_status, 0, 'informed');
  if lines is null then return; end if;
  insert into public.recipes (id, company_id, item_id, yield_quantity, yield_status, base_unit)
  values (pg_temp.id('0aaa', n), pg_temp.company(), pg_temp.id('01aa', n), yields,
    case when yields is null then 'missing' else how end::public.data_status,
    case when yields is not null then unit end::public.base_unit);
  insert into public.recipe_lines (company_id, recipe_id, item_id, base_unit, position, quantity, quantity_status)
  select pg_temp.company(), pg_temp.id('0aaa', n), i.id, i.base_unit, row_number() over (order by l.key),
    l.value::numeric, case when l.value is null then 'missing' else 'informed' end::public.data_status
  from jsonb_each_text(lines) as l join public.items i on i.id = pg_temp.item(l.key);
end;
$$;
create function pg_temp.piece(recipe text, ingredient text) returns void language sql as $$
  update public.recipe_lines l set before_cleaning = true, is_piece = true
  from public.recipes r where r.id = l.recipe_id and r.item_id = pg_temp.item(recipe) and l.item_id = pg_temp.item(ingredient);
$$;

-- The costs are stored when a count closes (#70, stored_costs.test.sql). Here
-- each case changes the past on purpose, so they are stored again, from the
-- oldest count to the newest, before they are read.
create function pg_temp.store() returns void language plpgsql as $$
declare closed uuid;
begin
  if current_user <> 'postgres' then return; end if;
  delete from public.stock_valuations v where v.company_id = pg_temp.company();
  for closed in select c.id from public.stock_counts c
    where c.company_id = pg_temp.company() and c.finished_at is not null and c.cancelled_at is null
    order by c.count_date
  loop
    insert into public.stock_valuations (company_id, count_id) values (pg_temp.company(), closed);
  end loop;
end;
$$;

-- "price status | value status | why: who". The price is per 1,000 (kg or L),
-- and of one for what is counted in units.
create function pg_temp.worth(count int, name text) returns text language sql as $$
  select pg_temp.store();
  select coalesce(round(v.unit_cost * case i.base_unit when 'un' then 1 else 1000 end, 2)::text, '-') || ' ' || v.unit_cost_status
    || ' | ' || coalesce(v.value::text, '-') || ' ' || v.value_status
    || coalesce(' | ' || v.reason || ': ' || (select w.name from public.items w where w.id = v.reason_item_id), '')
  from public.stock_count_values(pg_temp.company(), pg_temp.id('08aa', count)) v
  join public.items i on i.id = v.item_id
  where v.item_id = pg_temp.item(worth.name);
$$;
create function pg_temp.totals(count int) returns table (line text) language sql as $$
  select pg_temp.store();
  select case when is_total then 'total' else coalesce(item_group::text, 'none') end
    || ' ' || coalesce(value::text, '-') || ' ' || value_status || ' ' || known_value
    || ' of ' || items || ': ' || not_counted || ' ' || no_value || ' ' || estimated
  from public.stock_count_value_totals(pg_temp.company(), pg_temp.id('08aa', count))
  order by is_total, item_group;
$$;

-- Closed counts: 1 at the end of October, 2 in the middle of November, 3 at
-- the end of it, 4 at the end of December. 5 is cancelled and 6 is open.
insert into public.stock_counts (id, company_id, count_date, finished_at, cancelled_at) values
  (pg_temp.id('08aa', 1), pg_temp.company(), '2026-10-31', now(), null),
  (pg_temp.id('08aa', 2), pg_temp.company(), '2026-11-15', now(), null),
  (pg_temp.id('08aa', 3), pg_temp.company(), '2026-11-30', now(), null),
  (pg_temp.id('08aa', 4), pg_temp.company(), '2026-12-31', now(), null),
  (pg_temp.id('08aa', 5), pg_temp.company(), '2026-11-20', now(), now()),
  (pg_temp.id('08aa', 6), pg_temp.company(), '2027-01-05', null, null),
  (pg_temp.id('08aa', 7), pg_temp.company(), '2026-08-31', now(), null),
  (pg_temp.id('08aa', 8), pg_temp.company(), '2026-07-31', now(), null);

-- ---------------------------------------------------------------------------
-- 4, 6 and 9. The stock cases from before
-- ---------------------------------------------------------------------------

select pg_temp.bought('Leite'), pg_temp.bought('Manteiga', 'g'), pg_temp.bought('Farinha', 'g'),
  pg_temp.bought('Queijo', 'g'), pg_temp.bought('Cogumelo', 'g'), pg_temp.bought('Ovo', 'un'), pg_temp.bought('Açúcar', 'g');
update public.items set loss_percent = 10 where id = pg_temp.item('Cogumelo');
select pg_temp.buy('Leite', '2026-10-01', 60000, 246), pg_temp.buy('Leite', '2026-10-10', 20000, 90),
  pg_temp.buy('Manteiga', '2026-10-01', 1000, 42), pg_temp.buy('Farinha', '2026-10-01', 5000, 30),
  pg_temp.buy('Queijo', '2026-10-01', 1000, 54), pg_temp.buy('Cogumelo', '2026-10-01', 1000, 36),
  pg_temp.buy('Ovo', '2026-10-01', 360, 288), pg_temp.buy('Açúcar', '2026-10-01', 1000, 5.60);
select pg_temp.made('Molho branco', 7200, '{"Leite": 8000, "Manteiga": 600, "Farinha": 600}');
select pg_temp.made('Molho de queijo', 3000, '{"Molho branco": 3000, "Queijo": 500}', 'simulated');
select pg_temp.made('Molho de cogumelo', 2500, '{"Molho branco": 2000, "Cogumelo": 800}');
select pg_temp.stock(1, 'Molho branco', 8500), pg_temp.stock(1, 'Molho de queijo', 3000), pg_temp.stock(1, 'Molho de cogumelo', 2500),
  pg_temp.stock(1, 'Leite', 1000);

select is(pg_temp.worth(1, 'Leite'), '4.20 real | 4.20 real', '4a. the milk is at its average');
select is(pg_temp.worth(1, 'Molho branco'), '8.67 informed | 73.67 informed', '4a. count of a preparation');
select is(pg_temp.worth(1, 'Molho de queijo'), '17.67 simulated | 53.00 simulated | guess: Molho de queijo',
  '4c. preparation inside a preparation');
select is(pg_temp.worth(1, 'Molho de cogumelo'), '19.73 informed | 49.33 informed', '6k. the loss inside stays');

select pg_temp.made('Sem rendimento', null, '{"Leite": 8000, "Manteiga": 600, "Farinha": 600}');
select pg_temp.stock(1, 'Sem rendimento', 8500);
select is(pg_temp.worth(1, 'Sem rendimento'), '- missing | - missing | no_yield: Sem rendimento', '4b. yield unknown');

select pg_temp.bought('Leite caro');
select pg_temp.buy('Leite caro', '2026-10-01', 10000, 45);
select pg_temp.made('Pudim', 24, '{"Ovo": 12, "Leite caro": 4000, "Açúcar": 1500}', 'informed', 'un');
update public.items set loss_percent = 4, loss_status = 'simulated' where id = pg_temp.item('Pudim');
select pg_temp.stock(1, 'Pudim', 1);
select is(pg_temp.worth(1, 'Pudim'), '1.50 informed | 1.50 informed', '4d. its own loss is not used, nor its status');

select pg_temp.bought('Sem tamanho');
select pg_temp.buy('Sem tamanho', '2026-10-01', 60000, 246), pg_temp.buy('Sem tamanho', '2026-10-02', 2, 90, 'box'),
  pg_temp.buy('Sem tamanho', '2026-11-10', 1000, 5);
select pg_temp.stock(1, 'Sem tamanho', 1000), pg_temp.stock(3, 'Sem tamanho', 1000);
select is(pg_temp.worth(1, 'Sem tamanho'), '- missing | - missing | purchase_size: Sem tamanho',
  '6h. one purchase of unknown size: no average, and no later price in its place');
select is(pg_temp.worth(3, 'Sem tamanho'), '- missing | - missing | purchase_size: Sem tamanho', '6h. nor in the next count');

select pg_temp.bought('Nunca');
select pg_temp.stock(1, 'Nunca', 1000), pg_temp.stock(3, 'Nunca', 0);
select is(pg_temp.worth(1, 'Nunca'), '- missing | - missing | no_purchase: Nunca', '6i. never purchased');

select pg_temp.bought('Ovo com brinde', 'un'), pg_temp.bought('Só brinde', 'un');
select pg_temp.buy('Ovo com brinde', '2026-10-01', 360, 288), pg_temp.buy('Ovo com brinde', '2026-10-05', 60, 0),
  pg_temp.buy('Só brinde', '2026-10-05', 60, 0);
select pg_temp.stock(1, 'Ovo com brinde', 420), pg_temp.stock(1, 'Só brinde', 60);
select is(pg_temp.worth(1, 'Ovo com brinde'), '0.69 real | 288.00 real', '6j. free goods lower the average');
select is(pg_temp.worth(1, 'Só brinde'), '0.00 real | 0.00 real', '6l. only free goods');

select pg_temp.bought('Peça', 'g');
select pg_temp.buy('Peça', '2026-10-01', 20000, 800);
select pg_temp.made('Porção', 32, '{"Peça": 10000}', 'informed', 'un'), pg_temp.made('Porção de 8,5', 32, '{"Peça": 8500}', 'informed', 'un'),
  pg_temp.made('Moída', 1500, '{"Peça": 1500}');
select pg_temp.piece('Porção', 'Peça'), pg_temp.piece('Porção de 8,5', 'Peça'), pg_temp.piece('Moída', 'Peça');
update public.items set loss_percent = null, loss_status = 'missing' where id = pg_temp.item('Peça');
select pg_temp.stock(1, 'Peça', 10000), pg_temp.stock(1, 'Porção', 32), pg_temp.stock(1, 'Porção de 8,5', 32), pg_temp.stock(1, 'Moída', 1500);
select is(pg_temp.worth(1, 'Peça'), '40.00 real | 400.00 real', '9e. before cutting, with the loss unknown');
select is(pg_temp.worth(1, 'Porção'), '12.50 informed | 400.00 informed', '9e. after cutting');
select is(pg_temp.worth(1, 'Porção de 8,5'), '10.63 informed | 340.00 informed', '9i. the portions');
select is(pg_temp.worth(1, 'Moída'), '40.00 informed | 60.00 informed', '9i. and the mince');

-- ---------------------------------------------------------------------------
-- 10. Between two counts
-- ---------------------------------------------------------------------------

-- 100 L at R$ 4.00 in earlier months, and 20 L left at the end of October.
create function pg_temp.milk(name text, october numeric default 20000) returns void language sql as $$
  select pg_temp.bought(name);
  select pg_temp.buy(name, '2026-09-01', 100000, 400);
  select pg_temp.stock(1, name, october);
$$;

select pg_temp.milk('Leite A');
select pg_temp.buy('Leite A', '2026-11-10', 30000, 150);
select pg_temp.stock(3, 'Leite A', 10000);
select is(pg_temp.worth(1, 'Leite A'), '4.00 real | 80.00 real', '10a. the first count');
select is(pg_temp.worth(3, 'Leite A'), '4.60 real | 46.00 real', '10a. what was there and the purchases since');
select is(
  (select 80.00 + 150.00 - value = round(40000 * unit_cost, 2) from public.stock_count_values(pg_temp.company(), pg_temp.id('08aa', 3))
   where item_id = pg_temp.item('Leite A')),
  true, '10b. money and litres agree');

select pg_temp.milk('Leite C');
select pg_temp.buy('Leite C', '2026-11-10', 30000, 150);
select pg_temp.stock(2, 'Leite C', null), pg_temp.stock(3, 'Leite C', 10000);
select is(pg_temp.worth(2, 'Leite C'), '4.60 real | - missing | not_counted: Leite C', '10c. not counted');
select is(pg_temp.worth(3, 'Leite C'), '4.60 real | 46.00 real', '10c. the count before it is used');

select pg_temp.milk('Leite D');
select pg_temp.stock(3, 'Leite D', 10000);
select is(pg_temp.worth(3, 'Leite D'), '4.00 real | 40.00 real', '10d. no purchase in the period');

select pg_temp.milk('Leite E', 0);
select pg_temp.buy('Leite E', '2026-11-10', 30000, 150);
select pg_temp.stock(3, 'Leite E', 10000);
select is(pg_temp.worth(3, 'Leite E'), '5.00 real | 50.00 real', '10e. nothing left last time');

select pg_temp.bought('Leite F');
select pg_temp.buy('Leite F', '2026-11-10', 30000, 150);
select pg_temp.stock(1, 'Leite F', 20000), pg_temp.stock(3, 'Leite F', 10000), pg_temp.stock(4, 'Leite F', 0);
select is(pg_temp.worth(1, 'Leite F'), '5.00 simulated | 100.00 simulated | later_price: Leite F', '10f. the price of the first purchase after it');
select is(pg_temp.worth(3, 'Leite F'), '5.00 simulated | 50.00 simulated | later_price: Leite F', '10f. the estimate goes on');
select is(pg_temp.worth(4, 'Leite F'), '5.00 simulated | 0.00 real', '10f. "Acabou" is worth nothing, for sure');
select pg_temp.buy('Leite F', '2026-09-01', 20000, 80);
select is(pg_temp.worth(1, 'Leite F'), '4.00 real | 80.00 real', '10g. an older invoice is entered');
select is(pg_temp.worth(3, 'Leite F'), '4.60 real | 46.00 real', '10g. and it corrects the next count too');

select is(pg_temp.worth(1, 'Nunca'), '- missing | - missing | no_purchase: Nunca', '10h. never purchased');
select is(pg_temp.worth(3, 'Nunca'), '- missing | 0.00 real', '10i. "Acabou", never purchased');

select pg_temp.milk('Leite J');
select pg_temp.buy('Leite J', '2026-11-10', 30000, 150), pg_temp.buy('Leite J', '2026-11-12', 30000, 1500, 'doubt');
select pg_temp.stock(3, 'Leite J', 10000);
select is(pg_temp.worth(3, 'Leite J'), '4.60 simulated | 46.00 simulated | in_doubt: Leite J', '10j. a line in doubt is left out, and says so');
select pg_temp.bought('Só dúvida');
select pg_temp.buy('Só dúvida', '2026-10-01', 30000, 150, 'doubt');
select pg_temp.stock(1, 'Só dúvida', 1000);
select is(pg_temp.worth(1, 'Só dúvida'), '- missing | - missing | in_doubt: Só dúvida', '10j. the only purchase: the doubt, and not "never bought"');

select pg_temp.made('Molho de novembro', 7200, '{"Leite A": 8000, "Manteiga": 600, "Farinha": 600}');
select pg_temp.stock(3, 'Molho de novembro', 8500);
select is(pg_temp.worth(3, 'Molho de novembro'), '9.11 informed | 77.44 informed', '10k. a preparation at the average of the day');

select pg_temp.milk('Leite L');
select pg_temp.buy('Leite L', '2026-11-30', 30000, 150), pg_temp.buy('Leite L', '2026-12-01', 30000, 300),
  pg_temp.buy('Leite L', '2026-10-31', 100000, 400);
select pg_temp.stock(3, 'Leite L', 10000);
select is(pg_temp.worth(3, 'Leite L'), '4.60 real | 46.00 real', '10l. the day of the count is in it, the next one is not');

-- 10m. A discount of almost the whole invoice. The line of milk takes it all.
select pg_temp.bought('Leite M');
select pg_temp.buy('Leite M', '2026-11-01', 100000, 400);
insert into public.purchases (id, company_id, supplier_id, invoice_date, total, discount, state)
values (pg_temp.id('05aa', 900001), pg_temp.company(), pg_temp.id('03aa', 1), '2026-11-10', 0.01, 100, 'checked');
insert into public.purchase_lines (company_id, purchase_id, supplier_id, position, supplier_item_id, description, quantity, value)
select pg_temp.company(), pg_temp.id('05aa', 900001), pg_temp.id('03aa', 1), 1, s.id, null, 10000, 0.01
from public.supplier_items s where s.item_id = pg_temp.item('Leite M') and s.loose_unit is not null
union all
select pg_temp.company(), pg_temp.id('05aa', 900001), pg_temp.id('03aa', 1), 2, null, 'Detergente', null, 100.00;
select is(
  (select string_agg(c.cost_total::text, ' ' order by c.net_total) from public.purchase_line_costs c where c.purchase_id = pg_temp.id('05aa', 900001)),
  '0.00 0.01', '10m. the milk had a price and cost nothing');
select is(
  (select string_agg(invoice_date || ' ' || cost_total, ',') from public.last_purchases(pg_temp.company(), array[pg_temp.item('Leite M')])),
  '2026-11-01 400.00', '10m. the price from before stays');
select pg_temp.stock(3, 'Leite M', 110000);
select is(pg_temp.worth(3, 'Leite M'), '3.64 real | 400.00 real', '10m. in the average it is free goods');

-- More on the shelf than could be there: an invoice is missing.
select pg_temp.milk('Sobra de 1', 1000), pg_temp.milk('Sobra de 0', 0), pg_temp.milk('Sobra justa', 1000);
select pg_temp.buy('Sobra justa', '2026-11-10', 29000, 116);
select pg_temp.stock(3, 'Sobra de 1', 30000), pg_temp.stock(3, 'Sobra de 0', 30000), pg_temp.stock(3, 'Sobra justa', 30000),
  pg_temp.stock(4, 'Sobra de 1', 10000);
select is(pg_temp.worth(3, 'Sobra de 1'), '4.00 simulated | 120.00 simulated | more_than_bought: Sobra de 1', '10n. 1 L before, 30 L now');
select is(pg_temp.worth(3, 'Sobra de 0'), '4.00 simulated | 120.00 simulated | more_than_bought: Sobra de 0', '10n. nothing before, 30 L now');
select is(pg_temp.worth(3, 'Sobra justa'), '4.00 real | 120.00 real', '10n. exactly what could be there');
select is(pg_temp.worth(4, 'Sobra de 1'), '4.00 simulated | 40.00 simulated | more_than_bought: Sobra de 1', '10n. it goes on to the next count');

-- 10q. The same in the first count, where most invoices are missing.
select pg_temp.bought('Uma nota só'), pg_temp.bought('Uma nota justa');
select pg_temp.buy('Uma nota só', '2026-10-01', 10000, 40), pg_temp.buy('Uma nota justa', '2026-10-01', 10000, 40);
select pg_temp.stock(1, 'Uma nota só', 100000), pg_temp.stock(1, 'Uma nota justa', 10000);
select is(pg_temp.worth(1, 'Uma nota só'), '4.00 simulated | 400.00 simulated | more_than_bought: Uma nota só', '10q. first count: 100 L found, 10 L bought');
select is(pg_temp.worth(1, 'Uma nota justa'), '4.00 real | 40.00 real', '10q. first count: exactly what was bought');

-- 10r. Free goods give no price to what came with no invoice.
select pg_temp.bought('Brinde antes'), pg_temp.bought('Brinde e nada'), pg_temp.bought('Brinde no meio'), pg_temp.milk('Brinde com preço', 0);
select pg_temp.buy('Brinde antes', '2026-10-01', 6000, 0), pg_temp.buy('Brinde antes', '2026-11-10', 30000, 150),
  pg_temp.buy('Brinde e nada', '2026-10-01', 6000, 0),
  pg_temp.buy('Brinde no meio', '2026-10-01', 6000, 0), pg_temp.buy('Brinde no meio', '2026-12-10', 30000, 150),
  pg_temp.buy('Brinde com preço', '2026-11-10', 6000, 0);
select pg_temp.stock(1, 'Brinde antes', 20000), pg_temp.stock(3, 'Brinde antes', 10000), pg_temp.stock(1, 'Brinde e nada', 20000),
  pg_temp.stock(1, 'Brinde no meio', 0), pg_temp.stock(3, 'Brinde no meio', 30000), pg_temp.stock(3, 'Brinde com preço', 30000);
select is(pg_temp.worth(1, 'Brinde antes'), '5.00 simulated | 100.00 simulated | later_price: Brinde antes', '10r. first count: the later price, not R$ 0.00');
select is(pg_temp.worth(3, 'Brinde antes'), '5.00 simulated | 50.00 simulated | later_price: Brinde antes', '10r. and the next count starts from it');
select is(pg_temp.worth(1, 'Brinde e nada'), '- missing | - missing | no_purchase: Brinde e nada', '10r. with no price at all: missing, not R$ 0.00');
select is(pg_temp.worth(3, 'Brinde no meio'), '5.00 simulated | 150.00 simulated | later_price: Brinde no meio', '10r. the same in a later count');
select is(pg_temp.worth(3, 'Brinde com preço'), '4.00 simulated | 120.00 simulated | more_than_bought: Brinde com preço', '10r. a last known cost comes before the later price');

-- The first later price skips what says nothing about the price.
select pg_temp.bought('Depois');
select pg_temp.buy('Depois', '2026-11-02', 6000, 0), pg_temp.buy('Depois', '2026-11-03', 1000, 99, 'doubt'),
  pg_temp.buy('Depois', '2026-11-10', 30000, 150);
select pg_temp.stock(1, 'Depois', 20000);
select is(pg_temp.worth(1, 'Depois'), '5.00 simulated | 100.00 simulated | later_price: Depois', '10o. free goods and a doubt are skipped');
select pg_temp.buy('Depois', '2026-11-10', 10000, 70), pg_temp.buy('Depois', '2026-11-20', 10000, 900);
select is(pg_temp.worth(1, 'Depois'), '5.50 simulated | 110.00 simulated | later_price: Depois', '10o. two on that day are averaged');

-- All the milk became sauce: its last cost is right, and has its invoice.
select pg_temp.milk('Leite que acabou', 0);
select pg_temp.made('Molho no freezer', 8000, '{"Leite que acabou": 8000}');
select pg_temp.stock(3, 'Leite que acabou', 0), pg_temp.stock(3, 'Molho no freezer', 1000);
select is(pg_temp.worth(3, 'Molho no freezer'), '4.00 informed | 4.00 informed', '10p. an ingredient that ran out is no estimate');

-- The estimate ends when the item runs out.
select pg_temp.bought('Renovado');
select pg_temp.buy('Renovado', '2026-11-10', 30000, 150), pg_temp.buy('Renovado', '2026-12-10', 10000, 60);
select pg_temp.stock(1, 'Renovado', 1000), pg_temp.stock(3, 'Renovado', 0), pg_temp.stock(4, 'Renovado', 5000);
select is(pg_temp.worth(4, 'Renovado'), '6.00 real | 30.00 real', 'the estimate ends when the item runs out');

-- An invoice "para conferir", and what is not there any more.
select pg_temp.milk('Leite conferir'), pg_temp.milk('Leite cancelado');
select pg_temp.buy('Leite conferir', '2026-11-10', 30000, 150, 'to_check'),
  pg_temp.buy('Leite cancelado', '2026-11-10', 30000, 150, 'cancelled'), pg_temp.buy('Leite cancelado', '2026-11-11', 30000, 150, 'taken out');
select pg_temp.stock(3, 'Leite conferir', 10000), pg_temp.stock(3, 'Leite cancelado', 10000), pg_temp.stock(5, 'Leite cancelado', 1);
select is(pg_temp.worth(3, 'Leite conferir'), '4.60 informed | 46.00 informed', 'to check: informed');
select is(pg_temp.worth(3, 'Leite cancelado'), '4.00 real | 40.00 real', 'a cancelled invoice, a line taken out and a cancelled count are not used');

-- How much was there is a guess: it matters only when mixed with purchases.
select pg_temp.bought('Chute'), pg_temp.bought('Chute parado');
select pg_temp.buy('Chute', '2026-09-01', 100000, 400), pg_temp.buy('Chute', '2026-12-10', 10000, 60),
  pg_temp.buy('Chute parado', '2026-09-01', 100000, 400);
update public.item_packages set quantity = 10000, quantity_status = 'simulated'
where item_id in (pg_temp.item('Chute'), pg_temp.item('Chute parado'));
select pg_temp.stock(1, 'Chute', 2, true), pg_temp.stock(4, 'Chute', 1000),
  pg_temp.stock(1, 'Chute parado', 2, true), pg_temp.stock(4, 'Chute parado', 1000);
select is(pg_temp.worth(1, 'Chute'), '4.00 real | 80.00 simulated | guess: Chute', 'a guessed package makes the value an estimate, not the cost');
select is(pg_temp.worth(4, 'Chute parado'), '4.00 real | 4.00 real', 'with no purchase since, the guess is not used');
select is(pg_temp.worth(4, 'Chute'), '4.67 simulated | 4.67 simulated | guess: Chute', 'mixed with a purchase, it is');

-- ---------------------------------------------------------------------------
-- Why there is no value, and who has the answer
-- ---------------------------------------------------------------------------

select pg_temp.bought('Azeite');
select pg_temp.buy('Azeite', '2026-10-01', 1000, 40);
select pg_temp.stock(1, 'Azeite', 2, true);
select is(pg_temp.worth(1, 'Azeite'), '40.00 real | - missing | count_size: Azeite', 'counted in a package of unknown size');

-- Two recipes below. The branch is never lost: it would be a smaller cost that
-- looks complete.
select pg_temp.made('Dentro', 1000, '{"Leite": 500, "Sem tamanho": 500}');
select pg_temp.made('No meio', 1000, '{"Leite": 500, "Dentro": 500}');
select pg_temp.made('Por fora', 1000, '{"Leite": 500, "No meio": 500}');
select pg_temp.stock(1, 'Por fora', 1000);
select is(pg_temp.worth(1, 'Por fora'), '- missing | - missing | purchase_size: Sem tamanho', 'the item to answer is two recipes below');

select pg_temp.made('Sem receita', null, null), pg_temp.made('Receita vazia', 1000, '{}');
select pg_temp.made('Com sem receita', 1000, '{"Leite": 500, "Sem receita": 500}'), pg_temp.made('Com receita vazia', 1000, '{"Leite": 500, "Receita vazia": 500}');
select pg_temp.made('Sem quantidade', 1000, '{"Leite": 500, "Farinha": null}');
select pg_temp.made('Com sem quantidade', 1000, '{"Leite": 500, "Sem quantidade": 500}');
select pg_temp.stock(1, 'Com sem receita', 1000), pg_temp.stock(1, 'Com receita vazia', 1000), pg_temp.stock(1, 'Com sem quantidade', 1000);
select is(pg_temp.worth(1, 'Com sem receita'), '- missing | - missing | no_recipe: Sem receita', 'an inner preparation with no recipe');
select is(pg_temp.worth(1, 'Com receita vazia'), '- missing | - missing | no_recipe: Receita vazia', 'or with nothing in it');
select is(pg_temp.worth(1, 'Com sem quantidade'), '- missing | - missing | recipe_quantity: Sem quantidade', 'or with a quantity nobody knows');

select pg_temp.bought('Cebola', 'g');
select pg_temp.buy('Cebola', '2026-10-01', 1000, 5);
update public.items set loss_percent = null, loss_status = 'missing' where id = pg_temp.item('Cebola');
select pg_temp.made('Refogado', 1000, '{"Cebola": 1000}');
select pg_temp.stock(1, 'Refogado', 1000);
select is(pg_temp.worth(1, 'Refogado'), '- missing | - missing | loss: Cebola', 'the loss of an ingredient');
update public.items set loss_percent = 20, loss_status = 'simulated' where id = pg_temp.item('Cebola');
select is(pg_temp.worth(1, 'Refogado'), '6.25 simulated | 6.25 simulated | guess: Cebola', 'a guessed loss');

-- The yield in ladles: 100 of them.
select pg_temp.made('Em conchas', 100, '{"Leite": 8000}');
insert into public.item_packages (id, company_id, item_id, name, quantity, quantity_status)
values (pg_temp.id('12aa', 1), pg_temp.company(), pg_temp.item('Em conchas'), 'Concha', null, 'missing'),
  (pg_temp.id('12aa', 2), pg_temp.company(), pg_temp.item('Em conchas'), 'Dúzia', 12, 'real');
update public.item_packages set of_package_id = pg_temp.id('12aa', 1) where id = pg_temp.id('12aa', 2);
update public.recipes set yield_package_id = pg_temp.id('12aa', 1) where item_id = pg_temp.item('Em conchas');
select pg_temp.stock(1, 'Em conchas', 1000);
select is(pg_temp.worth(1, 'Em conchas'), '- missing | - missing | yield_size: Em conchas', 'a ladle nobody weighed');
update public.item_packages set quantity = 80, quantity_status = 'simulated' where id = pg_temp.id('12aa', 1);
select is(pg_temp.worth(1, 'Em conchas'), '4.20 simulated | 4.20 simulated | guess: Em conchas', 'a guessed ladle: 33.60 ÷ 8 kg');
update public.item_packages set quantity_status = 'real' where id = pg_temp.id('12aa', 1);
update public.recipes set yield_quantity = 10, yield_package_id = pg_temp.id('12aa', 2) where item_id = pg_temp.item('Em conchas');
select is(pg_temp.worth(1, 'Em conchas'), '3.50 informed | 3.50 informed', 'a package inside another: 33.60 ÷ 9.6 kg');

select is(
  (select count(*) from public.stock_counts k, lateral public.stock_count_values(k.company_id, k.id) v
   where (v.reason is null) <> (v.reason_item_id is null)
     or (v.reason is null and v.value_status in ('simulated', 'missing'))
     or (v.value is null) <> (v.value_status = 'missing')
     or (v.unit_cost is null) <> (v.unit_cost_status = 'missing')),
  0::bigint, 'every estimate and every gap has a reason and an item');

-- ---------------------------------------------------------------------------
-- Totals
-- ---------------------------------------------------------------------------

select pg_temp.bought('Arroz', 'g'), pg_temp.bought('Feijão', 'g'), pg_temp.bought('Cerveja', 'un', 'beverage'),
  pg_temp.bought('Guardanapo', 'un', 'other'), pg_temp.bought('Pão', 'un', null);
select pg_temp.buy('Arroz', '2026-08-01', 3000, 10), pg_temp.buy('Feijão', '2026-08-01', 3000, 10), pg_temp.buy('Cerveja', '2026-08-01', 24, 96),
  pg_temp.buy('Guardanapo', '2026-08-01', 100, 5), pg_temp.buy('Pão', '2026-08-01', 10, 8);
select pg_temp.stock(7, 'Arroz', 1000), pg_temp.stock(7, 'Feijão', 1000), pg_temp.stock(7, 'Cerveja', 12),
  pg_temp.stock(7, 'Guardanapo', 100), pg_temp.stock(7, 'Pão', 0);
select results_eq('select * from pg_temp.totals(7)',
  $$values ('food 6.66 real 6.66 of 2: 0 0 0'), ('beverage 48.00 real 48.00 of 1: 0 0 0'), ('other 5.00 real 5.00 of 1: 0 0 0'),
    ('none 0.00 real 0.00 of 1: 0 0 0'), ('total 59.66 real 59.66 of 5: 0 0 0')$$,
  'the total is the sum of what the list shows');

select pg_temp.unseal();
update public.stock_count_amounts set quantity = 5 where item_id = pg_temp.item('Pão');
select results_eq('select * from pg_temp.totals(7)',
  $$values ('food 6.66 simulated 6.66 of 2: 0 0 0'), ('beverage 48.00 simulated 48.00 of 1: 0 0 0'), ('other 5.00 real 5.00 of 1: 0 0 0'),
    ('none 4.00 real 4.00 of 1: 0 0 0'), ('total 63.66 real 63.66 of 5: 0 0 0')$$,
  'something with no group: food and beverage are not certain, the total is');

update public.purchases p set cancelled_at = now() from public.purchase_lines l
join public.supplier_items s on s.id = l.supplier_item_id where l.purchase_id = p.id and s.item_id = pg_temp.item('Pão');
select results_eq('select * from pg_temp.totals(7) where line ~ ''^(food|none|total)''',
  $$values ('food 6.66 simulated 6.66 of 2: 0 0 0'), ('none - missing 0 of 1: 0 1 0'), ('total - missing 59.66 of 5: 0 1 0')$$,
  'nor are they when it has no value');

select pg_temp.unseal();
update public.stock_count_amounts set quantity = null where item_id = pg_temp.item('Feijão');
select results_eq('select * from pg_temp.totals(7) where line ~ ''^(food|total)''',
  $$values ('food - missing 3.33 of 2: 1 0 0'), ('total - missing 56.33 of 5: 1 1 0')$$,
  'not counted and no price: no total, and the sum of the rest apart');

update public.items set item_group = 'beverage' where id = pg_temp.item('Arroz');
select is((select line from pg_temp.totals(7) where line ~ '^beverage'), 'beverage 51.33 simulated 51.33 of 2: 0 0 0',
  'the group is the one of today');

-- More items than the API returns in one list.
insert into public.items (id, company_id, name, kind, item_group, base_unit, loss_percent, loss_status)
select pg_temp.id('21aa', g), pg_temp.company(), 'Item ' || g, 'purchased', 'food', 'g', 0, 'informed' from generate_series(1, 1200) g;
insert into public.supplier_items (id, company_id, supplier_id, item_id, loose_unit)
select pg_temp.id('24aa', g), pg_temp.company(), pg_temp.id('03aa', 1), pg_temp.id('21aa', g), 'g' from generate_series(1, 1200) g;
insert into public.purchases (id, company_id, supplier_id, invoice_date, total, state)
values (pg_temp.id('25aa', 1), pg_temp.company(), pg_temp.id('03aa', 1), '2026-07-01', 1212, 'checked');
insert into public.purchase_lines (company_id, purchase_id, supplier_id, position, supplier_item_id, quantity, value)
select pg_temp.company(), pg_temp.id('25aa', 1), pg_temp.id('03aa', 1), g, pg_temp.id('24aa', g), 100, 1.01 from generate_series(1, 1200) g;
select pg_temp.unseal();
insert into public.stock_count_lines (id, company_id, count_id, item_id)
select pg_temp.id('29aa', g), pg_temp.company(), pg_temp.id('08aa', 8), pg_temp.id('21aa', g) from generate_series(1, 1200) g;
insert into public.stock_count_amounts (company_id, line_id, item_id, quantity)
select pg_temp.company(), pg_temp.id('29aa', g), pg_temp.id('21aa', g), 100 from generate_series(1, 1200) g;
select is((select line from pg_temp.totals(8) where line ~ '^total'), 'total 1212.00 real 1212.00 of 1200: 0 0 0', '1,200 items add up');

-- ---------------------------------------------------------------------------
-- Which counts, and who reads them
-- ---------------------------------------------------------------------------

select pg_temp.stock(6, 'Leite A', 1000);
create function pg_temp.reads(count int) returns text language sql as $$
  select (select count(*) from public.stock_count_kept(pg_temp.id('08aa', count)))::int
    || ' ' || (select count(*) from public.stock_count_values(pg_temp.company(), pg_temp.id('08aa', count)))
    || ' ' || (select count(*) from public.stock_count_value_totals(pg_temp.company(), pg_temp.id('08aa', count)));
$$;
select is(pg_temp.reads(6), '0 0 0', 'an open count has no value');
select is(pg_temp.reads(5), '0 0 0', 'nor has a cancelled one');
select is(pg_temp.reads(99), '0 0 0', 'nor one that does not exist');
select is(
  (select count(*) from public.stock_count_values(pg_temp.id('00bb', 1), pg_temp.id('08aa', 7))), 0::bigint,
  'nor with the id of another company');

create function pg_temp.sign_in(user_id text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', user_id, 'role', 'authenticated')::text, true);
$$;
select is(
  (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname like 'stock_count_%'
     and proname in ('stock_count_values', 'stock_count_value_totals') and not prosecdef),
  2::bigint, 'both read with the rights of the person');

set local role authenticated;
select pg_temp.sign_in('7e570000-0000-0000-0011-000000000001');
select is(pg_temp.reads(7), '5 5 5', 'the owner reads it');
select is(pg_temp.worth(3, 'Leite A'), '4.60 real | 46.00 real', 'with the same numbers');
select pg_temp.sign_in('7e570000-0000-0000-0011-000000000002');
select is(pg_temp.reads(7), '5 5 5', 'admin of the company reads it');
select pg_temp.sign_in('7e570000-0000-0000-0011-000000000003');
select is(pg_temp.reads(7), '5 5 5', 'manager of the company reads it');
select pg_temp.sign_in('7e570000-0000-0000-0011-000000000004');
select is(pg_temp.reads(7), '5 5 5', 'chef of the company reads it');
select pg_temp.sign_in('7e570000-0000-0000-0022-000000000001');
select is(pg_temp.reads(7), '0 0 0', 'the owner of another company reads nothing');
select pg_temp.sign_in('7e570000-0000-0000-0033-000000000001');
select is(pg_temp.reads(7), '0 0 0', 'nor somebody with no company');

set local role anon;
select throws_ok($$select * from public.stock_count_values(null, null)$$, '42501', null, 'anon: values refused');
select throws_ok($$select * from public.stock_count_value_totals(null, null)$$, '42501', null, 'anon: totals refused');
reset role;
set local role service_role;
select throws_ok($$select * from public.stock_count_value_totals(null, null)$$, '42501', null, 'service_role: refused');
reset role;

select * from finish();
rollback;
