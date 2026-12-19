-- R23: places and stock counts (modules/inventory/README.md).
--
-- As in R7: everything is revoked first and only what the app needs is
-- granted back. Nobody deletes: a place is archived, an item leaves a place, a
-- count is cancelled, and all of them can come back.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.stock_places (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id),
  name text not null
    check (char_length(btrim(name)) >= 1 and char_length(name) <= 60),
  position integer not null check (position > 0),
  created_at timestamptz not null default now(),
  archived_at timestamptz,
  -- Target of the composite foreign keys below.
  unique (company_id, id)
);

comment on table public.stock_places is
  'Where the company keeps its stock, in the order people walk. A company may have none.';

create unique index stock_places_active_name_key
  on public.stock_places (company_id, lower(btrim(name)))
  where archived_at is null;

-- created_at is the order inside the place: the order it was first counted in.
-- clock_timestamp(), because now() is the same for a whole transaction.
create table public.stock_place_items (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id),
  place_id uuid not null,
  item_id uuid not null,
  created_at timestamptz not null default clock_timestamp(),
  removed_at timestamptz,
  constraint stock_place_items_key unique (place_id, item_id),
  constraint stock_place_items_place_fkey
    foreign key (company_id, place_id) references public.stock_places (company_id, id),
  constraint stock_place_items_item_fkey
    foreign key (company_id, item_id) references public.items (company_id, id)
);

comment on table public.stock_place_items is
  'Which items are kept in which place. An item may be in several, or in none.';

create index stock_place_items_company_id_item_id_idx
  on public.stock_place_items (company_id, item_id);

create table public.stock_counts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id),
  count_date date not null
    check (count_date between '2000-01-01' and '2100-01-01'),
  created_at timestamptz not null default now(),
  finished_at timestamptz,
  cancelled_at timestamptz,
  -- Target of the composite foreign key of the lines.
  unique (company_id, id)
);

comment on column public.stock_counts.count_date is
  'The stock is the one at the END of this day: invoices up to it came before the count.';

create unique index stock_counts_one_open_key
  on public.stock_counts (company_id)
  where finished_at is null and cancelled_at is null;
create unique index stock_counts_one_per_day_key
  on public.stock_counts (company_id, count_date)
  where cancelled_at is null;

create table public.stock_count_lines (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id),
  count_id uuid not null,
  item_id uuid not null,
  place_id uuid,
  created_at timestamptz not null default now(),
  removed_at timestamptz,
  constraint stock_count_lines_key
    unique nulls not distinct (count_id, item_id, place_id),
  -- Target of the composite foreign key of the amounts.
  unique (company_id, item_id, id),
  constraint stock_count_lines_count_fkey
    foreign key (company_id, count_id) references public.stock_counts (company_id, id),
  constraint stock_count_lines_item_fkey
    foreign key (company_id, item_id) references public.items (company_id, id),
  constraint stock_count_lines_place_fkey
    foreign key (company_id, place_id) references public.stock_places (company_id, id)
);

comment on table public.stock_count_lines is
  'One item in one place of one count. With no amount typed, it was not counted.';
comment on column public.stock_count_lines.place_id is
  'Empty: the item is in no place.';

create index stock_count_lines_item_id_idx on public.stock_count_lines (item_id);

-- As many as there are kinds of package on the shelf, plus what is loose.
-- "Acabou" is 0 loose.
create table public.stock_count_amounts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id),
  line_id uuid not null,
  item_id uuid not null,
  package_id uuid,
  -- The upper limit also refuses NaN, as in R7.
  quantity numeric
    check (quantity between 0 and 10000000 and quantity = round(quantity, 6)),
  base_quantity numeric check (base_quantity >= 0),
  base_quantity_status public.data_status,
  constraint stock_count_amounts_key
    unique nulls not distinct (line_id, package_id),
  constraint stock_count_amounts_whole_packages
    check (package_id is null or quantity = trunc(quantity)),
  constraint stock_count_amounts_base_of_quantity
    check ((base_quantity_status is null) = (quantity is null)),
  constraint stock_count_amounts_base_matches_status
    check ((base_quantity is null) = (coalesce(base_quantity_status, 'missing') = 'missing')),
  constraint stock_count_amounts_line_fkey
    foreign key (company_id, item_id, line_id)
    references public.stock_count_lines (company_id, item_id, id),
  constraint stock_count_amounts_package_fkey
    foreign key (item_id, package_id) references public.item_packages (item_id, id)
);

