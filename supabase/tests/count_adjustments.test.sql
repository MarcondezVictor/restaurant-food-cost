-- #70, part 2: a closed count is corrected with adjustments. Cases 11f to 11i
-- of docs/unit-cases.md by number, what a closed count may not become, and who
-- can and who cannot. The costs a correction stores: stored_costs.test.sql.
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
-- Writing in short. Each case has its own company.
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
create function pg_temp.place(n int) returns uuid language sql as $$ select pg_temp.id('07aa', currval('cases') * 100 + n); $$;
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
create function pg_temp.box(name text) returns uuid language sql as $$
  select p.id from public.item_packages p where p.item_id = pg_temp.item(box.name);
$$;

-- In units, in boxes of 12, and `units` bought for R$ `cost`.
create function pg_temp.bought(name text, units numeric, cost numeric) returns void language plpgsql as $$
declare n bigint := nextval('ids');
begin
  insert into public.items (id, company_id, name, kind, item_group, base_unit, unit_size_status, loss_percent, loss_status)
  values (pg_temp.id('01aa', n), pg_temp.company(), bought.name, 'purchased', 'beverage', 'un', 'missing', 0, 'informed');
  insert into public.item_packages (id, company_id, item_id, name, quantity, quantity_status)
  values (pg_temp.id('02aa', n), pg_temp.company(), pg_temp.id('01aa', n), 'Caixa', 12, 'real');
  insert into public.supplier_items (id, company_id, supplier_id, item_id, loose_unit)
  values (pg_temp.id('04aa', n), pg_temp.company(), pg_temp.supplier(), pg_temp.id('01aa', n), 'un');
  insert into public.purchases (id, company_id, supplier_id, invoice_date, total, state)
  values (pg_temp.id('05aa', n), pg_temp.company(), pg_temp.supplier(), '2026-11-01', cost, 'checked');
  insert into public.purchase_lines (company_id, purchase_id, supplier_id, position, supplier_item_id, quantity, value)
  values (pg_temp.company(), pg_temp.id('05aa', n), pg_temp.supplier(), 1, pg_temp.id('04aa', n), units, cost);
end;
$$;

-- An answer in boxes, or null.
create function pg_temp.boxes(name text, many numeric) returns jsonb language sql as $$
  select case when many is not null then jsonb_build_object(pg_temp.box(name), many) end;
$$;

-- save_count_lines in short: "saved", or "saved reason" when it was refused.
-- The costs are stored once, at the end, as when the transaction ends.
create function pg_temp.save(
  n int, name text, answer jsonb, seen jsonb, reason text default null, note text default null, place int default null
) returns text language plpgsql as $$
declare said text;
begin
  set constraints public.stock_count_amounts_store_costs, public.stock_count_lines_store_costs deferred;
  select (r ->> 'result') || coalesce((
      select string_agg(' ' || (c ->> 'why'), '') from jsonb_array_elements(r -> 'conflicts') as c), '')
  into said
  from public.save_count_lines(
    pg_temp.company(), pg_temp.count_id(n), case when place is not null then pg_temp.place(place) end,
    jsonb_build_array(jsonb_build_object(
      'item_id', pg_temp.item(name), 'unit', 'un', 'answer', answer, 'seen', seen,
      'reason', reason, 'note', note))) as r;
  set constraints public.stock_count_amounts_store_costs, public.stock_count_lines_store_costs immediate;
  return said;
end;
$$;

-- Opened, counted in boxes, and closed. `had`: {"name": boxes}.
create function pg_temp.count(n int, day date, had jsonb) returns void language plpgsql as $$
begin
  insert into public.stock_counts (id, company_id, count_date) values (pg_temp.count_id(n), pg_temp.company(), day);
  perform pg_temp.save(n, h.key, pg_temp.boxes(h.key, h.value::numeric), null) from jsonb_each_text(had) as h;
  update public.stock_counts set finished_at = now() where id = pg_temp.count_id(n);
end;
$$;

