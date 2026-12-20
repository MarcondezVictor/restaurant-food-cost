-- R23: places, stock counts, save_count_lines and the totals. Who can and who
-- cannot, links, what the database calculates, closing, cancelling, moving
-- between places, two people with different answers.
-- pgTAP runs in one session: two people saving at the same time is not
-- covered here (checked by hand, see the PR of #67).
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

-- Ovo (1: tray of 30 nobody checked, box of 12 trays), Farinha (2: by weight),
-- Iogurte (3: boxes of 20 and of 24), Azeite (4: bottle with no size), and an
-- archived one (5).
insert into public.items (id, company_id, name, kind, base_unit, unit_size_status) values
  ('7e570000-0000-0000-01aa-000000000001', '7e570000-0000-0000-00aa-000000000001', 'Ovo', 'purchased', 'un', 'missing'),
  ('7e570000-0000-0000-01aa-000000000002', '7e570000-0000-0000-00aa-000000000001', 'Farinha', 'purchased', 'g', null),
  ('7e570000-0000-0000-01aa-000000000003', '7e570000-0000-0000-00aa-000000000001', 'Iogurte', 'purchased', 'un', 'missing'),
  ('7e570000-0000-0000-01aa-000000000004', '7e570000-0000-0000-00aa-000000000001', 'Azeite', 'purchased', 'ml', null),
  ('7e570000-0000-0000-01aa-000000000005', '7e570000-0000-0000-00aa-000000000001', 'Arquivado', 'purchased', 'g', null),
  ('7e570000-0000-0000-01bb-000000000001', '7e570000-0000-0000-00bb-000000000001', 'Ovo', 'purchased', 'un', 'missing');
update public.items set archived_at = now() where id = '7e570000-0000-0000-01aa-000000000005';
insert into public.item_packages (id, company_id, item_id, name, quantity, quantity_status, of_package_id) values
  ('7e570000-0000-0000-02aa-000000000001', '7e570000-0000-0000-00aa-000000000001', '7e570000-0000-0000-01aa-000000000001', 'Bandeja', 30, 'simulated', null),
  ('7e570000-0000-0000-02aa-000000000002', '7e570000-0000-0000-00aa-000000000001', '7e570000-0000-0000-01aa-000000000001', 'Caixa', 12, 'real', '7e570000-0000-0000-02aa-000000000001'),
  ('7e570000-0000-0000-02aa-000000000003', '7e570000-0000-0000-00aa-000000000001', '7e570000-0000-0000-01aa-000000000003', 'Caixa de 20', 20, 'real', null),
  ('7e570000-0000-0000-02aa-000000000004', '7e570000-0000-0000-00aa-000000000001', '7e570000-0000-0000-01aa-000000000003', 'Caixa de 24', 24, 'real', null),
  ('7e570000-0000-0000-02aa-000000000005', '7e570000-0000-0000-00aa-000000000001', '7e570000-0000-0000-01aa-000000000004', 'Garrafa', null, 'missing', null),
  ('7e570000-0000-0000-02aa-000000000006', '7e570000-0000-0000-00aa-000000000001', '7e570000-0000-0000-01aa-000000000004', 'Lata', 500, 'real', null);

insert into public.stock_places (id, company_id, name, position) values
  ('7e570000-0000-0000-07aa-000000000001', '7e570000-0000-0000-00aa-000000000001', 'Câmara fria', 1),
  ('7e570000-0000-0000-07aa-000000000002', '7e570000-0000-0000-00aa-000000000001', 'Bar', 2),
  ('7e570000-0000-0000-07bb-000000000001', '7e570000-0000-0000-00bb-000000000001', 'Câmara fria', 1);

-- One count of each company, with one line. The one of A is cancelled later.
insert into public.stock_counts (id, company_id, count_date) values
  ('7e570000-0000-0000-08aa-000000000001', '7e570000-0000-0000-00aa-000000000001', '2026-01-01'),
  ('7e570000-0000-0000-08bb-000000000001', '7e570000-0000-0000-00bb-000000000001', '2026-01-01');
insert into public.stock_count_lines (id, company_id, count_id, item_id, place_id) values
  ('7e570000-0000-0000-09aa-000000000001', '7e570000-0000-0000-00aa-000000000001', '7e570000-0000-0000-08aa-000000000001', '7e570000-0000-0000-01aa-000000000002', null),
  ('7e570000-0000-0000-09bb-000000000001', '7e570000-0000-0000-00bb-000000000001', '7e570000-0000-0000-08bb-000000000001', '7e570000-0000-0000-01bb-000000000001', null),
  ('7e570000-0000-0000-09bb-000000000002', '7e570000-0000-0000-00bb-000000000001', '7e570000-0000-0000-08bb-000000000001', '7e570000-0000-0000-01bb-000000000001', '7e570000-0000-0000-07bb-000000000001');
insert into public.stock_count_amounts (company_id, line_id, item_id, quantity) values
  ('7e570000-0000-0000-00aa-000000000001', '7e570000-0000-0000-09aa-000000000001', '7e570000-0000-0000-01aa-000000000002', 100),
  ('7e570000-0000-0000-00bb-000000000001', '7e570000-0000-0000-09bb-000000000001', '7e570000-0000-0000-01bb-000000000001', 100);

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

-- Short ids: id('08aa', 1).
create function pg_temp.id(kind text, n int) returns uuid language sql as $$
  select ('7e570000-0000-0000-' || kind || '-' || lpad(n::text, 12, '0'))::uuid;
$$;

-- An answer in short: 'loose:500 2:1' is 500 loose and 1 of package 2.
create function pg_temp.typed(answer text) returns jsonb language sql as $$
  select jsonb_object_agg(
    case split_part(one, ':', 1) when 'loose' then 'loose' else pg_temp.id('02aa', split_part(one, ':', 1)::int)::text end,
    split_part(one, ':', 2))
  from regexp_split_to_table(answer, ' ') as one;
$$;
create function pg_temp.ans(item int, answer text, seen text default null) returns jsonb language sql as $$
  select jsonb_build_object('item_id', pg_temp.id('01aa', item), 'answer', pg_temp.typed(answer), 'seen', pg_temp.typed(seen),
    'unit', (array['un', 'g', 'un', 'ml', 'g', 'g'])[item]);
$$;

-- save_count_lines for company A, in short: 'saved', or 'saved 2:changed' when
-- item 2 is a conflict. `place` null: no place.
create function pg_temp.save(n int, place int, variadic answers jsonb[]) returns text language sql as $$
  select (r ->> 'result')
    || case when (r ->> 'finished')::boolean then ' finished' else '' end
    || coalesce((
      select string_agg(' ' || right(c ->> 'item_id', 1) || ':' || (c ->> 'why'), '')
      from jsonb_array_elements(r -> 'conflicts') as c), '')
  from public.save_count_lines(
    pg_temp.id('00aa', 1), pg_temp.id('08aa', n),
    case when place is not null then pg_temp.id('07aa', place) end,
    to_jsonb(answers)) as r;
$$;

-- "counted|base|status" of an item in a place, or of all its places.
create function pg_temp.line(n int, item int, place int) returns text language sql as $$
  select is_counted || '|' || coalesce(trim_scale(base_quantity)::text, '-') || '|' || base_quantity_status
  from public.stock_count_line_totals
  where count_id = pg_temp.id('08aa', n) and item_id = pg_temp.id('01aa', item)
    and place_id is not distinct from case when place is not null then pg_temp.id('07aa', place) end;
$$;
create function pg_temp.total(n int, item int) returns text language sql as $$
  select is_counted || '|' || coalesce(trim_scale(base_quantity)::text, '-') || '|' || base_quantity_status
  from public.stock_count_item_totals
  where count_id = pg_temp.id('08aa', n) and item_id = pg_temp.id('01aa', item);
$$;
create function pg_temp.summary(n int) returns text language sql as $$
  select items || '|' || not_counted || '|' || size_unknown
  from public.stock_count_summaries where count_id = pg_temp.id('08aa', n);
$$;
create function pg_temp.start(n int, day date) returns void language sql as $$
  insert into public.stock_counts (id, company_id, count_date)
  values (pg_temp.id('08aa', n), pg_temp.id('00aa', 1), day);
$$;
create function pg_temp.finish(n int) returns int language sql as $$
  select pg_temp.rows_of(format('update public.stock_counts set finished_at = now() where id = %L', pg_temp.id('08aa', n)));
$$;
create function pg_temp.cancel(n int) returns int language sql as $$
  select pg_temp.rows_of(format('update public.stock_counts set cancelled_at = now() where id = %L', pg_temp.id('08aa', n)));
$$;

-- ---------------------------------------------------------------------------
-- RLS and grants
-- ---------------------------------------------------------------------------

create temp table r23 (name text, updatable text);
grant select on r23 to authenticated;
insert into r23 values
  ('stock_places', 'archived_at,name,position'),
  ('stock_place_items', 'removed_at'),
  ('stock_counts', 'cancelled_at,count_date,finished_at'),
  ('stock_count_lines', 'place_id,removed_at'),
  ('stock_count_amounts', 'quantity');

select ok(c.relrowsecurity, 'RLS on ' || r23.name)
from r23 join pg_class c on c.oid = ('public.' || r23.name)::regclass;
select ok(
  not exists (
    select 1 from information_schema.role_table_grants g
    where g.table_schema = 'public'
      and (g.table_name in (select name from r23) or g.table_name in ('stock_count_line_totals', 'stock_count_item_totals', 'stock_count_summaries'))
      and (g.grantee in ('PUBLIC', 'anon', 'service_role')
        or (g.grantee = 'authenticated' and g.privilege_type <> 'SELECT'))
  ),
  'tables and views: only select, only to authenticated'
);
select ok(
  not exists (
    select 1 from information_schema.column_privileges g
    where g.table_schema = 'public' and g.table_name in (select name from r23)
      and g.grantee in ('PUBLIC', 'anon', 'service_role')
  ),
  'no column grant to anon or service_role'
);
select is(
  (select string_agg(g.column_name, ',' order by g.column_name)
   from information_schema.column_privileges g
   where g.table_schema = 'public' and g.table_name = r23.name
     and g.grantee = 'authenticated' and g.privilege_type = 'UPDATE'),
  r23.updatable, 'what can be updated in ' || r23.name)
from r23;
select is(
  (select string_agg(g.column_name, ',' order by g.column_name)
   from information_schema.column_privileges g
   where g.table_schema = 'public' and g.table_name = 'stock_count_amounts'
     and g.grantee = 'authenticated' and g.privilege_type = 'INSERT'),
  'company_id,item_id,line_id,package_id,quantity', 'what is calculated cannot be inserted'
);
select ok(
  (select bool_and('security_invoker=true' = any (c.reloptions)) from pg_class c
   where c.oid in ('public.stock_count_line_totals'::regclass, 'public.stock_count_item_totals'::regclass, 'public.stock_count_summaries'::regclass)),
  'the views read with the rights of the person'
);
select ok(
  not exists (
    select 1 from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in (
        'stock_count_amounts_base_quantity', 'fill_missing_stock_count_amounts',
        'items_base_unit_locked_by_counts', 'stock_place_items_stamp_removed_at',
        'stock_place_items_follow', 'stock_count_lines_guard', 'stock_counts_stamp',
        'stock_counts_write_not_counted')
      and has_function_privilege('authenticated', p.oid, 'execute')
  ),
  'nobody calls the trigger functions directly'
);
select ok(
  not exists (
    select 1 from pg_proc p, unnest(array['anon', 'service_role']) as who
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('stock_answer', 'save_count_lines')
      and has_function_privilege(who, p.oid, 'execute')
  ),
  'anon and service_role call none of the functions'
);
select ok(
  not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prosecdef),
  'no security definer outside of access'
);