comment on table public.stock_count_amounts is
  'What was typed for a line: closed packages of one kind, or what is open or loose.';
comment on column public.stock_count_amounts.package_id is
  'Empty: open or loose, in the base unit of the item.';
comment on column public.stock_count_amounts.quantity is
  'Empty: typed before, and taken out.';
comment on column public.stock_count_amounts.base_quantity is
  'In the base unit of the item, with the packages of the moment it was saved (ADR 0012, rule 7). Written only by a trigger.';

create index stock_count_amounts_item_id_package_id_idx
  on public.stock_count_amounts (item_id, package_id);

-- ---------------------------------------------------------------------------
-- The quantity in base units (security invoker)
-- ---------------------------------------------------------------------------

-- The same rule as amountInBase() in modules/inventory/rules.ts. Takes the lock
-- per item of R7 BEFORE it looks, and so do the fill and the unit check below.
create function public.stock_count_amounts_base_quantity()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  inside public.item_packages%rowtype;
  inside_id uuid := new.package_id;
  base numeric := new.quantity;
  status public.data_status := 'real';
begin
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('item_packages:' || new.item_id::text, 0)
  );
  new.base_quantity := null;
  new.base_quantity_status := null;
  if new.quantity is null then
    return new;
  end if;

  -- None of a package is none, whatever its size.
  if new.quantity > 0 then
    -- From the package down to the base unit. Loops are refused by R7.
    while inside_id is not null loop
      select * into inside from public.item_packages p where p.id = inside_id;
      base := base * inside.quantity;
      status := greatest(status, inside.quantity_status);
      inside_id := inside.of_package_id;
    end loop;
    -- Too small to store counts as unknown, never as zero.
    base := nullif(round(base, 6), 0);
  end if;

  new.base_quantity := base;
  new.base_quantity_status := case when base is null then 'missing' else status end;
  return new;
end;
$$;

create trigger stock_count_amounts_base_quantity
before insert or update of quantity on public.stock_count_amounts
for each row execute function public.stock_count_amounts_base_quantity();

-- Someone answered how much fits in a package: the amounts that had no
-- quantity in base units get it now. The others stay.
create function public.fill_missing_stock_count_amounts()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('item_packages:' || new.item_id::text, 0)
  );
  update public.stock_count_amounts a
  set quantity = a.quantity
  where a.item_id = new.item_id and a.base_quantity_status = 'missing';
  return null;
end;
$$;

create trigger item_packages_fill_stock_count_amounts
after update of quantity on public.item_packages
for each row
when (new.quantity is not null and old.quantity is distinct from new.quantity)
execute function public.fill_missing_stock_count_amounts();

-- "500 loose" is 500 g or 500 ml: an item that was counted keeps its unit.
create function public.items_base_unit_locked_by_counts()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('item_packages:' || new.id::text, 0)
  );

  if exists (select 1 from public.stock_count_amounts a where a.item_id = new.id) then
    raise exception using
      errcode = 'check_violation',
      message = 'the base unit cannot change after the item was counted',
      constraint = 'items_base_unit_locked_by_counts';
  end if;

  return new;
end;
$$;

create trigger items_base_unit_locked_by_counts
before update of base_unit on public.items
for each row
when (old.base_unit is distinct from new.base_unit)
execute function public.items_base_unit_locked_by_counts();

-- ---------------------------------------------------------------------------
-- Places and lines (security invoker)
-- ---------------------------------------------------------------------------

create trigger stock_places_stamp_archived_at
before update of archived_at on public.stock_places
for each row execute function public.stamp_archived_at();

create function public.stock_place_items_stamp_removed_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.removed_at is not null then
    new.removed_at := coalesce(old.removed_at, pg_catalog.now());
  end if;
  return new;
end;
$$;

create trigger stock_place_items_stamp_removed_at
before update of removed_at on public.stock_place_items
for each row execute function public.stock_place_items_stamp_removed_at();

