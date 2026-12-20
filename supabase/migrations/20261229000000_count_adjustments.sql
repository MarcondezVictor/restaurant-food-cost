-- #70, part 2: a closed count is corrected with adjustments
-- (modules/inventory/README.md, section 4; ADR 0012, rule 10).
--
-- A line of a closed count is never rewritten. A correction is a new line that
-- replaces it, with its own amounts, a reason, a day and an author. The undo
-- takes the newest one out, and the one before is worth again. Each place of
-- an item is one chain, and the views read only its end.
--
-- No security definer: everything runs with the rights of the person, and a
-- trigger refuses what a closed count may not become, whoever writes it.

-- ---------------------------------------------------------------------------
-- Columns
-- ---------------------------------------------------------------------------

create type public.stock_adjustment_reason as enum (
  'counted_wrong', -- "Contei errado"
  'typed_wrong', -- "Digitei errado"
  'other', -- "Outro motivo", with a short note
  'late', -- there was no answer: it came after closing, and no reason is asked
  'package' -- the size of a package was wrong on that day
);

alter table public.stock_count_lines
  add column replaces_id uuid,
  add column reason public.stock_adjustment_reason,
  add column note text
    check (note is null or (char_length(btrim(note)) >= 1 and char_length(note) <= 120)),
  add column created_by uuid default auth.uid() references auth.users (id),
  add constraint stock_count_lines_replaces_fkey
    foreign key (company_id, item_id, replaces_id)
    references public.stock_count_lines (company_id, item_id, id),
  add constraint stock_count_lines_reason_of_adjustment
    check (replaces_id is null or reason is not null),
  add constraint stock_count_lines_note_of_other
    check ((note is not null) = (reason is not distinct from 'other'));

comment on column public.stock_count_lines.replaces_id is
  'The line this one corrects, in a closed count. Empty: the first line of the item in that place.';
comment on column public.stock_count_lines.reason is
  'Why a closed count was corrected. Empty: written while the count was open, or by closing it.';
comment on column public.stock_count_lines.note is
  'What happened, in a few words, when the reason is "other". Never who made the mistake.';
comment on column public.stock_count_lines.created_by is
  'Who wrote the line. Written only by the database. Empty in the lines from before #70.';

-- One chain for each item in each place: one first line, and at most one line
-- that is worth over each one. The first is what closing writes down.
alter table public.stock_count_lines drop constraint stock_count_lines_key;
create unique index stock_count_lines_first_key
  on public.stock_count_lines (count_id, item_id, place_id) nulls not distinct
  where replaces_id is null;
create unique index stock_count_lines_next_key
  on public.stock_count_lines (replaces_id)
  where removed_at is null;

grant insert (replaces_id, reason, note) on table public.stock_count_lines to authenticated;

-- ---------------------------------------------------------------------------
-- What a closed count may become (security invoker)
-- ---------------------------------------------------------------------------

-- Closed, and with its costs stored: from then on it is corrected only with
-- adjustments. While it closes, closing still writes the empty lines.
create function public.stock_count_is_sealed(count_id uuid)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce((
    select c.finished_at is not null and exists (
      select 1 from public.stock_valuations v where v.count_id = c.id
    )
    from public.stock_counts c where c.id = stock_count_is_sealed.count_id
  ), false);
$$;

-- The line of an item in a place that a new answer goes over: the end of its
-- chain, or a first line that was taken out while the count was open.
create function public.stock_count_line_at(count_id uuid, item_id uuid, place_id uuid)
returns setof public.stock_count_lines
language sql
stable
security invoker
set search_path = ''
as $$
  select l.*
  from public.stock_count_lines l
  where l.count_id = stock_count_line_at.count_id and l.item_id = stock_count_line_at.item_id
    and l.place_id is not distinct from stock_count_line_at.place_id
    and (l.removed_at is null or l.replaces_id is null)
    and not exists (
      select 1 from public.stock_count_lines n
      where n.replaces_id = l.id and n.removed_at is null
    )
  order by l.removed_at nulls first
  limit 1;
$$;

-- R23, with the chains. While a count is open, or closing, nothing changes.
-- Closed, a line is added only over the end of its chain, with a reason, and
-- the only change is the undo of the newest adjustment.
create or replace function public.stock_count_lines_guard()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  finished timestamptz;
  replaced public.stock_count_lines%rowtype;
  had_answer boolean := false;
  is_still_there boolean;