set local role authenticated;

-- ---------------------------------------------------------------------------
-- owner and admin of A: everything but deleting
-- ---------------------------------------------------------------------------

select pg_temp.sign_in('7e570000-0000-0000-0011-000000000001');
select is(pg_temp.cancel(1), 1, 'the first count steps aside');

create function pg_temp.writes(who text, n int) returns setof text language plpgsql as $$
declare
  t text;
  place uuid := pg_temp.id('07aa', n);
  counted uuid := pg_temp.id('08aa', n);
begin
  for t in select name from r23 loop
    return next ok((select pg_temp.rows_of(format('select 1 from public.%I where company_id = pg_temp.id(''00bb'', 1)', t))) = 0, who || ' reads nothing of B in ' || t);
    return next throws_ok(format('delete from public.%I', t), '42501', null, who || ' cannot delete from ' || t);
  end loop;
  return next lives_ok(format($q$insert into public.stock_places (id, company_id, name, position) values (%L, pg_temp.id('00aa', 1), %L, 9)$q$, place, who), who || ' creates a place');
  return next is(pg_temp.rows_of(format('update public.stock_places set name = name || ''!'', position = 8 where id = %L', place)), 1, who || ' renames and reorders');
  return next lives_ok(format($q$select pg_temp.start(%s, '2026-02-01'::date + %s)$q$, n, n), who || ' starts a count');
  return next is(pg_temp.save(n, n, pg_temp.ans(1, 'loose:5')), 'saved', who || ' saves an answer');
  return next is(pg_temp.save(n, n, pg_temp.ans(1, 'loose:6', 'loose:5')), 'saved', who || ' corrects it');
  return next is(pg_temp.rows_of(format('update public.stock_place_items set removed_at = now() where place_id = %L', place)), 1, who || ' takes an item out of a place');
  return next is(pg_temp.rows_of(format('update public.stock_place_items set removed_at = null where place_id = %L', place)), 1, who || ' brings it back');
  return next is(pg_temp.finish(n), 1, who || ' closes the count');
  return next is(pg_temp.cancel(n), 1, who || ' cancels it');
  return next is(pg_temp.rows_of(format('update public.stock_counts set cancelled_at = null where id = %L', counted)), 1, who || ' brings it back');
  return next is(pg_temp.rows_of(format('update public.stock_places set archived_at = now() where id = %L', place)), 1, who || ' archives a place');