-- An item that leaves a place leaves the open count there too, and the undo
-- brings both back. If it was counted with no place in the meantime, its old
-- line stays out: the item would add up twice.
create function public.stock_place_items_follow()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  update public.stock_count_lines l
  set removed_at = new.removed_at
  from public.stock_counts c
  where c.id = l.count_id and c.company_id = new.company_id
    and c.finished_at is null and c.cancelled_at is null
    and l.item_id = new.item_id and l.place_id = new.place_id
    and (l.removed_at is null) <> (new.removed_at is null)
    and (
      new.removed_at is not null
      or not exists (
        select 1 from public.stock_count_lines o
        where o.count_id = l.count_id and o.item_id = l.item_id
          and o.place_id is null and o.removed_at is null
      )
    );
  return null;
end;
$$;

create trigger stock_place_items_follow
after update of removed_at on public.stock_place_items
for each row
when ((old.removed_at is null) <> (new.removed_at is null))
execute function public.stock_place_items_follow();

-- What a line may become, whoever writes it. Without this, taking a line out
-- would make a count look complete.
create function public.stock_count_lines_guard()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  finished timestamptz;
  is_still_there boolean;
begin
  if old.place_id is not null and new.place_id is distinct from old.place_id then
    raise exception using
      errcode = 'check_violation',
      message = 'a line does not change its place',
      constraint = 'stock_count_lines_keeps_place';
  end if;

  if new.removed_at is null then
    return new;
  end if;
  new.removed_at := coalesce(old.removed_at, pg_catalog.now());
  if old.removed_at is not null then
    return new;
  end if;

  -- The lock makes it wait for someone who is closing the count.
  select c.finished_at into finished
  from public.stock_counts c where c.id = new.count_id for share;
  if finished is not null then
    raise exception using
      errcode = 'check_violation',
      message = 'a closed count keeps its lines',
      constraint = 'stock_count_lines_closed';
  end if;

  is_still_there := case
    when new.place_id is null then not exists (
      select 1 from public.stock_count_lines l
      where l.count_id = new.count_id and l.item_id = new.item_id
        and l.id <> new.id and l.removed_at is null
    )
    else exists (
      select 1 from public.stock_place_items s
      where s.place_id = new.place_id and s.item_id = new.item_id
        and s.removed_at is null
    )
  end;
  if is_still_there then
    raise exception using
      errcode = 'check_violation',
      message = 'the item is still there',
      constraint = 'stock_count_lines_still_there';
  end if;
  return new;
end;
$$;

create trigger stock_count_lines_guard
before update of place_id, removed_at on public.stock_count_lines
for each row execute function public.stock_count_lines_guard();

-- ---------------------------------------------------------------------------
-- Closing and cancelling (security invoker)
-- ---------------------------------------------------------------------------

create function public.stock_counts_stamp()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if old.finished_at is not null and new.finished_at is null then
    raise exception using
      errcode = 'check_violation',
      message = 'a closed count does not open again',
      constraint = 'stock_counts_stays_closed';
  end if;
  if old.finished_at is null and new.finished_at is not null
    and (old.cancelled_at is not null or new.cancelled_at is not null) then
    raise exception using
      errcode = 'check_violation',
      message = 'a cancelled count cannot be closed',
      constraint = 'stock_counts_cancelled_not_closed';
  end if;
  if new.finished_at is not null then
    new.finished_at := coalesce(old.finished_at, pg_catalog.now());
  end if;
  if new.cancelled_at is not null then
    new.cancelled_at := coalesce(old.cancelled_at, pg_catalog.now());
  end if;
  return new;
end;
$$;

create trigger stock_counts_stamp
before update on public.stock_counts
for each row execute function public.stock_counts_stamp();

