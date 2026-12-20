-- R9: create_item. All or nothing, who can and who cannot, and the second
-- try of the same draft.
begin;

select plan(33);

insert into auth.users (id, email, email_confirmed_at, aud, role) values
  ('7e570000-0000-0000-0011-000000000001', 'pgtap-owner@restaurante-x.test', now(), 'authenticated', 'authenticated'),
  ('7e570000-0000-0000-0011-000000000002', 'pgtap-admin@restaurante-x.test', now(), 'authenticated', 'authenticated'),
  ('7e570000-0000-0000-0011-000000000003', 'pgtap-manager@restaurante-x.test', now(), 'authenticated', 'authenticated'),
  ('7e570000-0000-0000-0011-000000000004', 'pgtap-chef@restaurante-x.test', now(), 'authenticated', 'authenticated'),
  ('7e570000-0000-0000-0022-000000000001', 'pgtap-owner@restaurante-y.test', now(), 'authenticated', 'authenticated');
insert into public.companies (id, name) values
  ('7e570000-0000-0000-00aa-000000000001', 'Restaurante X'),
  ('7e570000-0000-0000-00bb-000000000001', 'Restaurante Y');
insert into public.memberships (company_id, user_id, role) values
  ('7e570000-0000-0000-00aa-000000000001', '7e570000-0000-0000-0011-000000000001', 'owner'),
  ('7e570000-0000-0000-00aa-000000000001', '7e570000-0000-0000-0011-000000000002', 'admin'),
  ('7e570000-0000-0000-00aa-000000000001', '7e570000-0000-0000-0011-000000000003', 'manager'),
  ('7e570000-0000-0000-00aa-000000000001', '7e570000-0000-0000-0011-000000000004', 'chef'),
  ('7e570000-0000-0000-00bb-000000000001', '7e570000-0000-0000-0022-000000000001', 'owner');