end;
$$;

select pg_temp.writes('owner', 11);
select pg_temp.sign_in('7e570000-0000-0000-0011-000000000002');
select pg_temp.writes('admin', 12);

-- ---------------------------------------------------------------------------
-- manager and chef read; the owner of B and an outsider see nothing
-- ---------------------------------------------------------------------------

create function pg_temp.cannot_write(who text, reads boolean) returns setof text language plpgsql as $$
declare
  t text;
begin
  for t in select name from r23 union all select unnest(array['stock_count_line_totals', 'stock_count_item_totals', 'stock_count_summaries']) loop
    return next is(pg_temp.rows_of(format('select 1 from public.%I where company_id = pg_temp.id(''00aa'', 1)', t)) > 0, reads, who || ' reads A in ' || t || ': ' || reads);
  end loop;
  for t in select name from r23 loop
    return next throws_ok(format('delete from public.%I', t), '42501', null, who || ' cannot delete from ' || t);
  end loop;
  return next throws_ok($q$insert into public.stock_places (company_id, name, position) values (pg_temp.id('00aa', 1), 'Outro', 3)$q$, '42501', null, who || ' cannot create a place');
  return next throws_ok($q$insert into public.stock_place_items (company_id, place_id, item_id) values (pg_temp.id('00aa', 1), pg_temp.id('07aa', 1), pg_temp.id('01aa', 1))$q$, '42501', null, who || ' cannot put an item in a place');
  return next throws_ok($q$select pg_temp.start(90, '2026-03-01')$q$, '42501', null, who || ' cannot start a count');
  return next throws_ok($q$insert into public.stock_count_lines (company_id, count_id, item_id) values (pg_temp.id('00aa', 1), pg_temp.id('08aa', 11), pg_temp.id('01aa', 5))$q$, '42501', null, who || ' cannot insert a line');
  return next throws_ok($q$insert into public.stock_count_amounts (company_id, line_id, item_id, quantity) values (pg_temp.id('00aa', 1), pg_temp.id('09aa', 1), pg_temp.id('01aa', 2), 1)$q$, '42501', null, who || ' cannot insert an amount');
  return next is(pg_temp.rows_of($q$update public.stock_places set name = 'x' where company_id = pg_temp.id('00aa', 1)$q$), 0, who || ' renames no place');
  return next is(pg_temp.rows_of($q$update public.stock_place_items set removed_at = now() where company_id = pg_temp.id('00aa', 1)$q$), 0, who || ' takes nothing out of a place');
  return next is(pg_temp.rows_of($q$update public.stock_counts set cancelled_at = now() where company_id = pg_temp.id('00aa', 1)$q$), 0, who || ' cancels no count');
  return next is(pg_temp.rows_of($q$update public.stock_counts set finished_at = now() where company_id = pg_temp.id('00aa', 1)$q$), 0, who || ' closes no count');
  return next is(pg_temp.rows_of($q$update public.stock_count_lines set removed_at = now() where company_id = pg_temp.id('00aa', 1)$q$), 0, who || ' takes no line out');
  return next is(pg_temp.rows_of($q$update public.stock_count_amounts set quantity = 1 where company_id = pg_temp.id('00aa', 1)$q$), 0, who || ' changes no amount');
  return next is(pg_temp.save(11, null, pg_temp.ans(2, 'loose:1')), 'taken', who || ' saves nothing with save_count_lines');
