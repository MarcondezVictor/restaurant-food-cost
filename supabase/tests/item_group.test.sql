-- #71: the group of an item. Who reads and who writes it, and the empty one.
-- What create_item does with it is in r9_create_item.test.sql.
begin;

select plan(19);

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

-- Both from before the question: nobody said their group.
insert into public.items (id, company_id, name, kind, base_unit) values
  ('7e570000-0000-0000-01aa-000000000001', '7e570000-0000-0000-00aa-000000000001', 'Cerveja', 'purchased', 'ml'),
  ('7e570000-0000-0000-01bb-000000000001', '7e570000-0000-0000-00bb-000000000001', 'Suco', 'purchased', 'ml');

-- Signs in as one of the people above.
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

-- Writes a group on every item the person may change.
create function pg_temp.set_group(wanted text) returns int language sql as $$
  select pg_temp.rows_of(format('update public.items set item_group = %L', wanted));
$$;
create function pg_temp.group_of_a() returns text language sql as $$
  select coalesce(item_group::text, 'empty') from public.items where id = '7e570000-0000-0000-01aa-000000000001';
$$;

select enum_has_labels('public', 'item_group', array['food', 'beverage', 'other'], 'the three groups');
select is(pg_temp.group_of_a(), 'empty', 'an item nobody answered about has no group, and is not food');

set local role authenticated;

select pg_temp.sign_in('7e570000-0000-0000-0011-000000000001');
select is(pg_temp.set_group('beverage'), 1, 'owner changes the group, only in the own company');
select is(pg_temp.group_of_a(), 'beverage', 'and reads it');
select throws_ok($$select pg_temp.set_group('drink')$$, '22P02', null, 'another word is refused');
select lives_ok(
  $$insert into public.items (company_id, name, kind, item_group, base_unit) values ('7e570000-0000-0000-00aa-000000000001', 'Guardanapo', 'purchased', 'other', 'g')$$,
  'owner inserts an item with its group');
select is(pg_temp.set_group(null), 2, 'the undo may take the answer back');

select pg_temp.sign_in('7e570000-0000-0000-0011-000000000002');
select is(pg_temp.set_group('food'), 2, 'admin changes the group');

select pg_temp.sign_in('7e570000-0000-0000-0011-000000000003');
select is(pg_temp.group_of_a(), 'food', 'manager reads the group');
select is(pg_temp.set_group('other'), 0, 'manager changes no group');
select throws_ok(
  $$insert into public.items (company_id, name, kind, item_group, base_unit) values ('7e570000-0000-0000-00aa-000000000001', 'Sal', 'purchased', 'food', 'g')$$,
  '42501', null, 'manager inserts nothing');

select pg_temp.sign_in('7e570000-0000-0000-0011-000000000004');
select is(pg_temp.group_of_a(), 'food', 'chef reads the group');
select is(pg_temp.set_group('other'), 0, 'chef changes no group');

select pg_temp.sign_in('7e570000-0000-0000-0022-000000000001');
select is(pg_temp.group_of_a(), null, 'owner of B reads nothing of A');
select is(pg_temp.set_group('other'), 1, 'owner of B changes only the item of B');

select pg_temp.sign_in('7e570000-0000-0000-0033-000000000001');
select is(pg_temp.set_group('other'), 0, 'a person with no company changes nothing');

reset role;
select is(pg_temp.group_of_a(), 'food', 'and the item of A is as the admin left it');

set local role anon;
select throws_ok('select item_group from public.items', '42501', null, 'anon cannot read the group');
select throws_ok($$update public.items set item_group = 'food'$$, '42501', null, 'anon cannot write it');
reset role;

select * from finish();
rollback;