begin
  -- The lock makes it wait for someone who is closing the count.
  select c.finished_at into finished
  from public.stock_counts c where c.id = new.count_id for share;

  if tg_op = 'INSERT' then
    if new.replaces_id is null and new.reason is null then
      if finished is not null and public.stock_count_is_sealed(new.count_id) then
        raise exception using
          errcode = 'check_violation',
          message = 'a closed count is corrected with an adjustment',
          constraint = 'stock_count_lines_adjusted';
      end if;
      return new;
    end if;
    if finished is null then
      raise exception using
        errcode = 'check_violation',
        message = 'only a closed count has adjustments',
        constraint = 'stock_count_lines_adjusted';
    end if;

    if new.replaces_id is not null then
      select * into replaced from public.stock_count_lines l where l.id = new.replaces_id;
      if replaced.count_id <> new.count_id
        or replaced.place_id is distinct from new.place_id
        or (replaced.removed_at is not null and replaced.replaces_id is not null) then
        raise exception using
          errcode = 'check_violation',
          message = 'an adjustment goes over the end of its chain',
          constraint = 'stock_count_lines_chain';
      end if;
      had_answer := replaced.removed_at is null and exists (
        select 1 from public.stock_count_amounts a
        where a.line_id = replaced.id and a.quantity is not null
      );
    end if;
    -- With no answer before, it is late, and no reason is asked. Over one, a
    -- person says why.
    if (new.reason = 'late') = had_answer then
      raise exception using
        errcode = 'check_violation',
        message = 'only an answer that was missing comes late',
        constraint = 'stock_count_lines_late';
    end if;
    return new;
  end if;

  if not public.stock_count_is_sealed(new.count_id) then
    -- As in R23.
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
  end if;

  if (new.company_id, new.count_id, new.item_id, new.place_id, new.replaces_id,
      new.reason, new.note, new.created_at, new.created_by)
    is distinct from (old.company_id, old.count_id, old.item_id, old.place_id, old.replaces_id,
      old.reason, old.note, old.created_at, old.created_by)
    or old.removed_at is not null and new.removed_at is null
    or old.removed_at is null and new.removed_at is not null and old.reason is null then
    raise exception using
      errcode = 'check_violation',
      message = 'a closed count keeps its lines',
      constraint = 'stock_count_lines_closed';
  end if;
  if new.removed_at is null or old.removed_at is not null then
    new.removed_at := old.removed_at;
    return new;
  end if;

  -- The undo of an adjustment: only the newest of its chain.
  if exists (
    select 1 from public.stock_count_lines n
    where n.replaces_id = old.id and n.removed_at is null
  ) then
    raise exception using
      errcode = 'check_violation',
      message = 'only the newest correction can be undone',
      constraint = 'stock_count_lines_newest';
  end if;
  new.removed_at := pg_catalog.now();
  return new;
end;
$$;

drop trigger stock_count_lines_guard on public.stock_count_lines;
create trigger stock_count_lines_guard
before insert or update on public.stock_count_lines
for each row execute function public.stock_count_lines_guard();

-- What was typed stays. An adjustment gets its amounts in the transaction that
-- writes it, and a size that nobody knew is still filled (ADR 0012, rule 7).
create function public.stock_count_amounts_closed()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  line public.stock_count_lines%rowtype;
begin
  select * into line from public.stock_count_lines l where l.id = new.line_id;
  if not public.stock_count_is_sealed(line.count_id) then
    return new;
  end if;
  -- created_at is now() and nobody may write it: the same transaction.
  if line.reason is not null and line.removed_at is null and line.created_at = pg_catalog.now()
    and (tg_op = 'INSERT' or old.line_id = new.line_id) then
    return new;
  end if;
  if tg_op = 'UPDATE'
    and (new.line_id, new.package_id, new.quantity) is not distinct from (old.line_id, old.package_id, old.quantity)
    and old.base_quantity_status = 'missing' then
    return new;
  end if;
  raise exception using
    errcode = 'check_violation',
    message = 'a closed count keeps what was typed',
    constraint = 'stock_count_amounts_closed';
end;
$$;

