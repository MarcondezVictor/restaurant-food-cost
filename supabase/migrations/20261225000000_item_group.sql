-- #71: food, beverage or neither, so that the food cost of one does not hide
-- the other (modules/items/README.md, section 4).

create type public.item_group as enum ('food', 'beverage', 'other');

-- Items from before this migration stay empty: nobody said what they are.
alter table public.items add column item_group public.item_group;

comment on column public.items.item_group is
  'Where it is used the most. Empty: nobody answered yet, never to be read as food without saying so. Other is out of the food cost.';

-- The policies of R7 decide who writes: owner and admin.
grant insert (item_group), update (item_group) on table public.items to authenticated;

-- create_item of R9, with the group: required, and part of the comparison with
-- what this draft already saved. The rest is the same, and so are the grants.
--
-- packages: from the outside in, each one holding the next, the last one
-- holding the base unit: [{"name", "quantity", "quantity_status"}, …].
-- count_level: position in that list (0 is the outermost), null for the base
-- unit. Numbers may come as text, so no digit is lost in JSON.
--
-- Returns what happened:
--   created    saved now
--   same       this draft was already saved, with the same answers
--   different  this draft was already saved, with other answers; not changed
--   taken      the id belongs to a row this person cannot see in this company
create or replace function public.create_item(
  company_id uuid,
  draft_id uuid,
  item jsonb,
  packages jsonb,
  count_level integer
)
returns text
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  levels constant integer := pg_catalog.jsonb_array_length(packages);
  wanted public.items%rowtype;
  stored public.items%rowtype;
  inner_id uuid;
  count_id uuid;
begin
  if levels > 5 or count_level < 0 or count_level >= levels then
    raise exception using
      errcode = 'check_violation',
      message = 'too many packages, or a count level that does not exist';
  end if;

  wanted.name := item ->> 'name';
  wanted.kind := (item ->> 'kind')::public.item_kind;
  wanted.item_group := (item ->> 'item_group')::public.item_group;
  wanted.base_unit := (item ->> 'base_unit')::public.base_unit;
  wanted.unit_size := (item ->> 'unit_size')::numeric;
  wanted.unit_size_unit := (item ->> 'unit_size_unit')::public.base_unit;
  wanted.unit_size_status := (item ->> 'unit_size_status')::public.data_status;
  wanted.loss_percent := (item ->> 'loss_percent')::numeric;
  wanted.loss_status := (item ->> 'loss_status')::public.data_status;

  if wanted.item_group is null then
    raise exception using
      errcode = 'check_violation',
      message = 'a new item needs its group';
  end if;

  -- "on conflict (id)" looks at the id before the name, and waits for the
  -- same draft being saved at the same moment by a second tap.
  insert into public.items (
    id, company_id, name, kind, item_group, base_unit,
    unit_size, unit_size_unit, unit_size_status, loss_percent, loss_status
  )
  values (
    draft_id, create_item.company_id, wanted.name, wanted.kind, wanted.item_group,
    wanted.base_unit, wanted.unit_size, wanted.unit_size_unit, wanted.unit_size_status,
    wanted.loss_percent, wanted.loss_status
  )
  on conflict (id) do nothing;

  if found then
    -- From the inside out: the package inside must exist first.
    for level in reverse levels - 1 .. 0 loop
      insert into public.item_packages (
        company_id, item_id, name, quantity, quantity_status, of_package_id
      )
      values (
        create_item.company_id,
        draft_id,
        packages -> level ->> 'name',
        (packages -> level ->> 'quantity')::numeric,
        (packages -> level ->> 'quantity_status')::public.data_status,
        inner_id
      )
      returning id into inner_id;

      if level = count_level then
        count_id := inner_id;
      end if;
    end loop;

    if count_id is not null then
      update public.items set count_package_id = count_id where id = draft_id;
    end if;
    return 'created';
  end if;

  select * into stored
  from public.items i
  where i.id = draft_id and i.company_id = create_item.company_id;
  if not found then
    return 'taken';
  end if;

  if stored.archived_at is not null
    or (
      stored.name, stored.kind, stored.item_group, stored.base_unit, stored.unit_size,
      stored.unit_size_unit, stored.unit_size_status, stored.loss_percent,
      stored.loss_status
    ) is distinct from (
      wanted.name, wanted.kind, wanted.item_group, wanted.base_unit, wanted.unit_size,
      wanted.unit_size_unit, wanted.unit_size_status, wanted.loss_percent,
      wanted.loss_status
    )
    or (select p.name from public.item_packages p where p.id = stored.count_package_id)
      is distinct from (packages -> count_level ->> 'name')
  then
    return 'different';
  end if;

  -- Names are unique among the packages of one item, so they stand for the
  -- links between them.
  if exists (
    with wanted_packages as (
      select
        p.value ->> 'name' as name,
        (p.value ->> 'quantity')::numeric as quantity,
        (p.value ->> 'quantity_status')::public.data_status as quantity_status,
        lead(p.value ->> 'name') over (order by p.ordinality) as inside
      from pg_catalog.jsonb_array_elements(packages) with ordinality as p
    ),
    stored_packages as (
      select p.name, p.quantity, p.quantity_status, i.name as inside
      from public.item_packages p
      left join public.item_packages i on i.id = p.of_package_id
      where p.item_id = draft_id
    )
    (table wanted_packages except table stored_packages)
    union all
    (table stored_packages except table wanted_packages)
  ) then
    return 'different';
  end if;

  return 'same';
end;
$$;