end;
$$;

select pg_temp.sign_in('7e570000-0000-0000-0011-000000000003');
select pg_temp.cannot_write('manager', true);
select pg_temp.sign_in('7e570000-0000-0000-0011-000000000004');
select pg_temp.cannot_write('chef', true);
select pg_temp.sign_in('7e570000-0000-0000-0022-000000000001');
select pg_temp.cannot_write('owner of B', false);
select pg_temp.sign_in('7e570000-0000-0000-0033-000000000001');
select pg_temp.cannot_write('a person with no company', false);

reset role;
set local role anon;
select throws_ok('select 1 from public.' || t, '42501', null, 'anon cannot read ' || t)
from unnest(array['stock_places', 'stock_place_items', 'stock_counts', 'stock_count_lines', 'stock_count_amounts', 'stock_count_line_totals', 'stock_count_item_totals', 'stock_count_summaries']) as t;
select throws_ok(
  $$select public.save_count_lines(gen_random_uuid(), gen_random_uuid(), null, '[]')$$,
  '42501', null, 'anon cannot call save_count_lines');
reset role;

set local role authenticated;
select pg_temp.sign_in('7e570000-0000-0000-0011-000000000001');

-- ---------------------------------------------------------------------------
-- Links: the same company, the same item
-- ---------------------------------------------------------------------------

select pg_temp.start(20, '2026-03-01');
select throws_ok(q, '23503', null, why) from (values
  ($$insert into public.stock_place_items (company_id, place_id, item_id) values (pg_temp.id('00aa', 1), pg_temp.id('07bb', 1), pg_temp.id('01aa', 1))$$, 'an item of A in a place of B: refused'),
  ($$insert into public.stock_place_items (company_id, place_id, item_id) values (pg_temp.id('00aa', 1), pg_temp.id('07aa', 1), pg_temp.id('01bb', 1))$$, 'an item of B in a place of A: refused'),
  ($$insert into public.stock_count_lines (company_id, count_id, item_id) values (pg_temp.id('00aa', 1), pg_temp.id('08bb', 1), pg_temp.id('01aa', 1))$$, 'a line in a count of B: refused'),
  ($$insert into public.stock_count_lines (company_id, count_id, item_id) values (pg_temp.id('00aa', 1), pg_temp.id('08aa', 20), pg_temp.id('01bb', 1))$$, 'a line with an item of B: refused'),
  ($$insert into public.stock_count_lines (company_id, count_id, item_id, place_id) values (pg_temp.id('00aa', 1), pg_temp.id('08aa', 20), pg_temp.id('01aa', 1), pg_temp.id('07bb', 1))$$, 'a line in a place of B: refused'),
  ($$insert into public.stock_count_amounts (company_id, line_id, item_id, quantity) values (pg_temp.id('00aa', 1), pg_temp.id('09bb', 2), pg_temp.id('01bb', 1), 1)$$, 'an amount in a line of B: refused'),
  ($$insert into public.stock_count_amounts (company_id, line_id, item_id, package_id, quantity) values (pg_temp.id('00aa', 1), pg_temp.id('09aa', 1), pg_temp.id('01aa', 1), pg_temp.id('02aa', 1), 1)$$, 'an amount of another item in a line: refused'),
  ($$insert into public.stock_count_amounts (company_id, line_id, item_id, package_id, quantity) values (pg_temp.id('00aa', 1), pg_temp.id('09aa', 1), pg_temp.id('01aa', 2), pg_temp.id('02aa', 1), 1)$$, 'a package of another item: refused'),
  ($$select pg_temp.save(20, null, pg_temp.ans(2, '1:1'))$$, 'nor through save_count_lines')
) as t (q, why);

