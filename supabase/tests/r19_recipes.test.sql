-- R19: recipes, recipe_lines and save_recipe. Who can and who cannot, links,
-- units, loops, the piece, versions and limits. pgTAP runs in one session: two
-- people saving at the same time is checked by hand (see the PR of #90).
begin;

select plan(103);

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

-- 01aa: bought. 02aa: made in the house.
insert into public.items (id, company_id, name, kind, base_unit) values
  ('7e570000-0000-0000-01aa-000000000001', '7e570000-0000-0000-00aa-000000000001', 'Leite', 'purchased', 'ml'),
  ('7e570000-0000-0000-01aa-000000000002', '7e570000-0000-0000-00aa-000000000001', 'Manteiga', 'purchased', 'g'),
  ('7e570000-0000-0000-01aa-000000000003', '7e570000-0000-0000-00aa-000000000001', 'Peça', 'purchased', 'g'),
  ('7e570000-0000-0000-01aa-000000000004', '7e570000-0000-0000-00aa-000000000001', 'Sal', 'purchased', 'g'),
  ('7e570000-0000-0000-02aa-000000000001', '7e570000-0000-0000-00aa-000000000001', 'Molho branco', 'prepared', 'g'),
  ('7e570000-0000-0000-02aa-000000000002', '7e570000-0000-0000-00aa-000000000001', 'Molho de queijo', 'prepared', 'g'),
  ('7e570000-0000-0000-02aa-000000000003', '7e570000-0000-0000-00aa-000000000001', 'Recheio', 'prepared', 'g'),
  ('7e570000-0000-0000-02aa-000000000004', '7e570000-0000-0000-00aa-000000000001', 'Porção', 'prepared', 'g'),
  ('7e570000-0000-0000-01bb-000000000001', '7e570000-0000-0000-00bb-000000000001', 'Leite', 'purchased', 'ml'),
  ('7e570000-0000-0000-02bb-000000000001', '7e570000-0000-0000-00bb-000000000001', 'Molho branco', 'prepared', 'g');
insert into public.item_packages (id, company_id, item_id, name, quantity, quantity_status) values
  ('7e570000-0000-0000-03aa-000000000001', '7e570000-0000-0000-00aa-000000000001', '7e570000-0000-0000-02aa-000000000001', 'Concha', 60, 'simulated'),
  ('7e570000-0000-0000-03aa-000000000002', '7e570000-0000-0000-00aa-000000000001', '7e570000-0000-0000-02aa-000000000002', 'Pote', 4000, 'real');
insert into public.recipes (id, company_id, item_id, yield_quantity, yield_status, base_unit) values
  ('7e570000-0000-0000-04bb-000000000001', '7e570000-0000-0000-00bb-000000000001', '7e570000-0000-0000-02bb-000000000001', 1000, 'informed', 'g');
insert into public.recipe_lines (company_id, recipe_id, item_id, base_unit, position, quantity, quantity_status) values
  ('7e570000-0000-0000-00bb-000000000001', '7e570000-0000-0000-04bb-000000000001', '7e570000-0000-0000-01bb-000000000001', 'ml', 1, 1000, 'informed');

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

-- Items by their last digits: '01-1' is 7e570000-0000-0000-01aa-000000000001.
create function pg_temp.item(short text) returns text language sql immutable as $$
  select '7e570000-0000-0000-' || split_part(short, '-', 1) || 'aa-00000000000' || split_part(short, '-', 2);
$$;
create function pg_temp.line(short text, quantity text, unit text default 'g', more jsonb default '{}')
returns jsonb language sql immutable as $$
  select jsonb_build_object(
    'item_id', pg_temp.item(short), 'base_unit', unit, 'quantity', quantity,
    'quantity_status', case when quantity is null then 'missing' else 'informed' end
  ) || more;
$$;
-- A yield in base units, or none.
create function pg_temp.makes(quantity text, unit text default 'g', more jsonb default '{}')
returns jsonb language sql immutable as $$
  select case when quantity is null then '{"yield_status": "missing"}' else
    jsonb_build_object('yield_quantity', quantity, 'yield_status', 'informed', 'base_unit', unit)
  end || more;
$$;
create function pg_temp.save(short text, seen integer, recipe jsonb, variadic lines jsonb[])
returns text language sql as $$
  select public.save_recipe(
    '7e570000-0000-0000-00aa-000000000001', pg_temp.item(short)::uuid, seen, recipe, to_jsonb(lines)
  );
$$;
-- What is saved, one ingredient after the other.
create function pg_temp.saved(short text) returns text language sql as $$
  select string_agg(
    i.name || ' ' || coalesce(trim_scale(l.quantity)::text, '?')
      || case when l.before_cleaning then ' antes' else '' end
      || case when l.is_piece then ' peça' else '' end,
    ', ' order by l.position)
  from public.recipes r
  join public.recipe_lines l on l.recipe_id = r.id and l.removed_at is null
  join public.items i on i.id = l.item_id
  where r.item_id = pg_temp.item(short)::uuid;
$$;
create function pg_temp.version_of(short text) returns integer language sql as $$
  select version from public.recipes where item_id = pg_temp.item(short)::uuid;
$$;
create function pg_temp.rows_in(short text) returns bigint language sql as $$
  select count(*) from public.recipe_lines l join public.recipes r on r.id = l.recipe_id
  where r.item_id = pg_temp.item(short)::uuid;
$$;

-- ---------------------------------------------------------------------------
-- RLS and grants
-- ---------------------------------------------------------------------------

select ok((select relrowsecurity from pg_class where oid = 'public.recipes'::regclass), 'RLS on recipes');
select ok((select relrowsecurity from pg_class where oid = 'public.recipe_lines'::regclass), 'RLS on recipe_lines');
select ok(
  not exists (
    select 1 from information_schema.role_table_grants
    where table_schema = 'public' and table_name in ('recipes', 'recipe_lines')
      and (grantee in ('PUBLIC', 'anon', 'service_role')
        or (grantee = 'authenticated' and privilege_type <> 'SELECT'))
  ),
  'table grants: only select, only to authenticated');
select ok(
  not exists (
    select 1 from information_schema.column_privileges
    where table_schema = 'public' and table_name in ('recipes', 'recipe_lines')
      and grantee in ('PUBLIC', 'anon', 'service_role')
  ),
  'no column grant to anon or service_role');
select is(
  (select string_agg(table_name || '.' || column_name, ',' order by table_name, column_name)
   from information_schema.column_privileges
   where table_schema = 'public' and table_name in ('recipes', 'recipe_lines')
     and grantee = 'authenticated' and privilege_type = 'UPDATE'),
  'recipe_lines.base_unit,recipe_lines.before_cleaning,recipe_lines.is_piece,recipe_lines.position,'
  || 'recipe_lines.quantity,recipe_lines.quantity_status,recipe_lines.removed_at,'
  || 'recipes.base_unit,recipes.yield_package_id,recipes.yield_quantity,recipes.yield_status',
  'the version, the company and what each row points to are never updated');
select ok(
  not has_function_privilege('authenticated', 'public.recipe_lines_no_cycle()', 'execute')
  and not has_function_privilege('authenticated', 'public.recipes_stamp_version()', 'execute')
  and not has_function_privilege('authenticated', 'public.recipe_lines_stamp_removed_at()', 'execute'),
  'nobody calls the trigger functions directly');
select ok(
  not has_function_privilege('anon', 'public.save_recipe(uuid, uuid, integer, jsonb, jsonb)', 'execute')
  and not has_function_privilege('service_role', 'public.save_recipe(uuid, uuid, integer, jsonb, jsonb)', 'execute')
  and not (select prosecdef from pg_proc where oid = 'public.save_recipe(uuid, uuid, integer, jsonb, jsonb)'::regprocedure),
  'save_recipe: only authenticated, with the rights of the person');

set local role authenticated;

-- ---------------------------------------------------------------------------
-- owner and admin write
-- ---------------------------------------------------------------------------

select pg_temp.sign_in('7e570000-0000-0000-0011-000000000001');
select is(
  pg_temp.save('02-1', null, pg_temp.makes(null), pg_temp.line('01-1', '8000', 'ml')),
  'created', 'owner starts a recipe, with no yield yet');
select is(pg_temp.version_of('02-1'), 1, 'it starts as version 1');
select is(
  pg_temp.save('02-1', 1, pg_temp.makes('7200'), pg_temp.line('01-1', '8000', 'ml'), pg_temp.line('01-2', '600')),
  'corrected', 'owner adds an ingredient and the yield');
select is(pg_temp.saved('02-1'), 'Leite 8000, Manteiga 600', 'both are there, in order');
select is(pg_temp.version_of('02-1'), 2, 'one save is one version');

select pg_temp.sign_in('7e570000-0000-0000-0011-000000000002');
select is(
  pg_temp.save('02-1', 2, pg_temp.makes('7200'), pg_temp.line('01-2', '650'), pg_temp.line('01-1', '8000', 'ml')),
  'corrected', 'admin corrects it');
select is(pg_temp.saved('02-1'), 'Manteiga 650, Leite 8000', 'the quantity and the order changed');
select throws_ok($$delete from public.recipes$$, '42501', null, 'admin cannot delete a recipe');
select throws_ok($$delete from public.recipe_lines$$, '42501', null, 'admin cannot delete a line');
select throws_ok($$update public.recipes set version = 1$$, '42501', null, 'nobody writes the version');

-- ---------------------------------------------------------------------------
-- manager and chef read; the others see nothing
-- ---------------------------------------------------------------------------

select pg_temp.sign_in('7e570000-0000-0000-0011-000000000003');
select is((select count(*) from public.recipe_lines), 2::bigint, 'manager reads the lines of A, and only them');
select throws_ok(
  $$select pg_temp.save('02-1', 3, pg_temp.makes('1'), pg_temp.line('01-2', '1'))$$,
  '42501', null, 'manager cannot correct a recipe');
select throws_ok(
  $$select pg_temp.save('02-2', null, pg_temp.makes('1'), pg_temp.line('01-2', '1'))$$,
  '42501', null, 'manager cannot start a recipe');
select is(pg_temp.rows_of($$update public.recipe_lines set quantity = 1$$), 0, 'manager changes no line');

select pg_temp.sign_in('7e570000-0000-0000-0011-000000000004');
select is((select count(*) from public.recipes), 1::bigint, 'chef reads the recipe of A, and only it');
select throws_ok(
  $$select pg_temp.save('02-1', 3, pg_temp.makes('1'), pg_temp.line('01-2', '1'))$$,
  '42501', null, 'chef cannot correct a recipe');
select throws_ok(
  $$insert into public.recipes (company_id, item_id) values ('7e570000-0000-0000-00aa-000000000001', '7e570000-0000-0000-02aa-000000000002')$$,
  '42501', null, 'chef cannot start a recipe');
select throws_ok(
  $$insert into public.recipe_lines (company_id, recipe_id, item_id, base_unit, position)
    select company_id, id, '7e570000-0000-0000-01aa-000000000004', 'g', 9 from public.recipes$$,
  '42501', null, 'chef cannot add a line');
select is(pg_temp.rows_of($$update public.recipes set yield_quantity = 1$$), 0, 'chef changes no yield');

select pg_temp.sign_in('7e570000-0000-0000-0022-000000000001');
select is(
  (select string_agg(company_id::text, ',') from public.recipes),
  '7e570000-0000-0000-00bb-000000000001', 'the owner of B reads only B');
select throws_ok(
  $$select pg_temp.save('02-2', null, pg_temp.makes('1'), pg_temp.line('01-2', '1'))$$,
  '42501', null, 'the owner of B starts no recipe in A');
select is(
  pg_temp.save('02-1', 3, pg_temp.makes('1'), pg_temp.line('01-2', '1')),
  'conflict', 'the owner of B cannot correct a recipe of A, and learns nothing about it');

select pg_temp.sign_in('7e570000-0000-0000-0033-000000000001');
select is((select count(*) from public.recipes) + (select count(*) from public.recipe_lines), 0::bigint, 'a non-member reads nothing');
select throws_ok(
  $$select pg_temp.save('02-2', null, pg_temp.makes('1'), pg_temp.line('01-2', '1'))$$,
  '42501', null, 'a non-member starts no recipe');

set local role anon;
select throws_ok($$select * from public.recipes$$, '42501', null, 'anon does not read recipes');
select throws_ok($$select * from public.recipe_lines$$, '42501', null, 'anon does not read lines');
set local role authenticated;

select pg_temp.sign_in('7e570000-0000-0000-0011-000000000001');
select is(pg_temp.saved('02-1'), 'Manteiga 650, Leite 8000', 'after all of them, the recipe is the same');

-- ---------------------------------------------------------------------------
-- The same thing twice, an old version, and two people at the start
-- ---------------------------------------------------------------------------

select is(
  pg_temp.save('02-1', 3, pg_temp.makes('7200.0'), pg_temp.line('01-2', '650.00'), pg_temp.line('01-1', '8000', 'ml')),
  'same', 'the same answers change nothing');
select is(
  pg_temp.save('02-1', 1, pg_temp.makes('7200'), pg_temp.line('01-2', '650'), pg_temp.line('01-1', '8000', 'ml')),
  'same', 'also when the reply to the first try was lost');
select is(pg_temp.version_of('02-1'), 3, 'and the version stays');
select is(
  pg_temp.save('02-1', 2, pg_temp.makes('7200'), pg_temp.line('01-2', '1'), pg_temp.line('01-1', '8000', 'ml')),
  'conflict', 'an old version is refused');
select is(
  pg_temp.save('02-1', null, pg_temp.makes(null), pg_temp.line('01-4', '1')),
  'conflict', 'starting a recipe that someone else has started is a conflict, not an error');
select is(pg_temp.saved('02-1'), 'Manteiga 650, Leite 8000', 'nothing was written over');
select is(
  pg_temp.save('02-3', 1, pg_temp.makes(null), pg_temp.line('01-4', '1')),
  'conflict', 'a version of a recipe that does not exist is a conflict');

-- ---------------------------------------------------------------------------
-- Taking out and bringing back
-- ---------------------------------------------------------------------------

select is(
  pg_temp.save('02-1', 3, pg_temp.makes('7200'), pg_temp.line('01-1', '8000', 'ml')),
  'corrected', 'an ingredient is taken out');
select is(pg_temp.saved('02-1'), 'Leite 8000', 'it is not in the recipe any more');
select is(pg_temp.rows_in('02-1'), 2::bigint, 'and the row is still there');
select is(
  pg_temp.save('02-1', 4, pg_temp.makes('7200'), pg_temp.line('01-2', '650'), pg_temp.line('01-1', '8000', 'ml')),
  'corrected', 'the undo saves the recipe from before');
select is(pg_temp.saved('02-1'), 'Manteiga 650, Leite 8000', 'and it is the same as before');
select is(pg_temp.rows_in('02-1'), 2::bigint, 'with the same row, not a new one');

-- ---------------------------------------------------------------------------
-- All or nothing
-- ---------------------------------------------------------------------------

select throws_ok(
  $$select pg_temp.save('02-1', 5, pg_temp.makes('1'), pg_temp.line('01-1', '1', 'ml'), pg_temp.line('01-4', '-1'))$$,
  '23514', null, 'one bad line refuses the whole recipe');
select is(
  (select yield_quantity from public.recipes where item_id = pg_temp.item('02-1')::uuid),
  7200::numeric, 'the yield did not change either');
select throws_ok(
  $$select pg_temp.save('02-1', 5, pg_temp.makes('1'), pg_temp.line('01-4', '1'), pg_temp.line('01-4', '2'))$$,
  '23514', 'an ingredient shows up once in a recipe', 'the same ingredient twice is refused');
select throws_ok(
  $$select public.save_recipe('7e570000-0000-0000-00aa-000000000001', '7e570000-0000-0000-02aa-000000000001', 5, pg_temp.makes('1'), null)$$,
  '23514', 'the lines must be a list', 'a recipe with no list of lines is refused, and is not read as empty');
select throws_ok(
  $$select public.save_recipe('7e570000-0000-0000-00aa-000000000001', '7e570000-0000-0000-02aa-000000000001', 5, pg_temp.makes('1'), 'null')$$,
  '23514', 'the lines must be a list', 'also as a JSON null');
select throws_ok(
  format($$select pg_temp.save('02-1', 5, %L, pg_temp.line('01-1', '8000', 'ml'))$$, bad),
  '23514', 'the yield must say its status, also when it is missing', 'a correction that forgets the yield does not erase it')
from unnest(array[null, '{"yield_quantity": 7200}']) as bad;

-- ---------------------------------------------------------------------------
-- Numbers
-- ---------------------------------------------------------------------------

select throws_ok(
  format($$select pg_temp.save('02-1', 5, pg_temp.makes('7200'), pg_temp.line('01-4', %L))$$, bad),
  '23514', null, 'a quantity of ' || bad || ' is refused')
from unnest(array['0', '-1', '1000001', 'NaN', 'Infinity']) as bad;
select throws_ok(
  format($$select pg_temp.save('02-1', 5, pg_temp.makes(%L), pg_temp.line('01-4', '1'))$$, bad),
  '23514', null, 'a yield of ' || bad || ' is refused')
from unnest(array['0', '-1', '1000001', 'NaN', 'Infinity']) as bad;
select throws_ok(
  $$select pg_temp.save('02-1', 5, pg_temp.makes('7200'), pg_temp.line('01-4', '1', 'g', '{"quantity_status": "missing"}'))$$,
  '23514', null, 'a number that says it is missing is refused');
select throws_ok(
  $$select pg_temp.save('02-1', 5, pg_temp.makes('7200'), pg_temp.line('01-4', null, 'g', '{"quantity_status": "real"}'))$$,
  '23514', null, 'no number that says it is real is refused');
select is(
  pg_temp.save('02-3', null, pg_temp.makes(null), pg_temp.line('01-4', null)),
  'created', '"Não sei" is saved');
select is(pg_temp.saved('02-3'), 'Sal ?', 'with no number in its place');

-- ---------------------------------------------------------------------------
-- Links: company, unit, kind, package
-- ---------------------------------------------------------------------------

select throws_ok(
  $$select public.save_recipe('7e570000-0000-0000-00aa-000000000001', '7e570000-0000-0000-02aa-000000000001', 5, pg_temp.makes('1'),
    '[{"item_id": "7e570000-0000-0000-01bb-000000000001", "base_unit": "ml", "quantity": 1, "quantity_status": "informed"}]')$$,
  '23503', null, 'an ingredient of another company is refused');
select throws_ok(
  $$select pg_temp.save('02-1', 5, pg_temp.makes('1'), pg_temp.line('01-1', '8000', 'g'))$$,
  '23503', null, 'grams of something in ml are refused');
select throws_ok(
  $$select pg_temp.save('01-2', null, pg_temp.makes('1'), pg_temp.line('01-4', '1'))$$,
  '23503', null, 'something bought has no recipe');
select throws_ok(
  $$select public.save_recipe('7e570000-0000-0000-00aa-000000000001', '7e570000-0000-0000-02bb-000000000001', null, pg_temp.makes(null), '[]')$$,
  '23503', null, 'a recipe for an item of another company is refused, also with no yield');
select throws_ok(
  $$update public.items set kind = 'purchased' where id = '7e570000-0000-0000-02aa-000000000001'$$,
  '23503', null, 'what has a recipe stays made in the house');
select throws_ok(
  $$update public.items set base_unit = 'ml' where id = '7e570000-0000-0000-01aa-000000000002'$$,
  '23503', null, 'an ingredient in a recipe keeps its unit');

select is(
  pg_temp.save('02-1', 5, pg_temp.makes('120', 'g', '{"yield_package_id": "7e570000-0000-0000-03aa-000000000001"}'), pg_temp.line('01-1', '8000', 'ml')),
  'corrected', 'the yield in a package of the preparation');
select throws_ok(
  $$select pg_temp.save('02-1', 6, pg_temp.makes('2', 'g', '{"yield_package_id": "7e570000-0000-0000-03aa-000000000002"}'), pg_temp.line('01-1', '8000', 'ml'))$$,
  '23503', null, 'a package of another preparation is refused');
select throws_ok(
  $$select pg_temp.save('02-1', 6, pg_temp.makes(null, 'g', '{"yield_package_id": "7e570000-0000-0000-03aa-000000000001"}'), pg_temp.line('01-1', '8000', 'ml'))$$,
  '23514', null, 'a package with no quantity is refused');

-- The unit of the preparation: free until the yield is said.
select is(
  pg_temp.save('02-4', null, pg_temp.makes(null), pg_temp.line('01-3', '10000')),
  'created', 'a recipe with no yield');
select lives_ok(
  $$update public.items set base_unit = 'un', unit_size_status = 'missing' where id = '7e570000-0000-0000-02aa-000000000004'$$,
  'with no yield, the unit of the preparation can still be corrected');
select throws_ok(
  $$select pg_temp.save('02-4', 1, pg_temp.makes('32', 'g'), pg_temp.line('01-3', '10000'))$$,
  '23503', null, 'a yield said in the old unit is refused');
select throws_ok(
  $$select pg_temp.save('02-4', 1, pg_temp.makes('32', null), pg_temp.line('01-3', '10000'))$$,
  '23514', null, 'a yield that does not say its unit is refused');
select is(
  pg_temp.save('02-4', 1, pg_temp.makes('32', 'un'), pg_temp.line('01-3', '10000')),
  'corrected', 'the yield in the unit of now');
select throws_ok(
  $$update public.items set base_unit = 'g', unit_size_status = null where id = '7e570000-0000-0000-02aa-000000000004'$$,
  '23503', null, 'with a yield, the unit of the preparation stays');

-- ---------------------------------------------------------------------------
-- Before cleaning, and the piece
-- ---------------------------------------------------------------------------

select is(
  pg_temp.save('02-4', 2, pg_temp.makes('32', 'un'), pg_temp.line('01-3', '10000', 'g', '{"before_cleaning": true, "is_piece": true}')),
  'corrected', 'the piece, weighed before cleaning');
select is(
  pg_temp.save('02-4', 3, pg_temp.makes('38', 'un'), pg_temp.line('01-3', '12000'), pg_temp.line('01-4', '100')),
  'corrected', 'another weighing, with the seasoning, and nothing said about cleaning');
select is(
  pg_temp.saved('02-4'), 'Peça 12000 antes peça, Sal 100',
  'the piece is still the piece, weighed before cleaning, and the new line is not');
select throws_ok(
  $$select pg_temp.save('02-4', 4, pg_temp.makes('38', 'un'), pg_temp.line('01-3', '12000'), pg_temp.line('01-4', '100', 'g', '{"before_cleaning": true, "is_piece": true}'))$$,
  '23505', null, 'two pieces in one recipe are refused');
select throws_ok(
  $$select pg_temp.save('02-4', 4, pg_temp.makes('38', 'un'), pg_temp.line('01-3', '12000', 'g', '{"before_cleaning": false}'))$$,
  '23514', null, 'a piece weighed after cleaning is refused');
select is(
  pg_temp.save('02-4', 4, pg_temp.makes('38', 'un'),
    pg_temp.line('01-4', '100', 'g', '{"before_cleaning": true, "is_piece": true}'),
    pg_temp.line('01-3', '12000', 'g', '{"before_cleaning": false, "is_piece": false}')),
  'corrected', 'another ingredient becomes the piece, in one save');
select is(pg_temp.saved('02-4'), 'Sal 100 antes peça, Peça 12000', 'and there is only one');
select is(
  pg_temp.save('02-4', 5, pg_temp.makes('38', 'un'), pg_temp.line('01-3', '12000')),
  'corrected', 'the piece is taken out');
select is(
  pg_temp.save('02-4', 6, pg_temp.makes('38', 'un'), pg_temp.line('01-3', '12000'), pg_temp.line('01-4', '100')),
  'corrected', 'and added again as an ingredient like any other');
select is(pg_temp.saved('02-4'), 'Peça 12000, Sal 100', 'it does not keep what it was before it left');

-- ---------------------------------------------------------------------------
-- Loops
-- ---------------------------------------------------------------------------

select throws_ok(
  $$select pg_temp.save('02-1', 6, pg_temp.makes('7200'), pg_temp.line('02-1', '1'))$$,
  '23514', 'a preparation cannot go into itself, directly or through others', 'a preparation inside itself is refused');
select is(
  pg_temp.save('02-2', null, pg_temp.makes('3000'), pg_temp.line('02-1', '3000')),
  'created', 'a preparation inside another');
select throws_ok(
  $$select pg_temp.save('02-1', 6, pg_temp.makes('7200'), pg_temp.line('01-1', '1', 'ml'), pg_temp.line('02-2', '1'))$$,
  '23514', null, 'a loop of two is refused');
select is(
  pg_temp.save('02-3', 1, pg_temp.makes('1000'), pg_temp.line('02-2', '500'), pg_temp.line('02-1', '500')),
  'corrected', 'a preparation used twice, directly and inside another, is not a loop');
select throws_ok(
  $$select pg_temp.save('02-1', 6, pg_temp.makes('7200'), pg_temp.line('02-3', '1'))$$,
  '23514', null, 'a loop of three is refused');
select is(
  pg_temp.save('02-2', 1, pg_temp.makes('3000'), pg_temp.line('01-2', '1')),
  'corrected', 'the white sauce leaves the cheese sauce');
select is(
  pg_temp.save('02-3', 2, pg_temp.makes('1000'), pg_temp.line('02-2', '500')),
  'corrected', 'and leaves the filling');
select is(
  pg_temp.save('02-1', 6, pg_temp.makes('7200'), pg_temp.line('02-2', '1')),
  'corrected', 'now the cheese sauce goes in the white sauce');
select throws_ok(
  $$select pg_temp.save('02-2', 2, pg_temp.makes('3000'), pg_temp.line('02-1', '3000'))$$,
  '23514', null, 'the undo that would close the loop is refused');
select throws_ok(
  $$update public.recipe_lines l set removed_at = null from public.recipes r
    where r.id = l.recipe_id and r.item_id = '7e570000-0000-0000-02aa-000000000002' and l.removed_at is not null$$,
  '23514', null, 'also when the line is brought back without save_recipe');

select * from finish();
rollback;