create function pg_temp.sign_in(user_id text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', user_id, 'role', 'authenticated')::text, true);
$$;

-- Saves the egg of draft `n`, in company A or B. `item` and `packages`
-- replace parts of the usual answers.
create function pg_temp.save(
  n int, item jsonb default '{}', packages jsonb default null,
  count_level int default 1, company text default 'aa'
) returns text language sql as $$
  select public.create_item(
    ('7e570000-0000-0000-00' || company || '-000000000001')::uuid,
    ('7e570000-0000-0000-09aa-00000000000' || n)::uuid,
    '{"name":"Ovo","kind":"purchased","item_group":"food","base_unit":"un","unit_size":"50","unit_size_unit":"g","unit_size_status":"real","loss_percent":"0","loss_status":"informed"}'::jsonb || item,
    coalesce(packages, '[{"name":"Caixa","quantity":"12","quantity_status":"real"},{"name":"Bandeja","quantity":"30","quantity_status":"real"}]'),
    count_level
  );
$$;

select ok(
  not (select prosecdef from pg_proc where oid = 'public.create_item(uuid,uuid,jsonb,jsonb,integer)'::regprocedure),
  'create_item runs with the rights of the person');
select ok(
  not has_function_privilege('anon', 'public.create_item(uuid,uuid,jsonb,jsonb,integer)', 'execute')
  and not has_function_privilege('service_role', 'public.create_item(uuid,uuid,jsonb,jsonb,integer)', 'execute'),
  'anon and service_role cannot call it');
select ok(
  not has_column_privilege('authenticated', 'public.items', 'id', 'update'),
  'the id can be inserted, never updated');

set local role authenticated;

-- ---------------------------------------------------------------------------
-- Owner and admin save
-- ---------------------------------------------------------------------------

select pg_temp.sign_in('7e570000-0000-0000-0011-000000000001');
select is(pg_temp.save(1), 'created', 'owner saves an item with two levels');
select results_eq(
  $$select p.name, p.quantity, p.quantity_status::text, i.name
    from public.item_packages p left join public.item_packages i on i.id = p.of_package_id
    where p.item_id = '7e570000-0000-0000-09aa-000000000001' order by p.name$$,
  $$values ('Bandeja', 30::numeric, 'real', null), ('Caixa', 12::numeric, 'real', 'Bandeja')$$,
  'the box holds trays and the tray holds units');
select is(
  (select p.name from public.items i join public.item_packages p on p.id = i.count_package_id
   where i.id = '7e570000-0000-0000-09aa-000000000001'),
  'Bandeja', 'the count package is saved');

select pg_temp.sign_in('7e570000-0000-0000-0011-000000000002');
select is(
  pg_temp.save(2, '{"name":"Sal","base_unit":"g","unit_size":null,"unit_size_unit":null,"unit_size_status":null,"loss_percent":null,"loss_status":"missing"}', '[]', null),
  'created', 'admin saves a loose item with an unknown loss');
select is(
  (select loss_status::text || coalesce(count_package_id::text, ' base') from public.items where id = '7e570000-0000-0000-09aa-000000000002'),
  'missing base', 'unknown is missing, and it counts in the base unit');

-- ---------------------------------------------------------------------------
-- The second try of a draft
-- ---------------------------------------------------------------------------

select is(pg_temp.save(1), 'same', 'the same answers again: already saved');
select is(
  pg_temp.save(1, '{"unit_size":"50.000"}'), 'same', 'the same number written in another way is the same answer');
select is(
  pg_temp.save(1, '{}', '[{"name":"Caixa","quantity":"10","quantity_status":"real"},{"name":"Bandeja","quantity":"30","quantity_status":"real"}]'),
  'different', 'another quantity is not saved and is not called saved');
select is(
  (select quantity from public.item_packages where item_id = '7e570000-0000-0000-09aa-000000000001' and name = 'Caixa'),
  12::numeric, 'and the first answer stays');
select is(
  pg_temp.save(1, '{}', '[{"name":"Caixa","quantity":"12","quantity_status":"simulated"},{"name":"Bandeja","quantity":"30","quantity_status":"real"}]'),
  'different', 'another status is different');
select is(
  pg_temp.save(1, '{}', '[{"name":"Bandeja","quantity":"30","quantity_status":"real"}]', 0),
  'different', 'one package less is different');
select is(pg_temp.save(1, '{"name":"Ovo caipira"}'), 'different', 'another name is different');
select is(pg_temp.save(1, '{"loss_percent":"5"}'), 'different', 'another loss is different');
select is(pg_temp.save(1, '{"item_group":"beverage"}'), 'different', 'another group is different');
select is(
  (select item_group::text from public.items where id = '7e570000-0000-0000-09aa-000000000001'),
  'food', 'and the group that was saved stays');
select is(pg_temp.save(1, '{}', null, 0), 'different', 'another count package is different');
select is(pg_temp.save(1, '{}', null, null), 'different', 'counting in the base unit instead is different');
select is((select count(*) from public.item_packages), 2::bigint, 'no try added a package');

-- ---------------------------------------------------------------------------
-- All or nothing
-- ---------------------------------------------------------------------------

select throws_ok(
  $$select pg_temp.save(3, '{"name":"Copo"}', '[{"name":"Caixa","quantity":"0","quantity_status":"real"},{"name":"Bandeja","quantity":"30","quantity_status":"real"}]')$$,
  '23514', null, 'a package with quantity 0 is refused');
select is(
  (select count(*) from public.items where name = 'Copo') + (select count(*) from public.item_packages where item_id = '7e570000-0000-0000-09aa-000000000003'),
  0::bigint, 'and neither the item nor the other package stays');
select throws_ok($$select pg_temp.save(3, '{"name":"Copo","item_group":null}')$$, '23514', 'a new item needs its group', 'a new item with no group is refused');
select throws_ok($$select pg_temp.save(3, '{"name":"Copo","item_group":"drink"}')$$, '22P02', null, 'a group that does not exist is refused');
select is(
  pg_temp.save(5, '{"name":"Guardanapo","item_group":"other"}', '[]', null), 'created', 'neither food nor beverage is a group too');
select throws_ok($$select pg_temp.save(3, '{"name":" OVO "}')$$, '23505', null, 'a name in use is refused');
select throws_ok($$select pg_temp.save(3, '{"name":"Copo"}', null, 2)$$, '23514', null, 'a count level that does not exist is refused');

-- ---------------------------------------------------------------------------
-- Who cannot
-- ---------------------------------------------------------------------------

select pg_temp.sign_in('7e570000-0000-0000-0011-000000000003');
select throws_ok($$select pg_temp.save(4, '{"name":"Copo"}')$$, '42501', null, 'manager cannot save');
select pg_temp.sign_in('7e570000-0000-0000-0011-000000000004');
select throws_ok($$select pg_temp.save(1)$$, '42501', null, 'chef cannot save, not even a draft that exists');

select pg_temp.sign_in('7e570000-0000-0000-0022-000000000001');
select throws_ok($$select pg_temp.save(4, '{"name":"Copo"}')$$, '42501', null, 'owner of B cannot save in A');
select is(
  pg_temp.save(1, '{}', null, 1, 'bb'), 'taken', 'an id that belongs to another company is refused, never "saved"');
select is((select count(*) from public.items), 0::bigint, 'and nothing is written in B');

reset role;
select * from finish();
rollback;