-- Writes down what was not counted, with empty lines. So "partial" is a fact
-- of that day: an item registered later does not change an old count.
--
-- The update that closes holds the count, and save_count_lines() takes a share
-- of it: the answers are either all here already, or they find these lines.
create function public.stock_counts_write_not_counted()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if not exists (
    select 1
    from public.stock_count_lines l
    join public.stock_count_amounts a on a.line_id = l.id
    where l.count_id = new.id and l.removed_at is null and a.quantity is not null
  ) then
    raise exception using
      errcode = 'check_violation',
      message = 'a count needs at least one answer',
      constraint = 'stock_counts_something_counted';
  end if;

  -- In each place it is kept.
  insert into public.stock_count_lines (company_id, count_id, item_id, place_id)
  select new.company_id, new.id, s.item_id, s.place_id
  from public.stock_place_items s
  join public.stock_places p on p.id = s.place_id
  join public.items i on i.id = s.item_id
  where s.company_id = new.company_id and s.removed_at is null
    and p.archived_at is null and i.archived_at is null
  on conflict on constraint stock_count_lines_key do nothing;

  -- And what is nowhere in this count. A line with no place that was taken out
  -- has no amounts (save_count_lines), so it comes back empty.
  insert into public.stock_count_lines (company_id, count_id, item_id)
  select new.company_id, new.id, i.id
  from public.items i
  where i.company_id = new.company_id and i.archived_at is null
    and not exists (
      select 1 from public.stock_count_lines o
      where o.count_id = new.id and o.item_id = i.id and o.removed_at is null
    )
  on conflict on constraint stock_count_lines_key do update set removed_at = null;

  return null;
end;
$$;

create trigger stock_counts_write_not_counted
after update of finished_at on public.stock_counts
for each row
when (old.finished_at is null and new.finished_at is not null)
execute function public.stock_counts_write_not_counted();

revoke all on function public.stock_count_amounts_base_quantity() from public, anon, authenticated, service_role;
revoke all on function public.fill_missing_stock_count_amounts() from public, anon, authenticated, service_role;
revoke all on function public.items_base_unit_locked_by_counts() from public, anon, authenticated, service_role;
revoke all on function public.stock_place_items_stamp_removed_at() from public, anon, authenticated, service_role;
revoke all on function public.stock_place_items_follow() from public, anon, authenticated, service_role;
revoke all on function public.stock_count_lines_guard() from public, anon, authenticated, service_role;
revoke all on function public.stock_counts_stamp() from public, anon, authenticated, service_role;
revoke all on function public.stock_counts_write_not_counted() from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Grants (no delete; nobody writes what the database calculates)
-- ---------------------------------------------------------------------------

revoke all on table public.stock_places from public, anon, authenticated, service_role;
revoke all on table public.stock_place_items from public, anon, authenticated, service_role;
revoke all on table public.stock_counts from public, anon, authenticated, service_role;
revoke all on table public.stock_count_lines from public, anon, authenticated, service_role;
revoke all on table public.stock_count_amounts from public, anon, authenticated, service_role;

grant select on table public.stock_places to authenticated;
grant insert (id, company_id, name, position) on table public.stock_places to authenticated;
grant update (name, position, archived_at) on table public.stock_places to authenticated;

grant select on table public.stock_place_items to authenticated;
grant insert (company_id, place_id, item_id) on table public.stock_place_items to authenticated;
grant update (removed_at) on table public.stock_place_items to authenticated;

grant select on table public.stock_counts to authenticated;
grant insert (id, company_id, count_date) on table public.stock_counts to authenticated;
grant update (count_date, finished_at, cancelled_at) on table public.stock_counts to authenticated;

grant select on table public.stock_count_lines to authenticated;
grant insert (company_id, count_id, item_id, place_id) on table public.stock_count_lines to authenticated;
grant update (place_id, removed_at) on table public.stock_count_lines to authenticated;

grant select on table public.stock_count_amounts to authenticated;
grant insert (company_id, line_id, item_id, package_id, quantity) on table public.stock_count_amounts to authenticated;
grant update (quantity) on table public.stock_count_amounts to authenticated;

-- ---------------------------------------------------------------------------
-- Row Level Security: every member reads, owner and admin write
-- ---------------------------------------------------------------------------

alter table public.stock_places enable row level security;
alter table public.stock_place_items enable row level security;
alter table public.stock_counts enable row level security;
alter table public.stock_count_lines enable row level security;
alter table public.stock_count_amounts enable row level security;

create policy stock_places_select_member
on public.stock_places for select to authenticated
using (access.is_member(company_id));

create policy stock_places_insert_owner_admin
on public.stock_places for insert to authenticated
with check (access.has_role(company_id, 'owner', 'admin'));

create policy stock_places_update_owner_admin
on public.stock_places for update to authenticated
using (access.has_role(company_id, 'owner', 'admin'))
with check (access.has_role(company_id, 'owner', 'admin'));

create policy stock_place_items_select_member
on public.stock_place_items for select to authenticated
using (access.is_member(company_id));

