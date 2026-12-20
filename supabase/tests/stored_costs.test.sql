-- #70: a closed count keeps its costs. The cases of section 11 of
-- docs/unit-cases.md by number, until when a count can go away, and who can
-- and who cannot. How a cost is calculated is in r24_stock_value.test.sql.
begin;

select no_plan();

-- What is stored at the end of a transaction is stored here at each statement.
set constraints public.stock_count_amounts_store_costs, public.stock_count_lines_store_costs immediate;

insert into auth.users (id, email, email_confirmed_at, aud, role) values
  ('7e570000-0000-0000-0011-000000000001', 'pgtap-owner@restaurante-x.test', now(), 'authenticated', 'authenticated'),
  ('7e570000-0000-0000-0011-000000000002', 'pgtap-admin@restaurante-x.test', now(), 'authenticated', 'authenticated'),
  ('7e570000-0000-0000-0011-000000000003', 'pgtap-manager@restaurante-x.test', now(), 'authenticated', 'authenticated'),
  ('7e570000-0000-0000-0011-000000000004', 'pgtap-chef@restaurante-x.test', now(), 'authenticated', 'authenticated'),
  ('7e570000-0000-0000-0022-000000000001', 'pgtap-owner@restaurante-y.test', now(), 'authenticated', 'authenticated'),
  ('7e570000-0000-0000-0033-000000000001', 'pgtap-outsider@restaurante-x.test', now(), 'authenticated', 'authenticated');

-- ---------------------------------------------------------------------------
-- Writing in short. Each case has its own company, so it has its own counts.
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

-- In ml, bought loose. "Caixa" has no known size.
create function pg_temp.bought(name text) returns void language plpgsql as $$
declare n bigint := nextval('ids');
begin
  insert into public.items (id, company_id, name, kind, item_group, base_unit, loss_percent, loss_status)
  values (pg_temp.id('01aa', n), pg_temp.company(), bought.name, 'purchased', 'food', 'ml', 0, 'informed');
  insert into public.item_packages (id, company_id, item_id, name, quantity, quantity_status)
  values (pg_temp.id('02aa', n), pg_temp.company(), pg_temp.id('01aa', n), 'Caixa', null, 'missing');
  insert into public.supplier_items (id, company_id, supplier_id, item_id, loose_unit)
  values (pg_temp.id('04aa', n), pg_temp.company(), pg_temp.supplier(), pg_temp.id('01aa', n), 'ml');
end;
$$;
-- In litres.
create function pg_temp.buy(name text, day date, litres numeric, cost numeric, state text default 'checked') returns void language plpgsql as $$
declare n bigint := nextval('ids');
begin
  insert into public.purchases (id, company_id, supplier_id, invoice_date, total, state)
  values (pg_temp.id('05aa', n), pg_temp.company(), pg_temp.supplier(), day, greatest(cost, 0.01), buy.state::public.purchase_state);
  insert into public.purchase_lines (company_id, purchase_id, supplier_id, position, supplier_item_id, quantity, value)
  select pg_temp.company(), pg_temp.id('05aa', n), pg_temp.supplier(), 1, s.id, litres * 1000, cost
  from public.supplier_items s where s.item_id = pg_temp.item(buy.name);
end;
$$;
-- `lines`: {"name": litres}.
create function pg_temp.made(name text, yields numeric, lines jsonb, how text default 'informed') returns void language plpgsql as $$
declare n bigint := nextval('ids');
begin
  insert into public.items (id, company_id, name, kind, item_group, base_unit, loss_percent, loss_status)
  values (pg_temp.id('01aa', n), pg_temp.company(), made.name, 'prepared', 'food', 'ml', 0, 'informed');
  insert into public.recipes (id, company_id, item_id, yield_quantity, yield_status, base_unit)
  values (pg_temp.id('0aaa', n), pg_temp.company(), pg_temp.id('01aa', n), yields * 1000,
    case when yields is null then 'missing' else how end::public.data_status, case when yields is not null then 'ml' end::public.base_unit);
  insert into public.recipe_lines (company_id, recipe_id, item_id, base_unit, position, quantity, quantity_status)
  select pg_temp.company(), pg_temp.id('0aaa', n), pg_temp.item(l.key), 'ml', row_number() over (order by l.key), l.value::numeric * 1000, 'informed'
  from jsonb_each_text(lines) as l;
