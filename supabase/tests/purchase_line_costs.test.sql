-- #69: purchase_line_costs and the cost in last_purchases. Who reads it, the
-- worked examples of docs/unit-cases.md (section 7), the rounding, an invoice
-- that does not add up, correcting and cancelling.
begin;

select no_plan();

-- Synthetic setup (as postgres): company A with the four roles, company B with
-- one owner, and one signed-in person with no company.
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

-- Ovo in a box of 360 and Leite in a pack of 12 L, from one supplier.
insert into public.items (id, company_id, name, kind, base_unit, unit_size_status) values
  ('7e570000-0000-0000-01aa-000000000001', '7e570000-0000-0000-00aa-000000000001', 'Ovo', 'purchased', 'un', 'missing'),
  ('7e570000-0000-0000-01aa-000000000002', '7e570000-0000-0000-00aa-000000000001', 'Leite', 'purchased', 'ml', null);
insert into public.item_packages (id, company_id, item_id, name, quantity, quantity_status) values
  ('7e570000-0000-0000-02aa-000000000001', '7e570000-0000-0000-00aa-000000000001', '7e570000-0000-0000-01aa-000000000001', 'Caixa', 360, 'real'),
  ('7e570000-0000-0000-02aa-000000000002', '7e570000-0000-0000-00aa-000000000001', '7e570000-0000-0000-01aa-000000000002', 'Fardo', 12000, 'real');
insert into public.suppliers (id, company_id, name) values
  ('7e570000-0000-0000-03aa-000000000001', '7e570000-0000-0000-00aa-000000000001', 'Atacado Exemplo');
insert into public.supplier_items (id, company_id, supplier_id, item_id, package_id) values
  ('7e570000-0000-0000-04aa-000000000001', '7e570000-0000-0000-00aa-000000000001', '7e570000-0000-0000-03aa-000000000001', '7e570000-0000-0000-01aa-000000000001', '7e570000-0000-0000-02aa-000000000001'),
  ('7e570000-0000-0000-04aa-000000000002', '7e570000-0000-0000-00aa-000000000001', '7e570000-0000-0000-03aa-000000000001', '7e570000-0000-0000-01aa-000000000002', '7e570000-0000-0000-02aa-000000000002');

create function pg_temp.sign_in(user_id text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', user_id, 'role', 'authenticated')::text, true);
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
    'description', case when product is null then 'Detergente' end,
    'quantity', quantity::text, 'value', value::text
  ) || extra;
$$;

-- save_purchase, with the deferred checks at once, as at the end of a request.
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

-- The shares of an invoice, in the order of its lines.
create function pg_temp.shares(n int) returns text language sql as $$
  select string_agg(c.extra_share::text, ' ' order by l.position)
  from public.purchase_line_costs c join public.purchase_lines l on l.id = c.line_id
  where c.purchase_id = pg_temp.id('05aa', n);
$$;
-- "net cost price per egg" of the last purchase of an item.
create function pg_temp.last(item int) returns text language sql as $$
  select string_agg(net_total || ' ' || cost_total || ' ' || round(cost_total / base_quantity, 4), ', ' order by net_total)
  from public.last_purchases(pg_temp.id('00aa', 1), array[pg_temp.id('01aa', item)]);
$$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------

select is(
  (select string_agg(grantee || ' ' || privilege_type, ',')
   from information_schema.role_table_grants
   where table_schema = 'public' and table_name = 'purchase_line_costs'
     and grantee in ('PUBLIC', 'anon', 'authenticated', 'service_role')),
  'authenticated SELECT', 'only select, only to authenticated');
select ok(
  (select 'security_invoker=true' = any (reloptions) from pg_class where oid = 'public.purchase_line_costs'::regclass),
  'it reads with the rights of the person');

set local role authenticated;
select pg_temp.sign_in('7e570000-0000-0000-0011-000000000001');

-- ---------------------------------------------------------------------------
-- The worked examples
-- ---------------------------------------------------------------------------

-- 7k. Freight, ST and a discount.
create temp table three as
select jsonb_build_array(
  pg_temp.line(1, 1, 2, 576), pg_temp.line(2, 2, 2, 108), pg_temp.line(3, null, null, 36)) as lines;
select is(
  pg_temp.save(1, null, 756, lines, '{"freight": "30", "charges": "24", "discount": "18"}'), 'created', '7k. saved') from three;
select is(pg_temp.shares(1), '28.80 5.40 1.80', '7k. each line takes its part, what is not an item too');
select is(pg_temp.last(1), '576.00 604.80 0.8400', '7k. the eggs cost R$ 0.84, and the net value is still there');
select is(pg_temp.last(2), '108.00 113.40 0.0047', '7k. the milk');
select is(
  (select sum(cost_total) from public.purchase_line_costs where purchase_id = pg_temp.id('05aa', 1)),
  756.00, '7k. the costs add up to the total');