-- ---------------------------------------------------------------------------
-- What a row may have
-- ---------------------------------------------------------------------------

select throws_ok(
  format('select pg_temp.save(20, null, pg_temp.ans(%s, %L))', item, answer),
  '23514', null, 'refused: ' || answer)
from (values
  (1, 'loose:NaN'), (1, 'loose:-1'), (1, 'loose:10000001'), (1, 'loose:0.0000001'), (1, 'loose:Infinity'),
  (1, '1:NaN'), (1, '1:-1'), (1, '1:10000001'), (1, '1:1.5')
) as t (item, answer);
select throws_ok(
  format('update public.stock_count_amounts set quantity = %L where line_id = pg_temp.id(''09aa'', 1)', bad),
  '23514', null, 'nor straight in the table: ' || bad)
from unnest(array['NaN', '-1', '10000001']) as bad;
select is(pg_temp.save(20, null, pg_temp.ans(1, 'loose:10000000 1:10000000')), 'saved', 'the limit itself is accepted');
select throws_ok(
  format('select pg_temp.start(21, %L)', bad), '23514', null, 'day of a count refused: ' || bad)
from unnest(array['infinity', '1999-12-31']) as bad;
select throws_ok(
  format('insert into public.stock_count_amounts (company_id, line_id, item_id, quantity, %s) values (pg_temp.id(''00aa'', 1), pg_temp.id(''09aa'', 1), pg_temp.id(''01aa'', 2), 1, %s)', col, val),
  '42501', null, col || ' cannot be inserted')
from (values ('base_quantity', '1'), ('base_quantity_status', $$'real'$$)) as t (col, val);
select throws_ok(
  format('update public.stock_count_amounts set %s = %s', col, val), '42501', null, col || ' cannot be updated')
from (values ('base_quantity', '1'), ('base_quantity_status', $$'real'$$), ('package_id', 'null')) as t (col, val);

-- One open, one per day.
select throws_ok($$select pg_temp.start(21, '2026-03-02')$$, '23505', null, 'a second open count: refused');
select is(pg_temp.cancel(20), 1, 'cancelled');
select is(pg_temp.save(20, null, pg_temp.ans(1, 'loose:1')), 'cancelled', 'a cancelled count takes no answer');
select throws_ok($$select pg_temp.finish(20)$$, '23514', null, 'nor is closed');
select lives_ok($$select pg_temp.start(21, '2026-03-01')$$, 'cancelling frees the day and the open one');
select throws_ok(
  $$update public.stock_counts set cancelled_at = null where id = pg_temp.id('08aa', 20)$$,
  '23505', null, 'bringing it back is refused while there is another');

-- ---------------------------------------------------------------------------
-- The quantity in base units
-- ---------------------------------------------------------------------------

select is(pg_temp.save(21, null,
  pg_temp.ans(1, '2:1 1:3 loose:4'), pg_temp.ans(2, 'loose:1500.5'),
  pg_temp.ans(3, '3:2 4:1'), pg_temp.ans(4, '5:2 6:3')), 'saved', 'every kind of answer');
select is(pg_temp.line(21, 1, null), 'true|454|simulated', '8a. box, trays and loose: 360 + 90 + 4, with the weakest status');
select is(pg_temp.line(21, 2, null), 'true|1500.5|real', 'loose only');
select is(pg_temp.line(21, 3, null), 'true|64|real', '8b. two sizes of box: 40 + 24');
select is(pg_temp.line(21, 4, null), 'true|-|missing', '8c. one size unknown: the whole item is missing, not 1,500');
select is(
  (select string_agg(coalesce(trim_scale(a.base_quantity)::text, '-'), ',' order by a.package_id)
   from public.stock_count_amounts a join public.stock_count_lines l on l.id = a.line_id
   where l.count_id = pg_temp.id('08aa', 21) and a.item_id = pg_temp.id('01aa', 4)),
  '-,1500', 'and what was typed stays visible');

-- A package corrected, and a size answered.
update public.item_packages set quantity = 10 where id = pg_temp.id('02aa', 2);
select is(pg_temp.line(21, 1, null), 'true|454|simulated', '5d. the box is corrected: the count stays');
select is(pg_temp.save(21, null, pg_temp.ans(1, '2:1 1:3 loose:4', '2:1 1:3 loose:4')), 'saved', 'the same answer again');
select is(pg_temp.line(21, 1, null), 'true|454|simulated', 'changes nothing');
select is(pg_temp.save(21, null, pg_temp.ans(1, '2:1 1:3 loose:5', '2:1 1:3 loose:4')), 'saved', 'another number');
select is(pg_temp.line(21, 1, null), 'true|455|simulated', 'calculates only that number again');
update public.stock_count_amounts set quantity = quantity
where package_id = pg_temp.id('02aa', 2) and quantity is not null
  and line_id in (select id from public.stock_count_lines where count_id = pg_temp.id('08aa', 21));