create policy stock_place_items_insert_owner_admin
on public.stock_place_items for insert to authenticated
with check (access.has_role(company_id, 'owner', 'admin'));

create policy stock_place_items_update_owner_admin
on public.stock_place_items for update to authenticated
using (access.has_role(company_id, 'owner', 'admin'))
with check (access.has_role(company_id, 'owner', 'admin'));

create policy stock_counts_select_member
on public.stock_counts for select to authenticated
using (access.is_member(company_id));

create policy stock_counts_insert_owner_admin
on public.stock_counts for insert to authenticated
with check (access.has_role(company_id, 'owner', 'admin'));

create policy stock_counts_update_owner_admin
on public.stock_counts for update to authenticated
using (access.has_role(company_id, 'owner', 'admin'))
with check (access.has_role(company_id, 'owner', 'admin'));

create policy stock_count_lines_select_member
on public.stock_count_lines for select to authenticated
using (access.is_member(company_id));

create policy stock_count_lines_insert_owner_admin
on public.stock_count_lines for insert to authenticated
with check (access.has_role(company_id, 'owner', 'admin'));

create policy stock_count_lines_update_owner_admin
on public.stock_count_lines for update to authenticated
using (access.has_role(company_id, 'owner', 'admin'))
with check (access.has_role(company_id, 'owner', 'admin'));

create policy stock_count_amounts_select_member
on public.stock_count_amounts for select to authenticated
using (access.is_member(company_id));

create policy stock_count_amounts_insert_owner_admin
on public.stock_count_amounts for insert to authenticated
with check (access.has_role(company_id, 'owner', 'admin'));

create policy stock_count_amounts_update_owner_admin
on public.stock_count_amounts for update to authenticated
using (access.has_role(company_id, 'owner', 'admin'))
with check (access.has_role(company_id, 'owner', 'admin'));

-- ---------------------------------------------------------------------------
-- Adding up, with the rights of whoever reads (security_invoker). One unknown
-- amount, or one place not counted, leaves the total missing: never a smaller
-- number that looks right.
-- ---------------------------------------------------------------------------

create view public.stock_count_line_totals with (security_invoker = true) as
select
  l.company_id, l.count_id, l.id as line_id, l.item_id, l.place_id,
  count(a.quantity) > 0 as is_counted,
  case when not bool_or(a.base_quantity_status = 'missing')
    then sum(a.base_quantity) end as base_quantity,
  coalesce(max(a.base_quantity_status), 'missing') as base_quantity_status
from public.stock_count_lines l
left join public.stock_count_amounts a on a.line_id = l.id and a.quantity is not null
where l.removed_at is null
group by l.id;

create view public.stock_count_item_totals with (security_invoker = true) as
select
  t.company_id, t.count_id, t.item_id,
  bool_and(t.is_counted) as is_counted,
  case when bool_and(t.base_quantity is not null)
    then sum(t.base_quantity) end as base_quantity,
  max(t.base_quantity_status) as base_quantity_status
from public.stock_count_line_totals t
group by t.company_id, t.count_id, t.item_id;

-- For the history: a closed count is partial when not_counted is above zero.
create view public.stock_count_summaries with (security_invoker = true) as
select
  t.company_id, t.count_id,
  count(*) as items,
  count(*) filter (where not t.is_counted) as not_counted,
  count(*) filter (where t.is_counted and t.base_quantity is null) as size_unknown
from public.stock_count_item_totals t
group by t.company_id, t.count_id;

revoke all on table public.stock_count_line_totals from public, anon, authenticated, service_role;
revoke all on table public.stock_count_item_totals from public, anon, authenticated, service_role;
revoke all on table public.stock_count_summaries from public, anon, authenticated, service_role;
grant select on table public.stock_count_line_totals to authenticated;
grant select on table public.stock_count_item_totals to authenticated;
grant select on table public.stock_count_summaries to authenticated;

-- ---------------------------------------------------------------------------
-- Saving the answers of one place
-- ---------------------------------------------------------------------------