-- The chain of an item, from the first line: "13 > 3 typed_wrong > 4 counted_wrong undone".
create function pg_temp.chain(n int, name text) returns text language sql as $$
  with recursive c as (
    select l.*, 1 as depth from public.stock_count_lines l
    where l.count_id = pg_temp.count_id(n) and l.item_id = pg_temp.item(name) and l.replaces_id is null
    union all
    select l.*, c.depth + 1 from public.stock_count_lines l join c on l.replaces_id = c.id
  )
  select string_agg(
    coalesce((select string_agg(a.quantity::float::text, '+') from public.stock_count_amounts a
      where a.line_id = c.id and a.quantity is not null), '-')
    || coalesce(' ' || c.reason, '') || case when c.removed_at is not null then ' undone' else '' end,
    ' > ' order by c.depth, c.removed_at nulls first)
  from c;
$$;
-- "R$ status".
create function pg_temp.worth(n int, name text) returns text language sql as $$
  select coalesce(v.value::text, '-') || ' ' || v.value_status
  from public.stock_count_values(pg_temp.company(), pg_temp.count_id(n)) v where v.item_id = pg_temp.item(worth.name);
$$;
create function pg_temp.newest(n int, name text, place int default null) returns uuid language sql as $$
  select l.id from public.stock_count_line_at(pg_temp.count_id(n), pg_temp.item(name),
    case when place is not null then pg_temp.place(place) end) l;
$$;
create function pg_temp.undo(n int, name text, place int default null) returns int language plpgsql as $$
declare done int;
begin
  update public.stock_count_lines set removed_at = now() where id = pg_temp.newest(n, name, place);
  get diagnostics done = row_count;
  return done;
end;
$$;
create function pg_temp.kinds(n int) returns text language sql as $$
  select string_agg(kind::text || case when undone_at is not null then ' undone' else '' end, ', ' order by created_at)
  from public.stock_valuations where count_id = pg_temp.count_id(n);