create trigger stock_count_amounts_closed
before insert or update on public.stock_count_amounts
for each row execute function public.stock_count_amounts_closed();

-- Closing writes the first lines. The same as in R23, with the new key.
create or replace function public.stock_counts_write_not_counted()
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
  on conflict (count_id, item_id, place_id) where replaces_id is null do nothing;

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
  on conflict (count_id, item_id, place_id) where replaces_id is null
  do update set removed_at = null;

  return null;
end;
$$;

revoke all on function public.stock_count_amounts_closed() from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Reading: only the end of each chain
-- ---------------------------------------------------------------------------

create or replace view public.stock_count_line_totals with (security_invoker = true) as
select
  l.company_id, l.count_id, l.id as line_id, l.item_id, l.place_id,
  count(a.quantity) > 0 as is_counted,
  case when not bool_or(a.base_quantity_status = 'missing')
    then sum(a.base_quantity) end as base_quantity,
  coalesce(max(a.base_quantity_status), 'missing') as base_quantity_status
from public.stock_count_lines l
left join public.stock_count_amounts a on a.line_id = l.id and a.quantity is not null
where l.removed_at is null
  and not exists (
    select 1 from public.stock_count_lines n
    where n.replaces_id = l.id and n.removed_at is null
  )
group by l.id;

-- A package of the line has another size today than when it was saved: the
-- adjustment "package" stores it again (the same rule as the trigger of R23).
create function public.stock_count_line_outdated(line_id uuid)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  with recursive down (amount_id, package_id, base, status) as (
    select a.id, a.package_id, a.quantity, 'real'::public.data_status
    from public.stock_count_amounts a
    where a.line_id = stock_count_line_outdated.line_id
      and a.package_id is not null and a.quantity > 0
    union all
    select d.amount_id, p.of_package_id, d.base * p.quantity, greatest(d.status, p.quantity_status)
    from down d
    join public.item_packages p on p.id = d.package_id
  )
  select exists (
    select 1
    from down d
    join public.stock_count_amounts a on a.id = d.amount_id
    cross join lateral (select nullif(round(d.base, 6), 0) as base) as today
    where d.package_id is null
      and (today.base, case when today.base is null then 'missing' else d.status end)
        is distinct from (a.base_quantity, a.base_quantity_status)
  );
$$;

-- What a closed count was worth when it closed: the quantities and the costs
-- of that moment. Only the items it had then.
create function public.stock_count_closing_value(company_id uuid, count_id uuid)
returns table (value numeric, known_value numeric)
language sql
stable
security invoker
set search_path = ''
as $$
  with one as (
    select case when (e.value ->> 'quantity')::numeric = 0 then 0.00
      else round(round((e.value ->> 'quantity')::numeric * (e.value ->> 'unit_cost')::numeric, 10), 2)
    end as value
    from public.stock_counts c
    join public.stock_valuations v on v.count_id = c.id and v.kind = 'closing'
    cross join lateral pg_catalog.jsonb_each(v.costs) as e
    where c.id = stock_count_closing_value.count_id and c.company_id = stock_count_closing_value.company_id
      and c.finished_at is not null and c.cancelled_at is null
      and exists (
        select 1 from public.stock_count_lines l
        where l.count_id = c.id and l.item_id = e.key::uuid
          and l.reason is null and l.removed_at is null
      )
  )
  select case when bool_and(one.value is not null) then sum(one.value) end, coalesce(sum(one.value), 0)
  from one
  having count(*) > 0;
$$;

comment on function public.stock_count_closing_value(uuid, uuid) is
  'What a closed count was worth when it closed, before any correction or update.';

-- ---------------------------------------------------------------------------
-- Saving the answers of one place
-- ---------------------------------------------------------------------------

