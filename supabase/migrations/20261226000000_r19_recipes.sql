-- R19: how the house makes its own ingredients (modules/recipes/README.md).
--
-- As in R7: everything is revoked first and only what the app needs is
-- granted back. Nobody deletes: a line is taken out and can come back.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

-- Targets of the foreign keys below. With the unit and the kind in the key,
-- an item in a recipe cannot change either of them, and needs no trigger.
alter table public.items
  add constraint items_base_unit_key unique (company_id, id, base_unit),
  add constraint items_kind_key unique (company_id, id, kind);

create table public.recipes (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id),
  item_id uuid not null,
  item_kind public.item_kind not null default 'prepared'
    check (item_kind = 'prepared'),
  yield_quantity numeric check (yield_quantity > 0 and yield_quantity <= 1000000),
  yield_status public.data_status not null default 'missing',
  yield_package_id uuid,
  base_unit public.base_unit,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  -- Target of the composite foreign key of recipe_lines.
  unique (company_id, id),
  constraint recipes_item_key unique (company_id, item_id),
  constraint recipes_yield_matches_status
    check ((yield_quantity is null) = (yield_status = 'missing')),
  constraint recipes_unit_comes_with_yield
    check ((yield_quantity is null) = (base_unit is null)),
  constraint recipes_package_needs_yield
    check (yield_package_id is null or yield_quantity is not null),
  -- Same company, and made in the house.
  constraint recipes_item_fkey
    foreign key (company_id, item_id, item_kind)
    references public.items (company_id, id, kind),
  -- Not checked while base_unit is empty: with no yield, the unit of the item
  -- can still be corrected.
  constraint recipes_base_unit_fkey
    foreign key (company_id, item_id, base_unit)
    references public.items (company_id, id, base_unit),
  constraint recipes_yield_package_fkey
    foreign key (item_id, yield_package_id)
    references public.item_packages (item_id, id)
);

comment on table public.recipes is
  'How one prepared item is made: what comes out here, what goes in on recipe_lines.';
comment on column public.recipes.yield_quantity is
  'As typed: how many of yield_package_id, or of the base unit when it is empty. Its size in base units is calculated when it is read (ADR 0012, rule 3).';
comment on column public.recipes.base_unit is
  'The unit of the item when the yield was said. Empty while there is no yield.';

create table public.recipe_lines (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id),
  recipe_id uuid not null,
  item_id uuid not null,
  base_unit public.base_unit not null,
  position integer not null check (position > 0),
  quantity numeric check (quantity > 0 and quantity <= 1000000),
  quantity_status public.data_status not null default 'missing',
  before_cleaning boolean not null default false,
  is_piece boolean not null default false,
  created_at timestamptz not null default now(),
  removed_at timestamptz,
  -- One row for each ingredient, the ones taken out included: adding it again
  -- brings the same row back.
  constraint recipe_lines_item_key unique (recipe_id, item_id),
  constraint recipe_lines_quantity_matches_status
    check ((quantity is null) = (quantity_status = 'missing')),
  constraint recipe_lines_piece_before_cleaning
    check (before_cleaning or not is_piece),
  constraint recipe_lines_recipe_fkey
    foreign key (company_id, recipe_id) references public.recipes (company_id, id),
  -- Same company, and the quantity in the unit of the item.
  constraint recipe_lines_item_fkey
    foreign key (company_id, item_id, base_unit)
    references public.items (company_id, id, base_unit)
);

comment on table public.recipe_lines is
  'What goes in a recipe, in the base unit of each ingredient.';
comment on column public.recipe_lines.before_cleaning is
  'The quantity was weighed before cleaning: what is thrown away is already in the yield, so the loss of the ingredient does not apply.';
comment on column public.recipe_lines.is_piece is
  'The piece that is cut into portions. Its quantity and the yield are one answer, and are corrected together.';

create index recipe_lines_company_id_item_id_idx
  on public.recipe_lines (company_id, item_id);
create unique index recipe_lines_one_piece_key
  on public.recipe_lines (recipe_id)
  where is_piece and removed_at is null;

-- ---------------------------------------------------------------------------
-- Triggers (security invoker)
-- ---------------------------------------------------------------------------

-- No preparation goes into itself, directly or through others. One lock per
-- company, taken BEFORE it looks and held until the transaction ends: "A goes
-- in B" and "B goes in A", saved at the same time, are checked one after the
-- other. Being an AFTER trigger, it sees every row the statement wrote.
create function public.recipe_lines_no_cycle()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  made uuid;
begin
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('recipes:' || new.company_id::text, 0)
  );

  select r.item_id into made from public.recipes r where r.id = new.recipe_id;

  if exists (
    -- "union" (not "union all") ends the walk if it meets an item twice.
    with recursive inside (id) as (
      select new.item_id
      union
      select l.item_id
      from inside i
      join public.recipes r on r.item_id = i.id
      join public.recipe_lines l on l.recipe_id = r.id and l.removed_at is null
    )
    select 1 from inside where inside.id = made
  ) then
    raise exception using
      errcode = 'check_violation',
      message = 'a preparation cannot go into itself, directly or through others',
      constraint = 'recipe_lines_no_cycle';
  end if;

  return null;