-- 7b and 7c. Only a discount, and only freight and charges.
select pg_temp.save(2, null, 518.40, jsonb_build_array(pg_temp.line(10, 1, 2, 576)), '{"discount": "57.60", "invoice_date": "2026-01-11"}');
select is(pg_temp.last(1), '576.00 518.40 0.7200', '7b. discount on the whole invoice');
select pg_temp.save(3, null, 608, jsonb_build_array(pg_temp.line(11, 1, 2, 576)), '{"freight": "20", "charges": "12", "invoice_date": "2026-01-12"}');
select is(pg_temp.last(1), '576.00 608.00 0.8444', '7c. freight and charges');

-- 7l. The rounding goes to the largest line, and to the first of two equal.
select pg_temp.save(4, null, 310, jsonb_build_array(
  pg_temp.line(20, null, null, 100), pg_temp.line(21, null, null, 100), pg_temp.line(22, null, null, 100)), '{"freight": "10"}');
select is(pg_temp.shares(4), '3.34 3.33 3.33', '7l. equal lines: the first one takes the cent');
select pg_temp.save(5, null, 45, jsonb_build_array(
  pg_temp.line(23, null, null, 10), pg_temp.line(24, null, null, 35), pg_temp.line(25, null, null, 10)), '{"discount": "10"}');
select is(pg_temp.shares(5), '-1.82 -6.36 -1.82', '7l. a discount, with the rounding in the largest');
select pg_temp.save(6, null, 1000.01, (select jsonb_agg(pg_temp.line(1000 + n, null, null, n)) from generate_series(1, 44) as n),
  '{"freight": "10.01"}');
select is(
  (select sum(extra_share) from public.purchase_line_costs where purchase_id = pg_temp.id('05aa', 6)),
  10.01, '7l. many lines: to the cent');

-- Freight and discount of the same value: nothing to share.
select pg_temp.save(7, null, 200, jsonb_build_array(pg_temp.line(26, null, null, 150), pg_temp.line(27, null, null, 50)),
  '{"freight": "7", "discount": "7"}');
select is(pg_temp.shares(7), '0.00 0.00', 'extras that cancel out');

-- 7n. Free goods.
select pg_temp.save(8, null, 596, jsonb_build_array(pg_temp.line(30, 1, 2, 576), pg_temp.line(31, 1, 1, 0)),
  '{"freight": "20", "invoice_date": "2026-01-13"}');
select is(pg_temp.shares(8), '20.00 0.00', '7n. what was free takes nothing');
select is(pg_temp.last(1), '576.00 596.00 0.8278', '7n. and is still no price');
select is(pg_temp.save(9, null, 20, jsonb_build_array(pg_temp.line(32, 1, 1, 0)), '{"freight": "20", "invoice_date": "2026-01-14"}'),
  'created', '7n. everything free, with freight');
select is(
  (select extra_share || ' ' || cost_total || ' ' || adds_up from public.purchase_line_costs where purchase_id = pg_temp.id('05aa', 9)),
  '0 0.00 true', '7n. nothing to share by');
select is(pg_temp.last(1), '576.00 596.00 0.8278', '7n. the price before it stays');

-- ---------------------------------------------------------------------------
-- 7m. Only when the invoice adds up
-- ---------------------------------------------------------------------------

-- The same invoice with the freight or the discount typed wrong, on a later day.
create function pg_temp.wrong(n int, extras jsonb) returns text language sql as $$
  select pg_temp.save(n, null, 756, jsonb_build_array(
    pg_temp.line(n * 10, 1, 2, 576), pg_temp.line(n * 10 + 1, 2, 2, 108), pg_temp.line(n * 10 + 2, null, null, 36)),
    '{"freight": "30", "charges": "24", "discount": "18", "state": "to_check"}'
      || jsonb_build_object('invoice_date', '2026-02-01'::date + n) || extras);
$$;
select is(pg_temp.wrong(10, '{"freight": "3000"}'), 'created', '7m. freight of 3,000.00');
select is(pg_temp.last(1), '576.00 576.00 0.8000', '7m. reaches no price');
select is(pg_temp.wrong(11, '{"discount": "700"}'), 'created', '7m. discount of 700.00');
select is(pg_temp.last(1), '576.00 576.00 0.8000', '7m. reaches no price');
select is(pg_temp.wrong(12, '{"discount": "1800"}'), 'created', '7m. discount larger than the invoice');
select is(pg_temp.last(1), '576.00 576.00 0.8000', '7m. no price below zero');
select is(pg_temp.shares(12), '0 0 0', '7m. nothing is shared');
select ok((select not bool_or(adds_up) from public.purchase_line_costs where purchase_id = pg_temp.id('05aa', 12)), '7m. and the view says why');