$$;
create function pg_temp.sign_in(user_id uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', user_id, 'role', 'authenticated')::text, true);
$$;

-- ---------------------------------------------------------------------------
-- 11f and 11g. Typed 13 boxes, there were 3
-- ---------------------------------------------------------------------------

-- 156 cans for R$ 780.00: R$ 5.00 each, R$ 60.00 a box.
select pg_temp.new_case();
select pg_temp.bought('Refrigerante', 156, 780), pg_temp.bought('Água', 24, 48);
select pg_temp.count(1, '2026-11-30', '{"Refrigerante": 13}');
select is(pg_temp.worth(1, 'Refrigerante'), '780.00 real', 'closed with 13 boxes');
select is(pg_temp.chain(1, 'Água'), '-', 'and the water was not counted');

set local role authenticated;
select pg_temp.sign_in(pg_temp.id('0011', 1));
select is(pg_temp.save(1, 'Refrigerante', pg_temp.boxes('Refrigerante', 3), pg_temp.boxes('Refrigerante', 13)),
  'saved reason', 'a correction with no reason is asked for it');
select is(pg_temp.chain(1, 'Refrigerante'), '13', 'and nothing changed');
select is(pg_temp.save(1, 'Refrigerante', pg_temp.boxes('Refrigerante', 3), pg_temp.boxes('Refrigerante', 13), 'other'),
  'saved reason', '"Outro motivo" with no words is asked again');
select is(pg_temp.save(1, 'Refrigerante', pg_temp.boxes('Refrigerante', 3), pg_temp.boxes('Refrigerante', 13), 'late'),
  'saved reason', 'and "late" is not a reason a person gives');

select is(pg_temp.save(1, 'Refrigerante', pg_temp.boxes('Refrigerante', 3), pg_temp.boxes('Refrigerante', 13), 'typed_wrong'),
  'saved', '11f. "Digitei errado"');
select is(pg_temp.worth(1, 'Refrigerante'), '180.00 real', '11f. R$ 780.00 → R$ 180.00');
select is(pg_temp.chain(1, 'Refrigerante'), '13 > 3 typed_wrong', '11f. the line with 13 is still there');
select is(
  (select count(*) from public.stock_count_lines l
   where l.id = pg_temp.newest(1, 'Refrigerante') and l.created_by = pg_temp.id('0011', 1) and l.created_at = now()),
  1::bigint, 'with who made it, and when');
select is(
  (select base_quantity::float || ' ' || base_quantity_status from public.stock_count_item_totals
   where count_id = pg_temp.count_id(1) and item_id = pg_temp.item('Refrigerante')),
  '36 real', 'the totals read only the end of the chain');
select is(pg_temp.kinds(1), 'closing, quantity', 'its cost is stored again');
select is(pg_temp.save(1, 'Refrigerante', pg_temp.boxes('Refrigerante', 3), pg_temp.boxes('Refrigerante', 13), 'typed_wrong'),
  'saved', 'sent twice');
select is(pg_temp.chain(1, 'Refrigerante'), '13 > 3 typed_wrong', 'it changes nothing');
select is(pg_temp.save(1, 'Refrigerante', pg_temp.boxes('Refrigerante', 5), pg_temp.boxes('Refrigerante', 13), 'counted_wrong'),
  'saved changed', 'someone else corrected it first: told, and nothing is overwritten');

select is(pg_temp.save(1, 'Refrigerante', pg_temp.boxes('Refrigerante', 4), pg_temp.boxes('Refrigerante', 3), 'other', ' Achei mais uma caixa '),
  'saved', '11g. corrected again, with a note');
select is(pg_temp.worth(1, 'Refrigerante'), '240.00 real', '11g. R$ 240.00');
select is((select note from public.stock_count_lines where id = pg_temp.newest(1, 'Refrigerante')), 'Achei mais uma caixa', 'the note, trimmed');
select is(pg_temp.undo(1, 'Refrigerante'), 1, '11g. undone');
select is(pg_temp.worth(1, 'Refrigerante'), '180.00 real', '11g. R$ 180.00 again');
select is(pg_temp.chain(1, 'Refrigerante'), '13 > 3 typed_wrong > 4 other undone', 'and the undone one stays, out of the count');
select is(pg_temp.kinds(1), 'closing, quantity, quantity undone', 'with the cost of before, and no new one');

-- What it was worth when it closed.
select is(
  (select coalesce(value::text, '-') || ' ' || known_value from public.stock_count_closing_value(pg_temp.company(), pg_temp.count_id(1))),
  '- 780.00', 'when it closed: R$ 780.00, and the water missing');
select is(
  (select value::text from public.stock_count_value_totals(pg_temp.company(), pg_temp.count_id(1)) where is_total),
  null, 'the same as the total, with the water still missing');

-- ---------------------------------------------------------------------------
-- 11h. Not counted, answered later
-- ---------------------------------------------------------------------------

select is(pg_temp.save(1, 'Água', pg_temp.boxes('Água', 2), null), 'saved', '11h. no reason is asked');
select is(pg_temp.chain(1, 'Água'), '- > 2 late', '11h. it is an adjustment too, "late"');
select is(
  (select value || ' ' || value_status from public.stock_count_value_totals(pg_temp.company(), pg_temp.count_id(1)) where is_total),
  '228.00 real', '11h. the count is complete: 180.00 + 48.00');
select is(
  (select coalesce(value::text, '-') || ' ' || known_value from public.stock_count_closing_value(pg_temp.company(), pg_temp.count_id(1))),
  '- 780.00', 'and when it closed it was not');
select is(pg_temp.save(1, 'Água', null, pg_temp.boxes('Água', 2)), 'saved reason', 'taking it back is a correction');
select is(pg_temp.save(1, 'Água', null, pg_temp.boxes('Água', 2), 'counted_wrong'), 'saved', 'with a reason');
select is(pg_temp.chain(1, 'Água'), '- > 2 late > - counted_wrong', 'and the count says it was not counted');
reset role;

-- ---------------------------------------------------------------------------
-- What a closed count may not become, whoever writes it
-- ---------------------------------------------------------------------------

create function pg_temp.first(n int, name text) returns uuid language sql as $$
  select l.id from public.stock_count_lines l
  where l.count_id = pg_temp.count_id(n) and l.item_id = pg_temp.item(name) and l.replaces_id is null;
$$;
create function pg_temp.refused(who text) returns setof text language plpgsql as $$
begin
  return next throws_ok(
    $q$update public.stock_count_amounts set quantity = 3 where line_id = pg_temp.first(1, 'Refrigerante')$q$,
    '23514', 'a closed count keeps what was typed', who || ': what was typed stays');
  return next throws_ok(
    $q$insert into public.stock_count_amounts (company_id, line_id, item_id, quantity)
       values (pg_temp.company(), pg_temp.first(1, 'Refrigerante'), pg_temp.item('Refrigerante'), 1)$q$,
    '23514', 'a closed count keeps what was typed', who || ': and gets nothing added');
  return next throws_ok(
    $q$update public.stock_count_lines set removed_at = now() where id = pg_temp.first(1, 'Refrigerante')$q$,
    '23514', 'a closed count keeps its lines', who || ': the first line stays');
  return next throws_ok(
    $q$update public.stock_count_lines set place_id = pg_temp.place(1) where id = pg_temp.newest(1, 'Refrigerante')$q$,
    '23514', 'a closed count keeps its lines', who || ': and its place');
  return next throws_ok(
    $q$insert into public.stock_count_lines (company_id, count_id, item_id, place_id)
       values (pg_temp.company(), pg_temp.count_id(1), pg_temp.item('Refrigerante'), pg_temp.place(1))$q$,
    '23514', 'a closed count is corrected with an adjustment', who || ': a line with no reason');
  return next throws_ok(
    $q$insert into public.stock_count_lines (company_id, count_id, item_id, replaces_id, reason)
       values (pg_temp.company(), pg_temp.count_id(1), pg_temp.item('Refrigerante'), pg_temp.first(1, 'Refrigerante'), 'typed_wrong')$q$,
    '23505', null, who || ': only one line over each one');
  return next throws_ok(
    $q$insert into public.stock_count_lines (company_id, count_id, item_id, replaces_id, reason)
       values (pg_temp.company(), pg_temp.count_id(1), pg_temp.item('Refrigerante'), pg_temp.newest(1, 'Refrigerante'), 'late')$q$,
    '23514', 'only an answer that was missing comes late', who || ': "late" over an answer');
  return next throws_ok(
    $q$insert into public.stock_count_lines (company_id, count_id, item_id, replaces_id, reason)
       values (pg_temp.company(), pg_temp.count_id(1), pg_temp.item('Água'), pg_temp.newest(1, 'Água'), 'typed_wrong')$q$,
    '23514', 'only an answer that was missing comes late', who || ': a correction over no answer');
  return next throws_ok(
    $q$insert into public.stock_count_lines (company_id, count_id, item_id, place_id, replaces_id, reason)
       values (pg_temp.company(), pg_temp.count_id(1), pg_temp.item('Refrigerante'), pg_temp.place(1), pg_temp.newest(1, 'Refrigerante'), 'typed_wrong')$q$,
    '23514', 'an adjustment goes over the end of its chain', who || ': in its own place');
  return next throws_ok(
    $q$insert into public.stock_count_lines (company_id, count_id, item_id, replaces_id, reason)
       values (pg_temp.company(), pg_temp.count_id(1), pg_temp.item('Refrigerante'),
         (select id from public.stock_count_lines where item_id = pg_temp.item('Refrigerante') and removed_at is not null limit 1), 'typed_wrong')$q$,
    '23514', 'an adjustment goes over the end of its chain', who || ': never over one that was undone');
  return next throws_ok(
    $q$update public.stock_count_lines set removed_at = null where item_id = pg_temp.item('Refrigerante') and removed_at is not null$q$,
    '23514', 'a closed count keeps its lines', who || ': what was undone does not come back');
  return next throws_ok(
    $q$insert into public.stock_count_lines (company_id, count_id, item_id, replaces_id, reason)
       values (pg_temp.company(), pg_temp.count_id(1), pg_temp.item('Refrigerante'), pg_temp.newest(1, 'Refrigerante'), 'other')$q$,
    '23514', null, who || ': "other" needs a note');
  return next throws_ok(
    $q$insert into public.stock_count_lines (company_id, count_id, item_id, replaces_id, reason, note)
       values (pg_temp.company(), pg_temp.count_id(1), pg_temp.item('Refrigerante'), pg_temp.newest(1, 'Refrigerante'), 'other', repeat('a', 121))$q$,
    '23514', null, who || ': of at most 120 letters');
end;
$$;

-- An older correction, from a transaction before this one.
select pg_temp.save(1, 'Refrigerante', pg_temp.boxes('Refrigerante', 4), pg_temp.boxes('Refrigerante', 3), 'counted_wrong');
alter table public.stock_count_lines disable trigger stock_count_lines_guard;
update public.stock_count_lines set created_at = now() - interval '1 day' where id = pg_temp.newest(1, 'Refrigerante');
alter table public.stock_count_lines enable trigger stock_count_lines_guard;
select throws_ok(
  $$update public.stock_count_amounts set quantity = 9 where line_id = pg_temp.newest(1, 'Refrigerante')$$,
  '23514', 'a closed count keeps what was typed', 'a correction is not rewritten either');
select throws_ok(
  $$update public.stock_count_lines set removed_at = now() where id = (
    select replaces_id from public.stock_count_lines where id = pg_temp.newest(1, 'Refrigerante'))$$,
  '23514', 'only the newest correction can be undone', 'only the newest correction is undone');
select pg_temp.undo(1, 'Refrigerante');

select pg_temp.refused('the database');
set local role authenticated;
select pg_temp.sign_in(pg_temp.id('0011', 2));
select pg_temp.refused('the admin');
select throws_ok(
  $$insert into public.stock_count_lines (company_id, count_id, item_id, replaces_id, reason, created_by)
    values (pg_temp.company(), pg_temp.count_id(1), pg_temp.item('Refrigerante'), pg_temp.newest(1, 'Refrigerante'), 'typed_wrong', pg_temp.id('0011', 1))$$,
  '42501', null, 'nobody says who made it');
reset role;
select is(pg_temp.chain(1, 'Refrigerante'), '13 > 3 typed_wrong > 4 other undone > 4 counted_wrong undone', 'and nothing changed');

-- An open count has no adjustments.
insert into public.stock_counts (id, company_id, count_date) values (pg_temp.count_id(2), pg_temp.company(), '2026-12-31');
select pg_temp.save(2, 'Refrigerante', pg_temp.boxes('Refrigerante', 1), null);
select throws_ok(
  $$insert into public.stock_count_lines (company_id, count_id, item_id, replaces_id, reason)
    values (pg_temp.company(), pg_temp.count_id(2), pg_temp.item('Refrigerante'), pg_temp.newest(2, 'Refrigerante'), 'typed_wrong')$$,
  '23514', 'only a closed count has adjustments', 'an open count is just answered again');
select is(pg_temp.save(2, 'Refrigerante', pg_temp.boxes('Refrigerante', 2), pg_temp.boxes('Refrigerante', 1)), 'saved', 'with no reason');
select is(pg_temp.chain(2, 'Refrigerante'), '2', 'over the same line');

-- ---------------------------------------------------------------------------
-- 11i. A package corrected later
-- ---------------------------------------------------------------------------

update public.item_packages set quantity = 10 where id = pg_temp.box('Refrigerante');
select is(pg_temp.worth(1, 'Refrigerante'), '180.00 real', '11i. a box of 10 now: the count keeps 3 boxes of 12');
select is(pg_temp.save(1, 'Refrigerante', pg_temp.boxes('Refrigerante', 3), pg_temp.boxes('Refrigerante', 3)),
  'saved', 'the same answer');
select is(pg_temp.chain(1, 'Refrigerante'), '13 > 3 typed_wrong > 4 other undone > 4 counted_wrong undone', 'changes nothing');
select is(pg_temp.save(1, 'Refrigerante', pg_temp.boxes('Refrigerante', 3), pg_temp.boxes('Refrigerante', 3), 'package'),
  'saved', '11i. "Usar 10 un nesta contagem"');
select is(pg_temp.worth(1, 'Refrigerante'), '150.00 real', '11i. 30 cans now');
select is(pg_temp.chain(1, 'Refrigerante'), '13 > 3 typed_wrong > 3 package > 4 other undone > 4 counted_wrong undone', '11i. an adjustment');
select is(pg_temp.save(1, 'Refrigerante', pg_temp.boxes('Refrigerante', 3), pg_temp.boxes('Refrigerante', 3), 'package'),
  'saved', 'sent twice');
select is(pg_temp.chain(1, 'Refrigerante'), '13 > 3 typed_wrong > 3 package > 4 other undone > 4 counted_wrong undone', 'once');
select is(pg_temp.undo(1, 'Refrigerante'), 1, 'its undo');
select is(pg_temp.worth(1, 'Refrigerante'), '180.00 real', 'brings the 36 cans back');

-- A size that nobody knew still fills by itself (ADR 0012, rule 7).
select pg_temp.new_case();
select pg_temp.bought('Suco', 24, 72);
update public.item_packages set quantity = null, quantity_status = 'missing' where id = pg_temp.box('Suco');
select pg_temp.count(1, '2026-11-30', '{"Suco": 2}');
select is(pg_temp.worth(1, 'Suco'), '- missing', 'a box of unknown size');
update public.item_packages set quantity = 12, quantity_status = 'real' where id = pg_temp.box('Suco');
select is(pg_temp.worth(1, 'Suco'), '72.00 real', 'answered: it is filled, and nothing typed changed');
select is(pg_temp.chain(1, 'Suco'), '2', 'on the line itself');

-- ---------------------------------------------------------------------------
-- Places, and an answer that was still on a phone
-- ---------------------------------------------------------------------------

select pg_temp.new_case();
insert into public.stock_places (id, company_id, name, position) values
  (pg_temp.place(1), pg_temp.company(), 'Bar', 1), (pg_temp.place(2), pg_temp.company(), 'Câmara fria', 2);
select pg_temp.bought('Cerveja', 24, 96), pg_temp.bought('Vinho', 24, 1200);
insert into public.stock_counts (id, company_id, count_date) values (pg_temp.count_id(1), pg_temp.company(), '2026-11-30');
select pg_temp.save(1, 'Cerveja', pg_temp.boxes('Cerveja', 1), null, place => 1),
  pg_temp.save(1, 'Vinho', pg_temp.boxes('Vinho', 1), null, place => 1),
  pg_temp.save(1, 'Vinho', pg_temp.boxes('Vinho', 1), null, place => 2);
-- The wine leaves the bar while the count is open, and its line there goes along.
update public.stock_place_items set removed_at = now() where item_id = pg_temp.item('Vinho') and place_id = pg_temp.place(1);
update public.stock_counts set finished_at = now() where id = pg_temp.count_id(1);

select is(pg_temp.save(1, 'Cerveja', pg_temp.boxes('Cerveja', 2), null, place => 2), 'saved', 'a late answer in another place');
select is(
  (select string_agg(coalesce(p.name, '-') || ' ' || coalesce(l.reason::text, 'first'), ', ' order by p.position)
   from public.stock_count_lines l left join public.stock_places p on p.id = l.place_id
   where l.count_id = pg_temp.count_id(1) and l.item_id = pg_temp.item('Cerveja')),
  'Bar first, Câmara fria late', 'is a line of its own there');
select is(
  (select count(*) from public.stock_place_items where item_id = pg_temp.item('Cerveja') and place_id = pg_temp.place(2)),
  0::bigint, 'and does not put the item in that place');
select is(
  (select base_quantity::float::text from public.stock_count_item_totals where count_id = pg_temp.count_id(1) and item_id = pg_temp.item('Cerveja')),
  '36', 'both add up');
select is(pg_temp.save(1, 'Vinho', pg_temp.boxes('Vinho', 1), null, place => 1), 'saved',
  'the bar, where the wine was taken out while it was open');
select is(
  (select string_agg(coalesce(l.reason::text, 'first') || case when l.removed_at is not null then ' out' else '' end, ' > ' order by l.replaces_id nulls first)
   from public.stock_count_lines l where l.count_id = pg_temp.count_id(1) and l.item_id = pg_temp.item('Vinho') and l.place_id = pg_temp.place(1)),
  'first out > late', 'goes over the line that was taken out');
select is(pg_temp.worth(1, 'Vinho'), '1200.00 real', 'and counts: 2 boxes');

-- While a count is open, the same answer still moves from no place into one.
select pg_temp.bought('Suco', 12, 60);
insert into public.stock_counts (id, company_id, count_date) values (pg_temp.count_id(2), pg_temp.company(), '2026-12-31');
select is(pg_temp.save(2, 'Suco', pg_temp.boxes('Suco', 1), null), 'saved', 'counted with no place');
select is(pg_temp.save(2, 'Suco', pg_temp.boxes('Suco', 1), pg_temp.boxes('Suco', 1), place => 1), 'saved',
  'the same answer, now in the bar');
select is(
  (select string_agg(coalesce(p.name, '-'), ', ') from public.stock_count_lines l
   left join public.stock_places p on p.id = l.place_id
   where l.count_id = pg_temp.count_id(2) and l.item_id = pg_temp.item('Suco') and l.removed_at is null),
  'Bar', 'the line moves');

-- ---------------------------------------------------------------------------
-- Who can and who cannot
-- ---------------------------------------------------------------------------

select is(
  (select string_agg(g.privilege_type || ' ' || g.column_name, ',' order by g.privilege_type, g.column_name)
   from information_schema.column_privileges g
   where g.table_schema = 'public' and g.table_name = 'stock_count_lines' and g.grantee in ('PUBLIC', 'anon', 'authenticated', 'service_role')
     and g.privilege_type <> 'SELECT'),
  'INSERT company_id,INSERT count_id,INSERT item_id,INSERT note,INSERT place_id,INSERT reason,INSERT replaces_id,UPDATE place_id,UPDATE removed_at',
  'nobody writes when or by whom');
select is(
  (select count(*) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname ~ '^stock_' and (p.prosecdef
     or has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('service_role', p.oid, 'execute'))),
  0::bigint, 'no security definer, and nothing for anon or service_role');

-- Written before signing in: some of them cannot read the items.
create temp table five as select pg_temp.boxes('Cerveja', 5) as answer, pg_temp.boxes('Cerveja', 1) as seen;
grant select on five to authenticated;
create function pg_temp.five(who text) returns text language sql as $$
  select is(pg_temp.save(1, 'Cerveja', f.answer, f.seen, 'typed_wrong', place => 1), 'taken', who || ' corrects nothing')
  from five f;
$$;

set local role authenticated;
select pg_temp.sign_in(pg_temp.id('0011', 3));
select pg_temp.five('the manager');
select is(pg_temp.undo(1, 'Vinho', 1), 0, 'nor undoes');
select pg_temp.sign_in(pg_temp.id('0011', 4));
select pg_temp.five('the chef');
select is(pg_temp.undo(1, 'Vinho', 1), 0, 'nor undoes');
select pg_temp.sign_in(pg_temp.id('0022', 1));
select pg_temp.five('the owner of another company');
select is((select count(*) from public.stock_count_closing_value(pg_temp.company(), pg_temp.count_id(1))), 0::bigint, 'and reads no value');
select pg_temp.sign_in(pg_temp.id('0033', 1));
select pg_temp.five('somebody with no company');
set local role anon;
select throws_ok($$select * from public.stock_count_closing_value(null, null)$$, '42501', null, 'anon: refused');
reset role;
select is(pg_temp.chain(1, 'Cerveja'), '1 > 2 late', 'nothing changed: 1 box in the bar, 2 in the cold room');

select pg_temp.sign_in(pg_temp.id('0011', 2));
set local role authenticated;
select is(pg_temp.undo(1, 'Vinho', 1), 1, 'the admin undoes');
reset role;

select * from finish();
rollback;