end;
$$;
create function pg_temp.recipe(name text, yields numeric, lines jsonb) returns void language sql as $$
  update public.recipes set yield_quantity = yields * 1000, yield_status = 'informed', base_unit = 'ml' where item_id = pg_temp.item(recipe.name);
  update public.recipe_lines l set quantity = (lines ->> i.name)::numeric * 1000
  from public.items i where i.id = l.item_id and lines ? i.name
    and l.recipe_id = (select r.id from public.recipes r where r.item_id = pg_temp.item(recipe.name));
$$;

-- A quantity of a count, in litres, or in boxes. After closing, it is an
-- adjustment, as save_count_lines writes it (count_adjustments.test.sql).
create function pg_temp.stock(n int, name text, quantity numeric, box boolean default false) returns void language plpgsql as $$
declare
  line uuid;
  last public.stock_count_lines%rowtype;
  sealed constant boolean := public.stock_count_is_sealed(pg_temp.count_id(n));
begin
  if not sealed then
    insert into public.stock_count_lines as l (company_id, count_id, item_id)
    values (pg_temp.company(), pg_temp.count_id(n), pg_temp.item(stock.name))
    on conflict (count_id, item_id, place_id) where replaces_id is null do update set removed_at = null
    returning l.id into line;
  else
    -- The line and its amount, stored once, as at the end of a transaction.
    set constraints public.stock_count_amounts_store_costs, public.stock_count_lines_store_costs deferred;
    select * into last from public.stock_count_line_at(pg_temp.count_id(n), pg_temp.item(stock.name), null);
    insert into public.stock_count_lines (company_id, count_id, item_id, replaces_id, reason)
    values (pg_temp.company(), pg_temp.count_id(n), pg_temp.item(stock.name), last.id,
      case when last.removed_at is null and exists (
        select 1 from public.stock_count_amounts a where a.line_id = last.id and a.quantity is not null
      ) then 'counted_wrong' else 'late' end::public.stock_adjustment_reason)
    returning id into line;
  end if;
  insert into public.stock_count_amounts (company_id, line_id, item_id, package_id, quantity)
  values (pg_temp.company(), line, pg_temp.item(stock.name),
    case when box then (select p.id from public.item_packages p where p.item_id = pg_temp.item(stock.name)) end,
    case when box then stock.quantity else stock.quantity * 1000 end)
  on conflict on constraint stock_count_amounts_key do update set quantity = excluded.quantity;
  if sealed then
    set constraints public.stock_count_amounts_store_costs, public.stock_count_lines_store_costs immediate;
  end if;
end;
$$;
-- Opened, counted and closed. `had`: {"name": litres}.
create function pg_temp.count(n int, day date, had jsonb) returns void language plpgsql as $$
begin
  insert into public.stock_counts (id, company_id, count_date) values (pg_temp.count_id(n), pg_temp.company(), day);
  perform pg_temp.stock(n, h.key, h.value::numeric) from jsonb_each_text(had) as h;
  update public.stock_counts set finished_at = now() where id = pg_temp.count_id(n);
end;
$$;
create function pg_temp.update_costs(n int, name text default null) returns int language plpgsql as $$
declare done int;
begin
  insert into public.stock_valuations (company_id, count_id, item_id)
  values (pg_temp.company(), pg_temp.count_id(n), pg_temp.item(name));
  get diagnostics done = row_count;
  return done;
end;
$$;
create function pg_temp.undo(n int) returns void language sql as $$
  update public.stock_valuations set undone_at = now() where id = (
    select id from public.stock_valuations where count_id = pg_temp.count_id(n) and undone_at is null order by created_at desc limit 1);
$$;
create function pg_temp.move(n int, day date) returns void language sql as $$
  update public.stock_counts set count_date = day where id = pg_temp.count_id(n);
$$;
create function pg_temp.cancel(n int, gone boolean default true) returns void language sql as $$
  update public.stock_counts set cancelled_at = case when gone then now() end where id = pg_temp.count_id(n);
$$;

-- "R$ status, why".
create function pg_temp.worth(n int, name text) returns text language sql as $$
  select coalesce(v.value::text, '-') || ' ' || v.value_status || coalesce(', ' || v.reason, '')
  from public.stock_count_values(pg_temp.company(), pg_temp.count_id(n)) v where v.item_id = pg_temp.item(worth.name);
$$;
-- What the person is told: how many changed, and the total there would be.
create function pg_temp.told(n int) returns text language sql as $$
  select c.changed || ': ' || coalesce(c.value::text, '-') || ' ' || c.value_status
  from public.stock_count_cost_changes(pg_temp.company(), pg_temp.count_id(n)) c where c.is_total;