select is(
  pg_temp.save(12, 1, 756, jsonb_build_array(
    pg_temp.line(120, 1, 2, 576), pg_temp.line(121, 2, 2, 108), pg_temp.line(122, null, null, 36)),
    '{"freight": "30", "charges": "24", "discount": "18", "invoice_date": "2026-02-13"}'),
  'corrected', '7m. corrected, it adds up');
select is(pg_temp.last(1), '576.00 604.80 0.8400', '7m. and the shares are there');

-- It adds up, and has a price with no answer: shared, and the line in doubt is
-- no price.
select pg_temp.save(13, null, 756, jsonb_build_array(
  pg_temp.line(130, 1, 2, 576, '{"in_doubt": true}'), pg_temp.line(131, 2, 2, 108), pg_temp.line(132, null, null, 36)),
  '{"freight": "36", "state": "to_check", "invoice_date": "2026-02-20"}');
select is(pg_temp.shares(13), '28.80 5.40 1.80', 'to check, but it adds up: shared');
select is(pg_temp.last(1), '576.00 604.80 0.8400', 'a line in doubt is still no price');
select is(
  (select cost_total || ' ' || state || ' ' || adds_up from public.last_purchases(pg_temp.id('00aa', 1), array[pg_temp.id('01aa', 2)])),
  '113.40 to_check true', 'the other line is, with its part');

-- ---------------------------------------------------------------------------
-- Correcting, taking out, cancelling
-- ---------------------------------------------------------------------------

create temp table sent as
select jsonb_build_array(pg_temp.line(140, 1, 2, 576), pg_temp.line(141, 2, 2, 144)) as both_lines,
  jsonb_build_array(pg_temp.line(140, 1, 2, 576)) as one_line;
select pg_temp.save(14, null, 756, both_lines, '{"freight": "36"}') from sent;
select is(pg_temp.shares(14), '28.80 7.20', 'before');
select pg_temp.save(14, 1, 792, both_lines, '{"freight": "72"}') from sent;
select is(pg_temp.shares(14), '57.60 14.40', 'another freight');
select pg_temp.save(14, 2, 648, one_line, '{"freight": "72"}') from sent;
select is(pg_temp.shares(14), '72.00', 'one line out: the other takes all');
select pg_temp.save(14, 3, 792, both_lines, '{"freight": "72"}') from sent;
select is(pg_temp.shares(14), '57.60 14.40', 'and the undo');
select pg_temp.save(14, 4, 792, jsonb_build_array(pg_temp.line(140, 1, 2, 360), pg_temp.line(141, 2, 2, 360)), '{"freight": "72"}');
select is(pg_temp.shares(14), '36.00 36.00', 'other values of the lines');

-- A cancelled invoice is not in the view, so nobody adds it up by accident.
update public.purchases set cancelled_at = now() where id = pg_temp.id('05aa', 14);
select is(pg_temp.shares(14), null, 'cancelled: not in the view');
select is((select count(*) from public.purchase_lines where purchase_id = pg_temp.id('05aa', 14) and removed_at is null), 2::bigint, 'its lines are still in the table');
update public.purchases set cancelled_at = null where id = pg_temp.id('05aa', 14);
select is(pg_temp.shares(14), '36.00 36.00', 'brought back');

-- ---------------------------------------------------------------------------
-- Who reads it
-- ---------------------------------------------------------------------------

select throws_ok(
  $$update public.purchase_line_costs set extra_share = 0$$, null, null, 'the owner does not write it');
create function pg_temp.reads() returns text language sql as $$
  select count(*) || ' ' || coalesce(pg_temp.last(2), '-') from public.purchase_line_costs where purchase_id = pg_temp.id('05aa', 1);
$$;
select pg_temp.sign_in('7e570000-0000-0000-0011-000000000002');
select is(pg_temp.reads(), '3 108.00 113.40 0.0047', 'admin of the company reads it');
select pg_temp.sign_in('7e570000-0000-0000-0011-000000000003');
select is(pg_temp.reads(), '3 108.00 113.40 0.0047', 'manager of the company reads it');
select pg_temp.sign_in('7e570000-0000-0000-0011-000000000004');
select is(pg_temp.reads(), '3 108.00 113.40 0.0047', 'chef of the company reads it');
select pg_temp.sign_in('7e570000-0000-0000-0022-000000000001');
select is(pg_temp.reads(), '0 -', 'the owner of another company reads nothing');
select is((select count(*) from public.purchase_line_costs), 0::bigint, 'nothing at all');
select pg_temp.sign_in('7e570000-0000-0000-0033-000000000001');
select is((select count(*) from public.purchase_line_costs), 0::bigint, 'nor somebody with no company');
set local role anon;
select throws_ok($$select * from public.purchase_line_costs$$, '42501', null, 'anon: refused');

select * from finish();
rollback;