select is(pg_temp.line(21, 1, null), 'true|395|simulated', 'writing the boxes again uses the box of now');
update public.item_packages set quantity_status = 'real' where id = pg_temp.id('02aa', 1);
select is(pg_temp.line(21, 1, null), 'true|395|simulated', '5e. the status stays too');
update public.item_packages set quantity = 250, quantity_status = 'real' where id = pg_temp.id('02aa', 5);
select is(pg_temp.line(21, 4, null), 'true|2000|real', 'the size is answered: 500 + 1,500');
update public.item_packages set quantity = 900 where id = pg_temp.id('02aa', 5);
select is(pg_temp.line(21, 4, null), 'true|2000|real', 'corrected later, it stays');
update public.item_packages set quantity = null, quantity_status = 'missing' where id = pg_temp.id('02aa', 5);

-- Zero, nothing typed, and taking an answer back.
select is(pg_temp.save(21, null, pg_temp.ans(4, '5:0', '5:2 6:3')), 'saved', 'none of a package with no size');
select is(pg_temp.line(21, 4, null), 'true|0|real', '8d. none is none, whatever the size');
select is(pg_temp.save(21, null, pg_temp.ans(4, 'loose:0', '5:0')), 'saved', '"Acabou"');
select is(pg_temp.line(21, 4, null), 'true|0|real', 'is zero, and counted');
select is(pg_temp.save(21, null, pg_temp.ans(4, null, 'loose:0')), 'saved', 'the answer is taken back');
select is(pg_temp.line(21, 4, null), 'false|-|missing', '8e. not counted is not zero');
select is(
  public.save_count_lines(pg_temp.id('00aa', 1), pg_temp.id('08aa', 21), null,
    jsonb_build_array(jsonb_build_object('item_id', pg_temp.id('01aa', 4), 'answer', '{}'::jsonb)
      || jsonb_build_object('seen', null))) ->> 'result',
  'saved', 'an answer with nothing typed');
select is(pg_temp.line(21, 4, null), 'false|-|missing', 'is not counted either');

-- The unit. Farinha has no package and no supplier: only the count locks it.
select throws_ok(
  $$update public.items set base_unit = 'ml' where id = pg_temp.id('01aa', 2)$$,
  '23514', 'the base unit cannot change after the item was counted', 'a counted item keeps its unit');
select lives_ok(
  $$update public.items set base_unit = 'ml' where id = pg_temp.id('01aa', 5)$$,
  'one that was never counted may change it');
select is(pg_temp.save(21, null, pg_temp.ans(5, 'loose:2000')), 'saved 5:unit', '2,000 g typed before the change do not become 2,000 ml');
select is(pg_temp.line(21, 5, null), null, 'and nothing is stored');
select is(pg_temp.save(21, null, pg_temp.ans(2, 'loose:1500.5', 'loose:1500.5') - 'unit'), 'saved 2:unit', 'an answer that does not say its unit is not taken');

-- ---------------------------------------------------------------------------
-- Two people
-- ---------------------------------------------------------------------------

select is(pg_temp.save(21, null, pg_temp.ans(2, 'loose:900'), pg_temp.ans(3, '3:5', '3:2 4:1')), 'saved 2:changed',
  'an answer over one that was not on the screen: it comes back, and the other is saved');
select is(pg_temp.line(21, 2, null), 'true|1500.5|real', 'nothing was overwritten');
select is(pg_temp.line(21, 3, null), 'true|100|real', 'the other one is in');
select is(
  (public.save_count_lines(pg_temp.id('00aa', 1), pg_temp.id('08aa', 21), null, jsonb_build_array(pg_temp.ans(2, 'loose:900')))
    -> 'conflicts' -> 0 -> 'stored' ->> 'loose')::numeric,
  1500.5, 'the conflict says what is stored');
select is(pg_temp.save(21, null, pg_temp.ans(2, 'loose:1500.500')), 'saved', 'the same answer from two people is no conflict');
select is(pg_temp.save(21, null, pg_temp.ans(2, 'loose:900', 'loose:1500.5')), 'saved', 'once seen, it can be changed');

-- ---------------------------------------------------------------------------
-- Places
-- ---------------------------------------------------------------------------

select is(pg_temp.save(21, 1, pg_temp.ans(2, 'loose:800', 'loose:900'), pg_temp.ans(1, 'loose:10', '2:1 1:3 loose:5')), 'saved',
  'counted with no place, and then put in one');
select is(pg_temp.line(21, 2, null), null, 'the line moves');
select is(pg_temp.total(21, 2), 'true|800|real', 'and does not add up twice');
select is(
  (select string_agg(right(item_id::text, 1), ',' order by created_at) from public.stock_place_items
   where place_id = pg_temp.id('07aa', 1) and removed_at is null),
  '2,1', 'the place keeps the order they were counted in');