end;
$$;

create trigger recipe_lines_no_cycle
after insert or update of recipe_id, item_id, removed_at on public.recipe_lines
for each row
when (new.removed_at is null)
execute function public.recipe_lines_no_cycle();

-- The version goes up at every change, as in the invoices (R13).
create function public.recipes_stamp_version()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.version := old.version + 1;
  return new;
end;
$$;

create trigger recipes_stamp_version
before update on public.recipes
for each row execute function public.recipes_stamp_version();

-- The real time, as in R7.
create function public.recipe_lines_stamp_removed_at()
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

create trigger recipe_lines_stamp_removed_at
before update of removed_at on public.recipe_lines
for each row execute function public.recipe_lines_stamp_removed_at();

revoke all on function public.recipe_lines_no_cycle() from public, anon, authenticated, service_role;
revoke all on function public.recipes_stamp_version() from public, anon, authenticated, service_role;
revoke all on function public.recipe_lines_stamp_removed_at() from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Grants (no delete; what a recipe makes and what a line is never change)
-- ---------------------------------------------------------------------------

revoke all on table public.recipes from public, anon, authenticated, service_role;
revoke all on table public.recipe_lines from public, anon, authenticated, service_role;

grant select on table public.recipes to authenticated;
grant insert (
  company_id, item_id, yield_quantity, yield_status, yield_package_id, base_unit
) on table public.recipes to authenticated;
grant update (
  yield_quantity, yield_status, yield_package_id, base_unit
) on table public.recipes to authenticated;

grant select on table public.recipe_lines to authenticated;
grant insert (
  company_id, recipe_id, item_id, base_unit, position,
  quantity, quantity_status, before_cleaning, is_piece
) on table public.recipe_lines to authenticated;
grant update (
  base_unit, position, quantity, quantity_status, before_cleaning, is_piece, removed_at
) on table public.recipe_lines to authenticated;

-- ---------------------------------------------------------------------------
-- Row Level Security: every member reads, owner and admin write
-- ---------------------------------------------------------------------------

alter table public.recipes enable row level security;
alter table public.recipe_lines enable row level security;

create policy recipes_select_member
on public.recipes for select to authenticated
using (access.is_member(company_id));

create policy recipes_insert_owner_admin
on public.recipes for insert to authenticated
with check (access.has_role(company_id, 'owner', 'admin'));

create policy recipes_update_owner_admin
on public.recipes for update to authenticated
using (access.has_role(company_id, 'owner', 'admin'))
with check (access.has_role(company_id, 'owner', 'admin'));

create policy recipe_lines_select_member
on public.recipe_lines for select to authenticated
using (access.is_member(company_id));

create policy recipe_lines_insert_owner_admin
on public.recipe_lines for insert to authenticated
with check (access.has_role(company_id, 'owner', 'admin'));

create policy recipe_lines_update_owner_admin
on public.recipe_lines for update to authenticated
using (access.has_role(company_id, 'owner', 'admin'))
with check (access.has_role(company_id, 'owner', 'admin'));

-- ---------------------------------------------------------------------------
-- Saving a recipe whole
-- ---------------------------------------------------------------------------

-- Security invoker: the grants and policies above decide who may write.
--
-- seen_version: the one that was on the screen, null when there was no recipe.
-- recipe: yield_quantity, yield_status, yield_package_id and base_unit.
-- lines: all of them, in order, each with item_id, base_unit, quantity and
-- quantity_status; none is fine. Numbers may come as text, so no digit is lost
-- in JSON. before_cleaning and is_piece may be left out: the line keeps what
-- it has, because nobody was asked, and a new one starts with "no".
--
-- Returns what happened:
--   created    saved now, as version 1
--   corrected  saved now, as the version after the one that was seen
--   same       it was already saved like this
--   conflict   someone else changed or started it first; nothing was written
create function public.save_recipe(
  company_id uuid,
  item_id uuid,
  seen_version integer,
  recipe jsonb,
  lines jsonb
)
returns text
language plpgsql
volatile
security invoker
set search_path = ''
as $$
#variable_conflict use_column
declare
  wanted public.recipes%rowtype;
  stored public.recipes%rowtype;
  wanted_lines jsonb;
  stored_lines jsonb;
