-- R5: the data_status enum, its order (max is the weakest) and the empty case.
begin;

select plan(8);

select has_enum('public', 'data_status', 'data_status exists');

select enum_has_labels(
  'public', 'data_status',
  array['real', 'informed', 'simulated', 'missing'],
  'data_status is ordered from strongest to weakest'
);

select is(
  (select max(s) from unnest(array['real', 'simulated']::public.data_status[]) s),
  'simulated'::public.data_status,
  'max of real and simulated is simulated'
);

select is(
  (select max(s) from unnest(array['informed', 'real', 'missing', 'simulated']::public.data_status[]) s),
  'missing'::public.data_status,
  'max of all four is missing'
);

select is(
  (select max(s) from unnest(array['real', 'real']::public.data_status[]) s),
  'real'::public.data_status,
  'max of real only is real'
);

select is(
  (select max(s) from unnest(array[]::public.data_status[]) s),
  null::public.data_status,
  'max over zero rows is null, not missing'
);

select is(
  (select coalesce(max(s), 'missing') from unnest(array[]::public.data_status[]) s),
  'missing'::public.data_status,
  'coalesce(max(status), ''missing'') over zero rows is missing, like weakestStatus([])'
);

select throws_ok(
  $$ select 'estimated'::public.data_status $$,
  '22P02',
  null,
  'a value outside the list is refused'
);

select * from finish();
rollback;