select is(pg_temp.save(21, 2, pg_temp.ans(2, 'loose:200')), 'saved', 'the same item in another place');
select is(pg_temp.total(21, 2), 'true|1000|real', 'adds up');
select is(pg_temp.save(21, null, pg_temp.ans(2, 'loose:1')), 'saved 2:placed', 'sent with no place, when it has one: asked again');
select is(pg_temp.save(21, 2, pg_temp.ans(1, null)), 'saved', 'nothing typed in a place');
select is((select count(*) from public.stock_place_items where place_id = pg_temp.id('07aa', 2)), 1::bigint, 'puts nothing in it');

select throws_ok(
  $$update public.stock_count_lines set removed_at = now() where count_id = pg_temp.id('08aa', 21) and place_id = pg_temp.id('07aa', 2)$$,
  '23514', 'the item is still there', 'a line does not go while the item is kept there');
select throws_ok(
  $$update public.stock_count_lines set removed_at = now() where count_id = pg_temp.id('08aa', 21) and item_id = pg_temp.id('01aa', 3)$$,
  '23514', 'the item is still there', 'nor the only one of an item with no place');
select throws_ok(
  $$update public.stock_count_lines set place_id = pg_temp.id('07aa', 1) where count_id = pg_temp.id('08aa', 21) and place_id = pg_temp.id('07aa', 2)$$,
  '23514', 'a line does not change its place', 'a line does not change its place');

create function pg_temp.leave(item int, place int, gone timestamptz) returns int language sql as $$
  select pg_temp.rows_of(format('update public.stock_place_items set removed_at = %L where item_id = %L and place_id = %L',
    gone, pg_temp.id('01aa', item), pg_temp.id('07aa', place)));
$$;
select is(pg_temp.leave(2, 2, '2000-01-01'), 1, '"Não fica mais aqui"');
select isnt((select removed_at from public.stock_place_items where place_id = pg_temp.id('07aa', 2)), '2000-01-01'::timestamptz, 'with the real time');
select is(pg_temp.total(21, 2), 'true|800|real', 'what was counted there goes too');
select is(pg_temp.leave(2, 2, null), 1, '"Desfazer"');
select is(pg_temp.total(21, 2), 'true|1000|real', 'brings back both');

-- Left the only place, counted with no place, and then back.
select is(pg_temp.leave(1, 1, now()), 1, 'out of its only place');
select is(pg_temp.save(21, null, pg_temp.ans(1, 'loose:7')), 'saved', 'counted with no place');
select is(pg_temp.leave(1, 1, null), 1, 'a late undo');
select is(pg_temp.total(21, 1), 'true|7|real', 'does not add up twice');
select is(pg_temp.save(21, 1, pg_temp.ans(1, 'loose:8', 'loose:7')), 'saved', 'and counting there');
select is(pg_temp.line(21, 1, 1) || ' ' || coalesce(pg_temp.line(21, 1, null), 'none'), 'true|8|real none', 'leaves only that one');

-- ---------------------------------------------------------------------------
-- Closing
-- ---------------------------------------------------------------------------

-- Kept in the bar and not counted there; and Azeite, in no place, still empty.
insert into public.stock_place_items (company_id, place_id, item_id) values (pg_temp.id('00aa', 1), pg_temp.id('07aa', 2), pg_temp.id('01aa', 1));
select is(pg_temp.finish(21), 1, 'closed');
select is(pg_temp.summary(21), '4|2|0', 'partial: 4 items, 2 not counted, and the archived one is not asked for');
select is(pg_temp.line(21, 1, 2), 'false|-|missing', 'the bar was not counted');
select is(pg_temp.total(21, 1), 'false|-|missing', '8f. so there is no total, not the 8 of the other place');
select is(pg_temp.line(21, 4, null), 'false|-|missing', 'with no place, not counted');

insert into public.items (id, company_id, name, kind, base_unit) values (pg_temp.id('01aa', 6), pg_temp.id('00aa', 1), 'Sal', 'purchased', 'g');
select is(pg_temp.summary(21), '4|2|0', 'an item registered later does not change it');
select is(pg_temp.finish(21), 1, 'closing twice');
select is(pg_temp.summary(21), '4|2|0', 'changes nothing');
select throws_ok(
  $$update public.stock_counts set finished_at = null where id = pg_temp.id('08aa', 21)$$,
  '23514', 'a closed count does not open again', 'it does not open again');
select throws_ok(
  $$update public.stock_count_lines set removed_at = now() where count_id = pg_temp.id('08aa', 21) and item_id = pg_temp.id('01aa', 4)$$,
  '23514', 'a closed count keeps its lines', 'nor loses the lines that say what is missing');
select is(pg_temp.leave(1, 2, now()), 1, 'an item that leaves a place');
select is(pg_temp.summary(21), '4|2|0', 'stays in the closed count');

select is(pg_temp.save(21, 2, pg_temp.ans(1, 'loose:2')), 'saved finished', 'an answer that was still on a phone');
select is(pg_temp.total(21, 1), 'true|10|real', 'gets in');
select ok((select removed_at is not null from public.stock_place_items where place_id = pg_temp.id('07aa', 2) and item_id = pg_temp.id('01aa', 1)), 'and correcting an old count puts nothing in a place');
select is(pg_temp.save(21, null, pg_temp.ans(4, '5:1')), 'saved finished', 'a bottle with no size');
select is(pg_temp.summary(21), '4|0|1', 'everything counted, one size unknown');