$$;
-- "Hoje daria", per litre.
create function pg_temp.today(n int, name text) returns text language sql as $$
  select round(c.today_unit_cost * 1000, 2) || ' ' || c.today_status
  from public.stock_count_cost_changes(pg_temp.company(), pg_temp.count_id(n)) c
  where c.item_id = pg_temp.item(today.name) and c.today_status is not null;
$$;
create function pg_temp.kinds(n int) returns text language sql as $$
  select string_agg(kind::text || case when undone_at is not null then ' undone' else '' end, ', ' order by created_at)
  from public.stock_valuations where count_id = pg_temp.count_id(n);
$$;
create function pg_temp.sign_in(user_id uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', user_id, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.detail(statement text) returns text language plpgsql as $$
declare said text;
begin
  execute statement;
  return 'done';
exception when others then
  get stacked diagnostics said = pg_exception_detail;
  return said;
end;
$$;

-- ---------------------------------------------------------------------------
-- 11a, 11b and 11k. The late invoice, and the recipe
-- ---------------------------------------------------------------------------

-- 100 L at R$ 4.00, and 20 L left on October 31. White sauce: 8 L of milk and
-- R$ 28.80 of the rest, for 7.2 L. Soup: a guessed yield.
select pg_temp.new_case();
select pg_temp.bought('Leite'), pg_temp.bought('Resto');
select pg_temp.buy('Leite', '2026-09-01', 100, 400), pg_temp.buy('Resto', '2026-09-01', 10, 288);
select pg_temp.made('Molho', 7.2, '{"Leite": 8, "Resto": 1}');
select pg_temp.made('Sopa', 2, '{"Leite": 10}', 'simulated');
select pg_temp.count(1, '2026-10-31', '{"Leite": 20, "Resto": 5}');

set local role authenticated;
select pg_temp.sign_in(pg_temp.id('0011', 1));
select pg_temp.count(2, '2026-11-30', '{"Leite": 10, "Resto": 5, "Molho": 8.5, "Sopa": 1}');
select is(pg_temp.kinds(2), 'closing', 'closing stores the costs, with the rights of the owner');
select is(
  (select count(*) from public.stock_counts c join public.stock_valuations v on v.count_id = c.id
   where c.id = pg_temp.count_id(2) and c.finished_by = pg_temp.id('0011', 1) and v.created_by = pg_temp.id('0011', 1)
     and v.count_date = '2026-11-30'),
  1::bigint, 'and who did it, and the day');
select is(pg_temp.told(2), '0: 275.78 simulated', 'nothing changed');
select is(pg_temp.update_costs(2), 0, 'and an update stores nothing');
reset role;

select pg_temp.buy('Leite', '2026-11-20', 30, 150);
select is(pg_temp.worth(2, 'Leite'), '40.00 real', '11a. an invoice entered later changes nothing by itself');
select is(pg_temp.worth(2, 'Molho'), '71.78 informed', '11k. nor the sauce made of it');
select is(pg_temp.told(2), '3: 290.44 simulated', '11a. the count says it: milk, sauce and soup');
set local role authenticated;
select is(pg_temp.update_costs(2), 1, 'one tap');
select is(pg_temp.worth(2, 'Leite'), '46.00 real', '11a. stores the new cost');
select is(pg_temp.worth(2, 'Molho'), '77.44 informed', '11k. and the sauce goes with the milk');
select is(pg_temp.told(2), '0: 290.44 simulated', 'and there is nothing more to say');
select pg_temp.undo(2);
select is(pg_temp.worth(2, 'Leite') || ' / ' || pg_temp.worth(2, 'Molho'), '40.00 real / 71.78 informed', '11a. the undo brings both back');
select is(pg_temp.kinds(2), 'closing, update undone', 'nothing was rewritten');
reset role;

select pg_temp.recipe('Molho', 7.2, '{"Leite": 4}'), pg_temp.recipe('Sopa', 10, '{"Leite": 10}');
select is(pg_temp.worth(2, 'Molho'), '71.78 informed', '11b. a recipe edited later changes nothing');
select pg_temp.update_costs(2);
select is(pg_temp.worth(2, 'Molho'), '77.44 informed', '11k. the tap uses the recipe of the day it closed');
select is(pg_temp.worth(2, 'Sopa'), '23.00 simulated, guess', '11k. also when that one was a guess: not R$ 4.60');
select is(pg_temp.told(2), '0: 290.44 simulated', 'a recipe is not among what changed');
select is(pg_temp.today(2, 'Molho'), '6.56 informed', 'it is said apart: 18.40 + 28.80 = 47.20, ÷ 7.2');
select is(pg_temp.today(2, 'Leite'), null, 'and only of a preparation');
select is(pg_temp.update_costs(2, 'Molho'), 1, 'updated alone');
select is(pg_temp.worth(2, 'Molho') || ' / ' || pg_temp.worth(2, 'Sopa'), '55.72 informed / 23.00 simulated, guess', 'it uses the recipe of today, and the soup stays');
select is(pg_temp.today(2, 'Molho'), null, 'and there is nothing more to say of it');
select pg_temp.undo(2);
select is(pg_temp.worth(2, 'Molho'), '77.44 informed', 'the undo of it');
select is(pg_temp.update_costs(2, 'Leite'), 0, 'something bought has no recipe to update');

-- A preparation inside another: its recipe is the one that changed.
select pg_temp.new_case();
select pg_temp.bought('Leite');
select pg_temp.buy('Leite', '2026-09-01', 100, 400);
select pg_temp.made('Base', 1, '{"Leite": 1}');
select pg_temp.made('Molho', 1, '{"Base": 1}');
select pg_temp.count(1, '2026-10-31', '{"Molho": 1}');
select pg_temp.recipe('Base', 1, '{"Leite": 2}');
select is(pg_temp.told(1) || ' / ' || pg_temp.today(1, 'Molho'), '0: - missing / 8.00 informed', 'a recipe inside another changed');
select pg_temp.update_costs(1, 'Molho');
select is(pg_temp.worth(1, 'Molho'), '8.00 informed', 'it comes along');

-- An answer that was missing in the recipe is in the tap.
select pg_temp.new_case();
select pg_temp.bought('Leite');
select pg_temp.buy('Leite', '2026-09-01', 100, 400);
select pg_temp.made('Molho', null, '{"Leite": 8}');
select pg_temp.count(1, '2026-10-31', '{"Molho": 1, "Leite": 1}');
select is(pg_temp.worth(1, 'Molho'), '- missing, no_yield', 'closed with a recipe that says no yield');
select pg_temp.recipe('Molho', 4, '{}');
select is(pg_temp.told(1), '1: 12.00 informed', 'answered: the count says it');
select is(pg_temp.today(1, 'Molho'), null, 'as a change, and not as another recipe');
select pg_temp.update_costs(1);
select is(pg_temp.worth(1, 'Molho'), '8.00 informed', 'and the tap uses it');

-- Stored, Molho takes Base, which had no yield. Today it is the other way round.
select pg_temp.new_case();
select pg_temp.bought('Leite');
select pg_temp.buy('Leite', '2026-09-01', 100, 400);
select pg_temp.made('Base', null, '{"Leite": 1}');
select pg_temp.made('Molho', 1, '{"Base": 1}');
select pg_temp.count(1, '2026-10-31', '{"Molho": 1, "Base": 1}');
update public.recipe_lines set removed_at = now() where item_id = pg_temp.item('Base');
insert into public.recipe_lines (company_id, recipe_id, item_id, base_unit, position, quantity, quantity_status)
select pg_temp.company(), r.id, pg_temp.item('Molho'), 'ml', 2, 1, 'informed' from public.recipes r where r.item_id = pg_temp.item('Base');
select pg_temp.recipe('Base', 1, '{}');
select is(pg_temp.told(1), '0: - missing', 'a circle between a stored recipe and one of today ends, with no value');

-- ---------------------------------------------------------------------------
-- 11c, 11d, 11e, 11j, 11m and 11n. The next count
-- ---------------------------------------------------------------------------

select pg_temp.new_case();
select pg_temp.bought('Azeite');
select pg_temp.count(1, '2026-10-31', '{"Azeite": 20}');
select is(pg_temp.worth(1, 'Azeite'), '- missing, no_purchase', '11c. no invoice when it closed');
select pg_temp.buy('Azeite', '2026-09-01', 20, 80);
select pg_temp.count(2, '2026-11-30', '{"Azeite": 10}');
select is(pg_temp.worth(2, 'Azeite'), '40.00 real', '11d. the next count uses the older invoice, and nobody tapped');
select pg_temp.update_costs(1);
select is(pg_temp.worth(1, 'Azeite'), '80.00 real', '11c. the tap completes the first one');

select pg_temp.new_case();
select pg_temp.bought('Leite');
select pg_temp.buy('Leite', '2026-09-01', 100, 400);
select pg_temp.count(1, '2026-10-31', '{"Leite": 20}');
select pg_temp.count(2, '2026-11-30', '{"Leite": 10}');
select pg_temp.buy('Leite', '2026-11-20', 30, 150), pg_temp.buy('Leite', '2026-12-10', 20, 120);
select pg_temp.count(3, '2026-12-31', '{"Leite": 15}');
select is(pg_temp.worth(3, 'Leite'), '80.00 real', '11e. it starts from what is stored: 10 L at R$ 4.00');
select is(pg_temp.told(3), '0: 80.00 real', '11m. so the newest count has nothing to say');
select is(pg_temp.told(2), '1: 46.00 real', '11m. and the one before it does');
select pg_temp.update_costs(2);
select is(pg_temp.told(3), '1: 83.00 real', '11m. once updated, the newest one says it');
select pg_temp.update_costs(3);
select is(pg_temp.worth(3, 'Leite'), '83.00 real', '11m. the right value');

update public.purchases set cancelled_at = now() where company_id = pg_temp.company() and invoice_date = '2026-12-10';
select is(pg_temp.worth(3, 'Leite'), '83.00 real', '11j. an invoice is cancelled: nothing by itself');
select pg_temp.update_costs(3);
select is(pg_temp.worth(3, 'Leite'), '69.00 simulated, more_than_bought', '11j. then the cost without it: 15 L at R$ 4.60, more than could be there');

-- Only the certainty changed.
select pg_temp.new_case();
select pg_temp.bought('Leite');
select pg_temp.buy('Leite', '2026-09-01', 10, 40, 'to_check');
select pg_temp.count(1, '2026-10-31', '{"Leite": 10}');
update public.purchases set state = 'checked' where company_id = pg_temp.company();
select is(pg_temp.worth(1, 'Leite') || ' / ' || pg_temp.told(1), '40.00 informed / 1: 40.00 real', 'an invoice that was checked');

select pg_temp.new_case();
select pg_temp.bought('Leite');
select pg_temp.buy('Leite', '2026-09-01', 13, 52);
select pg_temp.count(1, '2026-10-31', '{"Leite": 13}');
select pg_temp.count(2, '2026-11-30', '{"Leite": 10}');
select is(pg_temp.told(2), '0: 40.00 real', '11n. 13 L before, 10 L now');
select pg_temp.stock(1, 'Leite', 3);
select is(pg_temp.told(2), '1: 40.00 simulated', '11n. 3 L before: the same cost, and not certain any more');

-- ---------------------------------------------------------------------------
-- 11l. A quantity that comes or changes after closing
-- ---------------------------------------------------------------------------

select pg_temp.new_case();
select pg_temp.bought('Pouco'), pg_temp.bought('Brinde'), pg_temp.bought('Leite'), pg_temp.bought('Encaixotado');
select pg_temp.buy('Pouco', '2026-09-01', 10, 40), pg_temp.buy('Brinde', '2026-09-01', 6, 0), pg_temp.buy('Brinde', '2026-11-10', 30, 150),
  pg_temp.buy('Leite', '2026-09-01', 5, 20), pg_temp.buy('Encaixotado', '2026-09-01', 10, 40);
select pg_temp.made('Molho', 1, '{"Brinde": 1}'), pg_temp.made('Outro', 1, '{"Pouco": 1}');
insert into public.stock_counts (id, company_id, count_date) values (pg_temp.count_id(1), pg_temp.company(), '2026-10-31');
select pg_temp.stock(1, 'Leite', 3), pg_temp.stock(1, 'Molho', 1), pg_temp.stock(1, 'Outro', 1), pg_temp.stock(1, 'Encaixotado', 2, true);
update public.stock_counts set finished_at = now() where id = pg_temp.count_id(1);
select is(pg_temp.worth(1, 'Leite'), '12.00 real', '11l. 5 L bought, 3 L there');
select is(pg_temp.worth(1, 'Molho'), '0.00 informed', '11l. a sauce of something that was free');

set local role authenticated;
select pg_temp.sign_in(pg_temp.id('0011', 1));
select pg_temp.stock(1, 'Pouco', 100);
select is(pg_temp.worth(1, 'Pouco'), '400.00 simulated, more_than_bought', '11l. answered later: 100 L, and 10 L bought');
select pg_temp.stock(1, 'Brinde', 20);
select is(pg_temp.worth(1, 'Brinde'), '100.00 simulated, later_price', '11l. answered later: not R$ 0.00');
select is(pg_temp.worth(1, 'Molho'), '5.00 simulated, later_price', '11l. and the sauce has the same price');
select pg_temp.stock(1, 'Leite', 13);
select is(pg_temp.worth(1, 'Leite'), '52.00 simulated, more_than_bought', '11l. corrected from 3 L to 13 L');
select pg_temp.stock(1, 'Leite', 3);
select is(pg_temp.worth(1, 'Leite'), '12.00 real', '11l. and back');
select is(pg_temp.kinds(1), 'closing, quantity, quantity, quantity undone', 'with the costs of before, and no new ones');
select is(pg_temp.told(1), '0: - missing', 'nobody has to tap for it');
reset role;

select pg_temp.buy('Leite', '2026-10-01', 5, 40), pg_temp.buy('Pouco', '2026-10-01', 10, 80);
select pg_temp.stock(1, 'Leite', 4);
select is(pg_temp.worth(1, 'Leite') || ' / ' || pg_temp.worth(1, 'Outro'), '24.00 real / 4.00 simulated, more_than_bought', 'only what was corrected is calculated again');
select pg_temp.stock(1, 'Leite', 3);
select is(pg_temp.worth(1, 'Leite'), '12.00 real', 'and its undo brings the old cost back');

select is(pg_temp.worth(1, 'Encaixotado'), '- missing, count_size', 'a box of unknown size');
update public.item_packages set quantity = 5000, quantity_status = 'real' where item_id = pg_temp.item('Encaixotado');
select is(pg_temp.worth(1, 'Encaixotado'), '40.00 real', 'answered: 2 boxes of 5 L, the 10 L that were bought');

select pg_temp.bought('Novo');
select pg_temp.buy('Novo', '2026-10-01', 5, 20);
select throws_ok(
  $$insert into public.stock_count_lines (company_id, count_id, item_id) values (pg_temp.company(), pg_temp.count_id(1), pg_temp.item('Novo'))$$,
  '23514', 'a closed count is corrected with an adjustment', '11l. registered after closing: not in the count');
select pg_temp.stock(1, 'Novo', 5);
select is(pg_temp.worth(1, 'Novo'), '20.00 real', '11l. answered later, it is, with a cost');

delete from public.stock_valuations where count_id = pg_temp.count_id(1);
select is(pg_temp.worth(1, 'Leite'), '- missing', 'with no stored cost, which cannot happen: missing, and still in the list');

-- Answers of one place, as the phone sends them: stored once.
select pg_temp.new_case();
select pg_temp.bought('Leite'), pg_temp.bought('Azeite'), pg_temp.bought('Vinagre');
select pg_temp.buy('Leite', '2026-09-01', 5, 20), pg_temp.buy('Azeite', '2026-09-01', 5, 40);
select pg_temp.count(1, '2026-10-31', '{"Leite": 1}');
set constraints public.stock_count_amounts_store_costs, public.stock_count_lines_store_costs deferred;
select is(
  public.save_count_lines(pg_temp.company(), pg_temp.count_id(1), null, (
    select jsonb_agg(jsonb_build_object('item_id', pg_temp.item(n.name), 'unit', 'ml', 'answer', '{"loose": 2000}'::jsonb, 'seen', null))
    from (values ('Azeite'), ('Vinagre')) as n (name))) ->> 'result',
  'saved', 'two late answers');
set constraints public.stock_count_amounts_store_costs, public.stock_count_lines_store_costs immediate;
select is(pg_temp.kinds(1) || ' ' || pg_temp.worth(1, 'Azeite'), 'closing, quantity 16.00 real', 'stored together, at the end');

-- ---------------------------------------------------------------------------
-- 11o. Until when a count can go away, or be of another day
-- ---------------------------------------------------------------------------

select pg_temp.new_case();
select pg_temp.bought('Leite');
select pg_temp.buy('Leite', '2026-09-01', 100, 400), pg_temp.buy('Leite', '2026-12-05', 10, 60);
select pg_temp.count(1, '2026-10-31', '{"Leite": 20}');
select pg_temp.count(2, '2026-11-30', '{"Leite": 10}');
select throws_ok($$select pg_temp.cancel(1)$$, '23514', 'a later count started from this one', 'a later one is closed: it stays');
select throws_ok($$select pg_temp.move(1, '2026-10-30')$$, '23514', 'a later count started from this one', 'on its day');
select is(pg_temp.detail($$select pg_temp.cancel(1)$$), '2026-11-30', 'and it says which day');
select lives_ok($$select pg_temp.move(2, '2026-12-10')$$, 'the last one goes to another day');
select is(pg_temp.kinds(2) || ' ' || pg_temp.worth(2, 'Leite'), 'closing, day 46.67 real', 'with the invoices up to that day');
select pg_temp.move(2, '2026-11-30');
select is(pg_temp.kinds(2) || ' ' || pg_temp.worth(2, 'Leite'), 'closing, day undone 40.00 real', 'and back, with the costs of before');
select throws_ok($$select pg_temp.move(2, '2026-10-10')$$, '23514', 'a later count started from this one', '11o. never to before a closed one');
select throws_ok($$select pg_temp.move(1, '2026-12-25')$$, '23514', 'a later count started from this one', 'nor over it, once it was used');

select lives_ok($$select pg_temp.cancel(2)$$, 'the last one can go');
select lives_ok($$select pg_temp.cancel(1)$$, 'and then the one before it');
select lives_ok($$select pg_temp.cancel(1, false)$$, 'both come back');
select lives_ok($$select pg_temp.cancel(2, false)$$, 'in the other order');
select is(pg_temp.kinds(2) || ' ' || pg_temp.worth(2, 'Leite'), 'closing, day undone 40.00 real', 'with their costs');

select pg_temp.cancel(2);
select pg_temp.count(3, '2026-12-31', '{"Leite": 5}');
select throws_ok($$select pg_temp.cancel(2, false)$$, '23514', 'a later count started from this one', 'a later one closed without it: it does not come back');
select lives_ok($$select pg_temp.cancel(3)$$, 'until that one goes');
select lives_ok($$select pg_temp.cancel(2, false)$$, 'now it does');

-- Closed late, for a day before.
select pg_temp.new_case();
select pg_temp.bought('Leite');
select pg_temp.buy('Leite', '2026-09-01', 100, 400), pg_temp.buy('Leite', '2026-11-10', 10, 60);
select pg_temp.count(2, '2026-11-30', '{"Leite": 10}');
select pg_temp.count(1, '2026-10-31', '{"Leite": 20}');
select is(pg_temp.told(2), '1: 46.67 real', '11o. an old count entered late: the later one says that its cost changed');
select lives_ok($$select pg_temp.cancel(1)$$, '11o. nothing started from it: it can go');
select pg_temp.cancel(1, false);
select pg_temp.update_costs(2);
select throws_ok($$select pg_temp.cancel(1)$$, '23514', 'a later count started from this one', '11o. the later one was updated: not any more');
select pg_temp.undo(2);
select lives_ok($$select pg_temp.cancel(1)$$, 'and again after the undo');

-- An open one has no limit, and a cancelled one has no costs to keep up.
insert into public.stock_counts (id, company_id, count_date) values (pg_temp.count_id(5), pg_temp.company(), '2026-10-01');
select lives_ok($$select pg_temp.move(5, '2026-10-02'), pg_temp.cancel(5), pg_temp.cancel(5, false)$$, 'an open one, before a closed one');
select pg_temp.cancel(5), pg_temp.cancel(2);
select pg_temp.stock(2, 'Leite', 60);
select is(pg_temp.kinds(2), 'closing, update undone', 'cancelled: a quantity stores nothing');
select throws_ok($$select pg_temp.update_costs(2)$$, '23514', 'only a closed count has costs', 'nor does a person');
select pg_temp.cancel(2, false);
select is(pg_temp.kinds(2), 'closing, update undone, quantity', 'back, it has the cost of what it has');

-- ---------------------------------------------------------------------------
-- The undo
-- ---------------------------------------------------------------------------

select pg_temp.new_case();
select pg_temp.bought('Leite');
select pg_temp.buy('Leite', '2026-09-01', 100, 400);
select pg_temp.count(1, '2026-10-31', '{"Leite": 20}');
select throws_ok($$select pg_temp.undo(1)$$, '23514', 'these costs cannot be undone any more', 'the closing stays');
select pg_temp.buy('Leite', '2026-09-02', 100, 500);
select pg_temp.update_costs(1);
select pg_temp.buy('Leite', '2026-09-03', 100, 600);
select pg_temp.update_costs(1);
select throws_ok(
  $$update public.stock_valuations set undone_at = now() where id = (
    select id from public.stock_valuations where count_id = pg_temp.count_id(1) order by created_at offset 1 limit 1)$$,
  '23514', 'these costs cannot be undone any more', 'only the newest one');
select pg_temp.undo(1);
update public.stock_valuations set undone_at = null where count_id = pg_temp.count_id(1);
select is(pg_temp.kinds(1) || ' ' || pg_temp.worth(1, 'Leite'), 'closing, update, update undone 90.00 real', 'undone stays undone');
select pg_temp.stock(1, 'Leite', 30);
select throws_ok($$select pg_temp.undo(1)$$, '23514', 'these costs cannot be undone any more', 'nor what the quantity of now needs');

-- ---------------------------------------------------------------------------
-- Who can and who cannot
-- ---------------------------------------------------------------------------

select ok((select relrowsecurity from pg_class where oid = 'public.stock_valuations'::regclass), 'RLS on stock_valuations');
select is(
  (select string_agg(g.grantee || ' ' || g.privilege_type, ',') from information_schema.role_table_grants g
   where g.table_schema = 'public' and g.table_name = 'stock_valuations' and g.grantee in ('PUBLIC', 'anon', 'authenticated', 'service_role')),
  'authenticated SELECT', 'only select on the whole table');
select is(
  (select string_agg(g.privilege_type || ' ' || g.column_name, ',' order by g.privilege_type, g.column_name)
   from information_schema.column_privileges g
   where g.table_schema = 'public' and g.table_name = 'stock_valuations' and g.grantee in ('PUBLIC', 'anon', 'authenticated', 'service_role')
     and g.privilege_type <> 'SELECT'),
  'INSERT company_id,INSERT count_id,INSERT item_id,UPDATE undone_at', 'nobody writes a cost, a kind, a day, a date or an author');
select is(
  (select count(*) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname ~ '^stock_' and (p.prosecdef
     or has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('service_role', p.oid, 'execute'))),
  0::bigint, 'no security definer, and nothing for anon or service_role');

select pg_temp.buy('Leite', '2026-09-04', 100, 700);
create function pg_temp.reads() returns text language sql as $$
  select (select count(*) from public.stock_valuations where company_id = pg_temp.company())
    || ' ' || (select count(*) from public.stock_count_kept(pg_temp.count_id(1)))
    || ' ' || (select count(*) from public.stock_count_cost_changes(pg_temp.company(), pg_temp.count_id(1)));
$$;
create function pg_temp.cannot(who text) returns setof text language plpgsql as $$
begin
  return next throws_ok($q$select pg_temp.update_costs(1)$q$, '42501', null, who || ' updates nothing');
  perform pg_temp.undo(1);
  return next is((select count(*) from public.stock_valuations where company_id = pg_temp.company() and undone_at is null), 3::bigint, who || ' undoes nothing');
end;
$$;

set local role authenticated;
select pg_temp.sign_in(pg_temp.id('0011', 2));
select is(pg_temp.reads(), '4 1 2', 'the admin reads');
select is(pg_temp.update_costs(1), 1, 'and updates');
select lives_ok($$select pg_temp.undo(1)$$, 'and undoes');
select throws_ok($$insert into public.stock_valuations (company_id, count_id, costs) values (pg_temp.company(), pg_temp.count_id(1), '{}')$$, '42501', null, 'writes no cost');
select throws_ok($$update public.stock_valuations set costs = '{}'$$, '42501', null, 'rewrites none');
select throws_ok($$delete from public.stock_valuations$$, '42501', null, 'and deletes none');
select throws_ok($$update public.stock_counts set finished_by = null$$, '42501', null, 'nor says who closed it');

select pg_temp.sign_in(pg_temp.id('0011', 3));
select is(pg_temp.reads(), '5 1 2', 'the manager reads');
select pg_temp.cannot('the manager');
select pg_temp.sign_in(pg_temp.id('0011', 4));
select is(pg_temp.reads(), '5 1 2', 'the chef reads');
select pg_temp.cannot('the chef');
select pg_temp.sign_in(pg_temp.id('0022', 1));
select is(pg_temp.reads(), '0 0 0', 'the owner of another company reads nothing');
select throws_ok($$select pg_temp.update_costs(1)$$, '23514', null, 'nor updates');
select pg_temp.sign_in(pg_temp.id('0033', 1));
select is(pg_temp.reads(), '0 0 0', 'nor does somebody with no company');
select throws_ok($$select pg_temp.update_costs(1)$$, '23514', null, 'nor updates');
set local role anon;
select throws_ok($$select * from public.stock_valuations$$, '42501', null, 'anon: refused');
select throws_ok($$select * from public.stock_count_cost_changes(null, null)$$, '42501', null, 'anon: changes refused');
reset role;

select * from finish();
rollback;