-- As in R23, and in a closed count an answer is an adjustment. Each one may
-- have "reason" and "note": one that is different from an answer that is there
-- needs a reason, and one where there was none is "late", with no reason.
--
-- Another conflict, in a closed count:
--   reason     it is a correction, and it came with no reason; nothing changed
-- "package" with the same answer stores it again with the packages of today,
-- when one of them has another size now.
create or replace function public.save_count_lines(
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
  why public.stock_adjustment_reason;
  said text;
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

    own := null;
    select * into own
    from public.stock_count_line_at(save_count_lines.count_id, sent_item, save_count_lines.place_id);

    -- Counted with no place before, and now in one: the answer goes along.
    unplaced := null;
    if save_count_lines.place_id is not null
      and (own.id is null or own.removed_at is not null) then
      select * into unplaced
      from public.stock_count_line_at(save_count_lines.count_id, sent_item, null) as l
      where l.removed_at is null;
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

    -- 2,000 g typed on a phone must not become 2,000 ml. The lock above keeps
    -- the unit as it is until the end.
    if wanted is not null and not exists (
      select 1 from public.items i
      where i.id = sent_item and i.base_unit::text = sent ->> 'unit'
    ) then
      conflicts := conflicts || pg_catalog.jsonb_build_object(
        'item_id', sent_item, 'why', 'unit', 'stored', stored);
      continue;
    end if;

    -- The same answer changes nothing. While the count is open, it still moves
    -- an answer with no place into this one. In a closed count, "package"
    -- stores it again when a package has another size now.
    if stored is not distinct from wanted and (
      case when stock_count.finished_at is null then unplaced.id is null
      else target is null
        or sent ->> 'reason' is distinct from 'package'
        or not public.stock_count_line_outdated(target)
      end
    ) then
      continue;
    end if;

    -- The answer was taken back, while the count was open.
    if wanted is null and stock_count.finished_at is null then
      update public.stock_count_amounts a set quantity = null
      where a.line_id = target and a.quantity is not null;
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
      left join lateral (
        select o.id from public.stock_count_line_at(save_count_lines.count_id, sent_item, p.id) as o
        where o.removed_at is null
      ) as l on true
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

    -- A closed count: a new line over the end of the chain, and nothing it had
    -- changes. The item is not put in a place: that is for the next counts.
    if stock_count.finished_at is not null then
      if stored is null then
        why := 'late';
        said := null;
      else
        why := case when sent ->> 'reason' in ('counted_wrong', 'typed_wrong', 'other', 'package')
          then (sent ->> 'reason')::public.stock_adjustment_reason end;
        said := case when why = 'other' then nullif(btrim(sent ->> 'note'), '') end;
        if why is null or why = 'other' and said is null then
          conflicts := conflicts || pg_catalog.jsonb_build_object(
            'item_id', sent_item, 'why', 'reason', 'stored', stored);
          continue;
        end if;
      end if;

      insert into public.stock_count_lines (company_id, count_id, item_id, place_id, replaces_id, reason, note)
      values (
        save_count_lines.company_id, save_count_lines.count_id, sent_item,
        case when unplaced.id is null then save_count_lines.place_id end,
        coalesce(target, own.id), why, said
      )
      returning id into target;
      insert into public.stock_count_amounts (company_id, line_id, item_id, package_id, quantity)
      select
        save_count_lines.company_id, target, sent_item,
        nullif(typed.key, 'loose')::uuid, typed.value::numeric
      from pg_catalog.jsonb_each_text(wanted) as typed;
      continue;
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
      else
        -- It was here before, and comes back. The one with no place goes.
        target := own.id;
        update public.stock_count_lines l set removed_at = null
        where l.id = own.id and l.removed_at is not null;
        update public.stock_count_amounts a set quantity = null
        where a.line_id = unplaced.id and a.quantity is not null;
        update public.stock_count_lines l set removed_at = pg_catalog.now()
        where l.id = unplaced.id;
      end if;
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
  'Saves the answers of one place of a count, and puts new items in the place. In a closed count, an answer is an adjustment. Sending it twice changes nothing.';

revoke all on function public.stock_count_is_sealed(uuid) from public, anon, service_role;
revoke all on function public.stock_count_line_at(uuid, uuid, uuid) from public, anon, service_role;
revoke all on function public.stock_count_line_outdated(uuid) from public, anon, service_role;
revoke all on function public.stock_count_closing_value(uuid, uuid) from public, anon, service_role;
grant execute on function public.stock_count_is_sealed(uuid) to authenticated;
grant execute on function public.stock_count_line_at(uuid, uuid, uuid) to authenticated;
grant execute on function public.stock_count_line_outdated(uuid) to authenticated;
grant execute on function public.stock_count_closing_value(uuid, uuid) to authenticated;