-- Out of its place before closing, and the answer of that place comes later.
select pg_temp.start(22, '2026-03-08');
select throws_ok($$select pg_temp.finish(22)$$, '23514', 'a count needs at least one answer', 'nothing counted: it is not closed');
select is(pg_temp.save(22, 1, pg_temp.ans(6, 'loose:30')), 'saved', 'counted in a place');
select is(pg_temp.leave(6, 1, now()), 1, 'taken out of it');
select is(pg_temp.save(22, 1, pg_temp.ans(2, 'loose:1')), 'saved', 'another item');
select is(pg_temp.finish(22), 1, 'closed');
select is(pg_temp.line(22, 6, null), 'false|-|missing', 'it is nowhere, so it was not counted');
select is(pg_temp.save(22, 1, pg_temp.ans(6, 'loose:40')), 'saved finished', 'the late answer');
select is(pg_temp.total(22, 6), 'true|40|real', 'counts once');

-- Already counted in a place that it no longer has: a second line, with no
-- place, would add the same stock up twice.
insert into public.stock_places (id, company_id, name, position) values (pg_temp.id('07aa', 3), pg_temp.id('00aa', 1), 'Estoque seco', 3);
select pg_temp.leave(6, 1, now());
select pg_temp.start(23, '2026-03-15');
select is(pg_temp.save(23, 3, pg_temp.ans(6, 'loose:500')), 'saved', 'counted in a place');
select is(pg_temp.rows_of($$update public.stock_places set archived_at = now() where id = pg_temp.id('07aa', 3)$$), 1, 'the place is archived');
select is(pg_temp.save(23, null, pg_temp.ans(6, 'loose:500')), 'saved 6:placed', 'counted again with no place: asked');
select is(pg_temp.total(23, 6), 'true|500|real', '500, not 1,000');
select is(
  public.save_count_lines(pg_temp.id('00aa', 1), pg_temp.id('08aa', 23), null, jsonb_build_array(pg_temp.ans(6, 'loose:500')))
    -> 'conflicts' -> 0 -> 'places',
  jsonb_build_array(jsonb_build_object('place_id', pg_temp.id('07aa', 3), 'answer', '{"loose": 500}'::jsonb)),
  'and it says where, and how much');
select is(pg_temp.finish(23), 1, 'closed');
select is(pg_temp.total(23, 6), 'true|500|real', 'still 500');
update public.stock_places set archived_at = null where id = pg_temp.id('07aa', 3);

select pg_temp.start(24, '2026-03-16');
select is(pg_temp.save(24, 3, pg_temp.ans(6, 'loose:500')), 'saved', 'counted in a place');
select is(pg_temp.cancel(24), 1, 'the count is cancelled');
select is(pg_temp.leave(6, 3, now()), 1, 'the item leaves the place');
select is(pg_temp.rows_of($$update public.stock_counts set cancelled_at = null where id = pg_temp.id('08aa', 24)$$), 1, 'the count comes back');
select is(pg_temp.save(24, null, pg_temp.ans(6, 'loose:500')), 'saved 6:placed', 'counted again with no place: asked');
select is(pg_temp.finish(24), 1, 'closed');
select is(pg_temp.total(24, 6), 'true|500|real', '500, not 1,000');

select pg_temp.start(25, '2026-03-17');
select is(pg_temp.save(25, 3, pg_temp.ans(6, 'loose:300')), 'saved', 'counted in a place');
select is(pg_temp.finish(25), 1, 'closed');
select is(pg_temp.leave(6, 3, now()), 1, 'the item leaves the place');
select is(pg_temp.save(25, null, pg_temp.ans(6, 'loose:300')), 'saved finished 6:placed', 'a late answer with no place: asked');
select is(pg_temp.total(25, 6), 'true|300|real', '300, not 600');

-- The day. Until when, of a closed one: stored_costs.test.sql.
select is(pg_temp.rows_of($$update public.stock_counts set count_date = '2026-03-18' where id = pg_temp.id('08aa', 25)$$), 1, 'the day can be corrected');
select pg_temp.start(26, '2026-03-20');
select throws_ok(
  $$update public.stock_counts set count_date = '2026-03-18' where id = pg_temp.id('08aa', 26)$$,
  '23505', null, 'but not to the day of another count');

-- A place with no name, and the same name twice.
select throws_ok($$insert into public.stock_places (company_id, name, position) values (pg_temp.id('00aa', 1), '  ', 3)$$, '23514', null, 'a place with no name: refused');
select throws_ok($$insert into public.stock_places (company_id, name, position) values (pg_temp.id('00aa', 1), ' BAR ', 3)$$, '23505', null, 'the same name twice: refused');
select throws_ok($$select public.save_count_lines(pg_temp.id('00aa', 1), pg_temp.id('08aa', 22), null, '{}')$$, '23514', null, 'answers that are not a list: refused');

select * from finish();
rollback;