-- An answer is an object: package id → closed packages, and "loose" → what is
-- open or loose, in the base unit. {"loose": 0} is "Acabou". Nothing typed, or
-- null, is not counted. This puts it in one form, so two answers can be
-- compared.
create function public.stock_answer(answer jsonb)
returns jsonb
language sql
immutable
security invoker
set search_path = ''
as $$
  select pg_catalog.jsonb_object_agg(
    case when typed.key = 'loose' then 'loose' else typed.key::uuid::text end,
    typed.value::numeric
  )
  from pg_catalog.jsonb_each_text(nullif(answer, 'null')) as typed
  where typed.value is not null;
$$;

-- Security invoker: the grants and policies above decide who may write.
--
-- answers: [{"item_id", "unit", "answer", "seen"}], in the order they were
-- counted. `unit` is the base unit it was typed in, and `seen` the answer that
-- was on the screen before this one.
--
-- Returns {"result", "finished", "conflicts"}. result:
--   saved      everything that is not in `conflicts` is stored
--   cancelled  the count was cancelled; nothing was saved
--   taken      there is no such count for this person; nothing was saved
-- A conflict has the item, the `stored` answer and why it was not saved:
--   changed    someone answered something else in the meantime
--   placed     it was sent with no place, and the item has one now or was
--              counted in one; `places` has them, each with its answer
--   unit       the base unit of the item is another one now
create function public.save_count_lines(
  company_id uuid,
  count_id uuid,
  place_id uuid,
  answers jsonb
)
returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
#variable_conflict use_column
declare
  stock_count public.stock_counts%rowtype;
  sent jsonb;
  sent_item uuid;
  wanted jsonb;
  stored jsonb;
  own public.stock_count_lines%rowtype;
  unplaced public.stock_count_lines%rowtype;
  target uuid;
  places jsonb;
  conflicts jsonb := '[]';