begin
  -- Left out by mistake, the yield would be erased in silence.
  if recipe ->> 'yield_status' is null then
    raise exception using
      errcode = 'check_violation', message = 'the yield must say its status, also when it is missing';
  end if;
  if lines is null or pg_catalog.jsonb_typeof(lines) <> 'array' then
    raise exception using errcode = 'check_violation', message = 'the lines must be a list';
  end if;
  if pg_catalog.jsonb_array_length(lines) > 100 then
    raise exception using errcode = 'check_violation', message = 'too many lines';
  end if;
  if (
    select count(distinct (sent.value ->> 'item_id')::uuid) <> count(*)
    from pg_catalog.jsonb_array_elements(lines) as sent
  ) then
    raise exception using
      errcode = 'check_violation', message = 'an ingredient shows up once in a recipe';
  end if;

  wanted := pg_catalog.jsonb_populate_record(null::public.recipes, recipe);

  -- The lock of the loop check, before any row: whoever comes second sees what
  -- the first one saved.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('recipes:' || save_recipe.company_id::text, 0)
  );

  select * into stored
  from public.recipes r
  where r.company_id = save_recipe.company_id and r.item_id = save_recipe.item_id;

  -- The same shape for both, so that they can be compared. In jsonb, 600 and
  -- 600.000 are the same number.
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'item_id', w.item_id,
    'base_unit', w.base_unit,
    'position', sent.ordinality,
    'quantity', w.quantity,
    'quantity_status', coalesce(w.quantity_status, 'missing'),
    'before_cleaning', coalesce(w.before_cleaning, l.before_cleaning, false),
    'is_piece', coalesce(w.is_piece, l.is_piece, false)
  ) order by sent.ordinality), '[]')
  into wanted_lines
  from pg_catalog.jsonb_array_elements(lines) with ordinality as sent
  cross join lateral pg_catalog.jsonb_populate_record(null::public.recipe_lines, sent.value) as w
  left join public.recipe_lines l
    on l.recipe_id = stored.id and l.item_id = w.item_id and l.removed_at is null;

  if stored.id is null then
    if seen_version is not null then
      return 'conflict';
    end if;
    insert into public.recipes (
      company_id, item_id, yield_quantity, yield_status, yield_package_id, base_unit
    )
    values (
      save_recipe.company_id, save_recipe.item_id, wanted.yield_quantity,
      wanted.yield_status, wanted.yield_package_id, wanted.base_unit
    )
    returning * into stored;
  else
    select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'item_id', l.item_id,
      'base_unit', l.base_unit,
      'position', l.position,
      'quantity', l.quantity,
      'quantity_status', l.quantity_status,
      'before_cleaning', l.before_cleaning,
      'is_piece', l.is_piece
    ) order by l.position, l.item_id), '[]')
    into stored_lines
    from public.recipe_lines l
    where l.recipe_id = stored.id and l.removed_at is null;

    if stored_lines = wanted_lines and (
      stored.yield_quantity, stored.yield_status, stored.yield_package_id, stored.base_unit
    ) is not distinct from (
      wanted.yield_quantity, wanted.yield_status, wanted.yield_package_id, wanted.base_unit
    ) then
      return 'same';
    end if;
    if stored.version is distinct from seen_version then
      return 'conflict';
    end if;

    update public.recipes r
    set yield_quantity = wanted.yield_quantity,
      yield_status = wanted.yield_status,
      yield_package_id = wanted.yield_package_id,
      base_unit = wanted.base_unit
    where r.id = stored.id;
    -- Reads but does not write: the policy hides the row from the update.
    if not found then
      raise exception using
        errcode = 'insufficient_privilege', message = 'only the owner and the admin change a recipe';
    end if;

    -- What leaves goes first, so that it is in no loop and is not the piece.
    update public.recipe_lines l
    set removed_at = pg_catalog.now()
    where l.recipe_id = stored.id and l.removed_at is null
      and not exists (
        select 1 from pg_catalog.jsonb_array_elements(wanted_lines) as w
        where (w.value ->> 'item_id')::uuid = l.item_id
      );
    update public.recipe_lines l
    set is_piece = false
    from pg_catalog.jsonb_array_elements(wanted_lines) as w
    where l.recipe_id = stored.id and l.is_piece
      and (w.value ->> 'item_id')::uuid = l.item_id
      and not (w.value ->> 'is_piece')::boolean;
  end if;

  insert into public.recipe_lines (
    company_id, recipe_id, item_id, base_unit, position,
    quantity, quantity_status, before_cleaning, is_piece
  )
  select
    save_recipe.company_id, stored.id, w.item_id, w.base_unit, w.position,
    w.quantity, w.quantity_status, w.before_cleaning, w.is_piece
  from pg_catalog.jsonb_populate_recordset(null::public.recipe_lines, wanted_lines) as w
  order by w.position
  on conflict on constraint recipe_lines_item_key do update set
    base_unit = excluded.base_unit,
    position = excluded.position,
    quantity = excluded.quantity,
    quantity_status = excluded.quantity_status,
    before_cleaning = excluded.before_cleaning,
    is_piece = excluded.is_piece,
    removed_at = null;

  return case when seen_version is null then 'created' else 'corrected' end;
end;
$$;

comment on function public.save_recipe(uuid, uuid, integer, jsonb, jsonb) is
  'Saves the yield and all the lines of a recipe, or nothing. Returns created, corrected, same or conflict.';

revoke all on function public.save_recipe(uuid, uuid, integer, jsonb, jsonb) from public, anon, service_role;
grant execute on function public.save_recipe(uuid, uuid, integer, jsonb, jsonb) to authenticated;
