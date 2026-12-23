-- End-to-end company for the layout checks. Synthetic data only. Run as
-- postgres by tests/e2e/layout.spec.ts after e2e-l-dono signed in once (that
-- creates the account through the e-mail code).
--
--   Restaurante T (e2e00000-...-0007): owner e2e-l-dono, 16 items (more than
--   one screen), two of them with something missing, and one archived. Two are
--   made in the house: a sauce with its yield in pots and an ingredient with a
--   loss nobody knows, and portions cut from a piece. One
--   supplier with three products, one of them by weight with no weight, and
--   another one archived. One invoice for checking, with a price in doubt,
--   freight and something that is not an item, and one cancelled. One closed
--   count, with the lettuce in it.
--
-- Running it twice changes nothing.
do $$
declare
  company uuid := 'e2e00000-0000-0000-0000-000000000007';
  dono uuid;
begin
  select id into dono from auth.users where email = 'e2e-l-dono@restaurante-x.test';
  if dono is null then
    raise exception 'Sign in once as e2e-l-dono@restaurante-x.test before this fixture.';
  end if;

  insert into public.companies (id, name) values (company, 'Restaurante T')
  on conflict (id) do nothing;
  insert into public.memberships (company_id, user_id, role)
  values (company, dono, 'owner')
  on conflict (company_id, user_id) do nothing;

  insert into public.items (
    id, company_id, name, kind, item_group, base_unit, unit_size_status,
    loss_percent, loss_status, archived_at
  )
  values
    ('e2e00000-0000-4000-8000-000000000701', company,
     'Ovo', 'purchased', 'food', 'un', 'missing', 0, 'informed', null),
    ('e2e00000-0000-4000-8000-000000000702', company,
     'Pão de hambúrguer com gergelim', 'purchased', 'food', 'un', 'missing', null, 'missing', null),
    ('e2e00000-0000-4000-8000-000000000703', company,
     'Alface', 'purchased', 'food', 'g', null, null, 'missing', null),
    ('e2e00000-0000-4000-8000-000000000704', company,
     'Açúcar mascavo', 'purchased', 'food', 'g', null, 0, 'informed', now())
  on conflict (id) do nothing;

  insert into public.items (company_id, name, kind, item_group, base_unit, loss_percent, loss_status)
  select company, 'Tempero ' || n, 'purchased', 'food', 'g', 0, 'informed'
  from generate_series(1, 11) as n
  where not exists (
    select 1 from public.items i
    where i.company_id = company and i.name = 'Tempero ' || n
  );

  insert into public.item_packages (
    id, company_id, item_id, name, quantity, quantity_status, of_package_id
  )
  values
    ('e2e00000-0000-4000-8000-000000000712', company,
     'e2e00000-0000-4000-8000-000000000701', 'Bandeja', 30, 'real', null),
    ('e2e00000-0000-4000-8000-000000000711', company,
     'e2e00000-0000-4000-8000-000000000701', 'Caixa', 12, 'real',
     'e2e00000-0000-4000-8000-000000000712')
  on conflict (id) do nothing;

  insert into public.items (id, company_id, name, kind, item_group, base_unit, unit_size_status, loss_percent, loss_status)
  values
    ('e2e00000-0000-4000-8000-000000000705', company,
     'Molho especial da casa', 'prepared', 'food', 'g', null, 0, 'informed'),
    ('e2e00000-0000-4000-8000-000000000706', company,
     'Porção', 'prepared', 'food', 'un', 'missing', 0, 'informed')
  on conflict (id) do nothing;
  insert into public.item_packages (id, company_id, item_id, name, quantity, quantity_status)
  values
    ('e2e00000-0000-4000-8000-000000000713', company,
     'e2e00000-0000-4000-8000-000000000705', 'Pote', 4000, 'real'),
    ('e2e00000-0000-4000-8000-000000000714', company,
     'e2e00000-0000-4000-8000-000000000705', 'Balde de tampa azul', 9000, 'real')
  on conflict (id) do nothing;
  insert into public.recipes (id, company_id, item_id, yield_quantity, yield_status, yield_package_id, base_unit)
  values
    ('e2e00000-0000-4000-8000-000000000761', company,
     'e2e00000-0000-4000-8000-000000000705', 2, 'informed', 'e2e00000-0000-4000-8000-000000000713', 'g'),
    ('e2e00000-0000-4000-8000-000000000762', company,
     'e2e00000-0000-4000-8000-000000000706', 32, 'informed', null, 'un')
  on conflict (id) do nothing;
  insert into public.recipe_lines (company_id, recipe_id, item_id, base_unit, position, quantity, quantity_status, before_cleaning, is_piece)
  select company, recipe_id, item_id, 'g', position, 5000, 'informed', is_piece, is_piece
  from (
    select 'e2e00000-0000-4000-8000-000000000761'::uuid, 'e2e00000-0000-4000-8000-000000000703'::uuid, 1, false
    union all
    select 'e2e00000-0000-4000-8000-000000000762', i.id, 1, true
    from public.items i where i.company_id = company and i.name = 'Tempero 1'
  ) as line (recipe_id, item_id, position, is_piece)
  on conflict on constraint recipe_lines_item_key do nothing;

  insert into public.suppliers (id, company_id, name, archived_at)
  values
    ('e2e00000-0000-4000-8000-000000000721', company,
     'Distribuidora de Alimentos Exemplo', null),
    ('e2e00000-0000-4000-8000-000000000722', company, 'Feira Exemplo', now())
  on conflict (id) do nothing;

  insert into public.supplier_items (
    id, company_id, supplier_id, item_id, package_id, loose_unit, invoice_name
  )
  values
    ('e2e00000-0000-4000-8000-000000000731', company,
     'e2e00000-0000-4000-8000-000000000721', 'e2e00000-0000-4000-8000-000000000701',
     'e2e00000-0000-4000-8000-000000000711', null, 'OVO BCO GRANDE CX 12X30 UN'),
    ('e2e00000-0000-4000-8000-000000000732', company,
     'e2e00000-0000-4000-8000-000000000721', 'e2e00000-0000-4000-8000-000000000702',
     null, 'g', null),
    ('e2e00000-0000-4000-8000-000000000733', company,
     'e2e00000-0000-4000-8000-000000000721', 'e2e00000-0000-4000-8000-000000000704',
     null, 'g', null)
  on conflict (id) do nothing;

  insert into public.purchases (
    id, company_id, supplier_id, invoice_date, number, total, freight, state, cancelled_at
  )
  values
    ('e2e00000-0000-4000-8000-000000000741', company,
     'e2e00000-0000-4000-8000-000000000721', '2026-12-15', '123456789', 9999999.99, 20, 'to_check', null),
    ('e2e00000-0000-4000-8000-000000000742', company,
     'e2e00000-0000-4000-8000-000000000721', '2026-12-14', null, 288, 0, 'to_check', now())
  on conflict (id) do nothing;

  insert into public.purchase_lines (
    id, company_id, purchase_id, supplier_id, position, supplier_item_id,
    description, quantity, value, in_doubt
  )
  values
    ('e2e00000-0000-4000-8000-000000000751', company,
     'e2e00000-0000-4000-8000-000000000741', 'e2e00000-0000-4000-8000-000000000721', 1,
     'e2e00000-0000-4000-8000-000000000731', null, 2, 576, true),
    ('e2e00000-0000-4000-8000-000000000752', company,
     'e2e00000-0000-4000-8000-000000000741', 'e2e00000-0000-4000-8000-000000000721', 2,
     'e2e00000-0000-4000-8000-000000000732', null, 1500, 45, false),
    ('e2e00000-0000-4000-8000-000000000753', company,
     'e2e00000-0000-4000-8000-000000000741', 'e2e00000-0000-4000-8000-000000000721', 3,
     null, 'Produto de limpeza e descartáveis para a cozinha', null, 54, false)
  on conflict (id) do nothing;

  -- A closed count takes no new line, so all of it goes in only once.
  if not exists (
    select 1 from public.stock_counts
    where id = 'e2e00000-0000-4000-8000-000000000771'
  ) then
    insert into public.stock_counts (id, company_id, count_date)
    values ('e2e00000-0000-4000-8000-000000000771', company, '2026-12-14');
    insert into public.stock_count_lines (id, company_id, count_id, item_id)
    values ('e2e00000-0000-4000-8000-000000000772', company,
      'e2e00000-0000-4000-8000-000000000771', 'e2e00000-0000-4000-8000-000000000703');
    insert into public.stock_count_amounts (company_id, line_id, item_id, quantity)
    values (company, 'e2e00000-0000-4000-8000-000000000772',
      'e2e00000-0000-4000-8000-000000000703', 500);
    update public.stock_counts set finished_at = now()
    where id = 'e2e00000-0000-4000-8000-000000000771';
  end if;
end;
$$;