begin
  if pg_catalog.jsonb_typeof(answers) is distinct from 'array' then
    raise exception using errcode = 'check_violation', message = 'the answers are a list';
  end if;
  if pg_catalog.jsonb_array_length(answers) > 1000 then
    raise exception using errcode = 'check_violation', message = 'too many answers';
  end if;

  -- The lock of every item, always in the same order and before any row: two
  -- people with the same items wait for each other instead of colliding.
  for sent_item in
    select distinct (a.value ->> 'item_id')::uuid as id
    from pg_catalog.jsonb_array_elements(answers) as a
    order by id
  loop
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended('item_packages:' || sent_item::text, 0)
    );
  end loop;

  select * into stock_count
  from public.stock_counts c
  where c.id = save_count_lines.count_id and c.company_id = save_count_lines.company_id
  for share;
  if not found then
    return '{"result": "taken", "finished": false, "conflicts": []}';
  end if;
  if stock_count.cancelled_at is not null then
    return '{"result": "cancelled", "finished": false, "conflicts": []}';
  end if;

  for sent in
    select a.value from pg_catalog.jsonb_array_elements(answers) with ordinality as a
    order by a.ordinality
  loop
    sent_item := (sent ->> 'item_id')::uuid;
    wanted := public.stock_answer(sent -> 'answer');

    select * into own
    from public.stock_count_lines l
    where l.count_id = save_count_lines.count_id and l.item_id = sent_item
      and l.place_id is not distinct from save_count_lines.place_id;

    -- Counted with no place before, and now in one: the answer goes along.
    unplaced := null;
    if save_count_lines.place_id is not null
      and (own.id is null or own.removed_at is not null) then
      select * into unplaced
      from public.stock_count_lines l
      where l.count_id = save_count_lines.count_id and l.item_id = sent_item
        and l.place_id is null and l.removed_at is null;
    end if;

    target := coalesce(unplaced.id, case when own.removed_at is null then own.id end);
    select pg_catalog.jsonb_object_agg(coalesce(a.package_id::text, 'loose'), a.quantity)
    into stored
    from public.stock_count_amounts a
    where a.line_id = target and a.quantity is not null;

    if stored is distinct from wanted
      and stored is distinct from public.stock_answer(sent -> 'seen') then
      conflicts := conflicts || pg_catalog.jsonb_build_object(
        'item_id', sent_item, 'why', 'changed', 'stored', stored);
      continue;
    end if;

    -- The answer was taken back.
    if wanted is null then
      update public.stock_count_amounts a set quantity = null
      where a.line_id = target and a.quantity is not null;
      continue;
    end if;

    -- 2,000 g typed on a phone must not become 2,000 ml. The lock above keeps
    -- the unit as it is until the end.
    if not exists (
      select 1 from public.items i
      where i.id = sent_item and i.base_unit::text = sent ->> 'unit'
    ) then
      conflicts := conflicts || pg_catalog.jsonb_build_object(
        'item_id', sent_item, 'why', 'unit', 'stored', stored);
      continue;
    end if;

    -- A line with no place next to one that has a place would add the same
    -- stock up twice. The lines of this count are looked at too: the place may
    -- be archived by now, or the item may have left it.
    if target is null and save_count_lines.place_id is null then
      select pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object('place_id', p.id, 'answer', (
          select pg_catalog.jsonb_object_agg(coalesce(a.package_id::text, 'loose'), a.quantity)
          from public.stock_count_amounts a
          where a.line_id = l.id and a.quantity is not null
        ))
        order by p.position, p.id
      )
      into places
      from public.stock_places p
      left join public.stock_count_lines l
        on l.count_id = save_count_lines.count_id and l.item_id = sent_item
        and l.place_id = p.id and l.removed_at is null
      where p.company_id = save_count_lines.company_id
        and (
          l.id is not null
          or p.archived_at is null and exists (
            select 1 from public.stock_place_items s
            where s.place_id = p.id and s.item_id = sent_item and s.removed_at is null
          )
        );
      if places is not null then
        conflicts := conflicts || pg_catalog.jsonb_build_object(
          'item_id', sent_item, 'why', 'placed', 'stored', null, 'places', places);
        continue;
      end if;
    end if;

    -- A line that is new here puts the item in the place. Correcting one that
    -- was already here does not: the item may have left since an old count.
    if target is null or unplaced.id is not null then
      if save_count_lines.place_id is not null then
        insert into public.stock_place_items as s (company_id, place_id, item_id)
        values (save_count_lines.company_id, save_count_lines.place_id, sent_item)
        on conflict on constraint stock_place_items_key
        do update set removed_at = null where s.removed_at is not null;
      end if;

      if own.id is null and unplaced.id is null then
        insert into public.stock_count_lines (company_id, count_id, item_id, place_id)
        values (
          save_count_lines.company_id, save_count_lines.count_id,
          sent_item, save_count_lines.place_id
        )
        returning id into target;
      elsif own.id is null then
        update public.stock_count_lines l
        set place_id = save_count_lines.place_id
        where l.id = unplaced.id;
      elsif unplaced.id is null or stock_count.finished_at is null then
        -- It was here before, and comes back. The one with no place goes.
        target := own.id;
        update public.stock_count_lines l set removed_at = null
        where l.id = own.id and l.removed_at is not null;
        update public.stock_count_amounts a set quantity = null
        where a.line_id = unplaced.id and a.quantity is not null;
        update public.stock_count_lines l set removed_at = pg_catalog.now()
        where l.id = unplaced.id;
      end if;
      -- Else the count is closed and keeps its lines: the answer stays in the
      -- one with no place, and the total is the same.
    end if;

    update public.stock_count_amounts a set quantity = null
    where a.line_id = target and a.quantity is not null
      and not wanted ? coalesce(a.package_id::text, 'loose');

    -- Only what changed is calculated again.
    insert into public.stock_count_amounts as a (company_id, line_id, item_id, package_id, quantity)
    select
      save_count_lines.company_id, target, sent_item,
      nullif(typed.key, 'loose')::uuid, typed.value::numeric
    from pg_catalog.jsonb_each_text(wanted) as typed
    on conflict on constraint stock_count_amounts_key
    do update set quantity = excluded.quantity
    where a.quantity is distinct from excluded.quantity;
  end loop;

  return pg_catalog.jsonb_build_object(
    'result', 'saved',
    'finished', stock_count.finished_at is not null,
    'conflicts', conflicts
  );
end;
$$;

comment on function public.save_count_lines(uuid, uuid, uuid, jsonb) is
  'Saves the answers of one place of a count, and puts new items in the place. Sending it twice changes nothing.';

revoke all on function public.stock_answer(jsonb) from public, anon, service_role;
revoke all on function public.save_count_lines(uuid, uuid, uuid, jsonb) from public, anon, service_role;
grant execute on function public.stock_answer(jsonb) to authenticated;
grant execute on function public.save_count_lines(uuid, uuid, uuid, jsonb) to authenticated;
