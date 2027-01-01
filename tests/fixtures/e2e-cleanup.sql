-- End-to-end cleanup. Synthetic data only. Run as postgres by the E2E
-- helper (tests/e2e/db.ts) before every run, after the target check.
--
-- Deletes only what the E2E owns:
--   - accounts whose e-mail starts with `e2e-` (never `pgtap-`, never others);
--   - the E2E companies, whose ids start with `e2e00000-`;
--   - invites and memberships that point to either of them, and the
--     food cost entries, counts, places, recipes, invoices, suppliers and items
--     of those companies.
-- Prints one line saying what it deleted. Running it twice deletes nothing
-- the second time.
-- Session temp table: psql runs in autocommit, and it is gone when psql exits.
create temp table e2e_deleted (what text, n int);

do $$
declare
  n int;
begin
  delete from public.invites
  where email like 'e2e-%'
     or company_id::text like 'e2e00000-%'
     or invited_by in (select id from auth.users where email like 'e2e-%');
  get diagnostics n = row_count;
  insert into e2e_deleted values ('invites', n);

  delete from public.memberships
  where company_id::text like 'e2e00000-%'
     or user_id in (select id from auth.users where email like 'e2e-%');
  get diagnostics n = row_count;
  insert into e2e_deleted values ('memberships', n);

  -- What was not sold points to items, and the answer about it to a count.
  delete from public.stock_outflow_confirmations
  where company_id::text like 'e2e00000-%';
  -- The sales of a period point to a count (#113).
  delete from public.food_cost_sales
  where company_id::text like 'e2e00000-%';
  delete from public.stock_outflows
  where company_id::text like 'e2e00000-%';

  -- The costs a count has stored, and who closed it, point to accounts.
  delete from public.stock_valuations
  where company_id::text like 'e2e00000-%';
  -- The amounts of a count point to its lines, and those to a place.
  delete from public.stock_count_amounts
  where company_id::text like 'e2e00000-%';
  delete from public.stock_count_lines
  where company_id::text like 'e2e00000-%';
  delete from public.stock_counts
  where company_id::text like 'e2e00000-%';
  get diagnostics n = row_count;
  insert into e2e_deleted values ('counts', n);
  delete from public.stock_place_items
  where company_id::text like 'e2e00000-%';
  delete from public.stock_places
  where company_id::text like 'e2e00000-%';

  -- A recipe points to items, and its yield to a package.
  delete from public.recipe_lines
  where company_id::text like 'e2e00000-%';
  delete from public.recipes
  where company_id::text like 'e2e00000-%';
  get diagnostics n = row_count;
  insert into e2e_deleted values ('recipes', n);

  -- A line of an invoice points to what a supplier sells.
  delete from public.purchase_lines
  where company_id::text like 'e2e00000-%';
  delete from public.purchases
  where company_id::text like 'e2e00000-%';
  get diagnostics n = row_count;
  insert into e2e_deleted values ('invoices', n);

  -- What a supplier sells points to an item and a package.
  delete from public.supplier_items
  where company_id::text like 'e2e00000-%';
  delete from public.suppliers
  where company_id::text like 'e2e00000-%';
  get diagnostics n = row_count;
  insert into e2e_deleted values ('suppliers', n);

  -- An item points to its count package, and a package to its item.
  update public.items set count_package_id = null
  where company_id::text like 'e2e00000-%' and count_package_id is not null;
  delete from public.item_packages
  where company_id::text like 'e2e00000-%';
  delete from public.items
  where company_id::text like 'e2e00000-%';
  get diagnostics n = row_count;
  insert into e2e_deleted values ('items', n);

  delete from public.companies
  where id::text like 'e2e00000-%';
  get diagnostics n = row_count;
  insert into e2e_deleted values ('companies', n);

  -- auth.identities, sessions and refresh tokens go with the user (cascade
  -- inside the auth schema).
  delete from auth.users
  where email like 'e2e-%';
  get diagnostics n = row_count;
  insert into e2e_deleted values ('users', n);
end;
$$;

select 'e2e cleanup deleted: '
  || string_agg(n || ' ' || what, ', ' order by what)
from e2e_deleted;
