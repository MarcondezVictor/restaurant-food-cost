# Seed: Restaurant X (synthetic)

`npm run seed` builds the demo of the fictitious **Restaurant X** on the local Supabase of this project. Everything here is invented (ADR 0004): no name, supplier, price or quantity comes from a real restaurant, and none is "close to" a real one.

## What it builds

| What                            | Value                                                |
| ------------------------------- | ---------------------------------------------------- |
| Company                         | Restaurant X, `de300000-0000-4000-8000-000000000001` |
| `demo-dono@restaurante-x.test`  | owner                                                |
| `demo-admin@restaurante-x.test` | admin                                                |

Items (ids `…0101` to `…0116`) and packages (`…0201` to `…0210`). All are food, except where it says so:

| Item                      | Shows                                                                                           |
| ------------------------- | ----------------------------------------------------------------------------------------------- |
| Egg                       | Nested packages: 1 box = 12 trays, 1 tray = 30 un. Unit size `simulated`                        |
| Milk                      | 1 case = 12 cartons, 1 carton = 1.000 ml                                                        |
| Mushroom                  | 10% loss, `informed`, and no package                                                            |
| White sauce               | Prepared in house: pote of 4.000 g, and a concha of 60 g that nobody weighed (`simulated`)      |
| Burger bun                | Group, unit size and loss still `missing`, and no supplier                                      |
| Banana                    | Used by the unit and bought by the kilo, with the weight of one still `missing`                 |
| Soda, Beer                | Beverages, sold as they arrive: 1 case = 12 un, 1 box = 24 un. No supplier yet                  |
| Napkin                    | Neither food nor beverage: 1 pacote = 100 un                                                    |
| Butter, Flour             | Butter by the kilo, Flour in a bag of 5.000 g. They go in White sauce                           |
| Whole beef cut            | Bought by the kilo, with a weight that varies, and 20% of loss when it goes clean into a recipe |
| Beef portion, Ground beef | Prepared: cut from the same piece                                                               |
| Mushroom sauce            | Prepared, with White sauce inside                                                               |
| Cooked rice               | Prepared, and nobody said how it is made yet                                                    |

Suppliers (`…0301` to `…0304`) and what they sell (`…0401` to `…0410`):

| Supplier           | Sells                                                                  |
| ------------------ | ---------------------------------------------------------------------- |
| Sample Wholesale   | Egg in box, Milk in case, Flour in bag                                 |
| Sample Greengrocer | Egg in tray, Mushroom and Banana loose, by the kilo                    |
| Sample Dairy       | Milk in case and in carton: one item, two packages. Butter by the kilo |
| Sample Butcher     | Whole beef cut, by the kilo                                            |

Invoices (`…0501` to `…0520`) and their lines (from `…0601`), from 2026-11-09 to 2026-12-19, with fixed dates:

| Supplier           | Invoices | Shows                                                                                                                                                                                                                                                                             |
| ------------------ | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sample Wholesale   | 7 and 1  | Weekly, with numbers. Freight, charges, a discount on the whole invoice, a line that is not an item (Dish soap), a 20% jump of Egg that was confirmed, a cancelled copy. The one of 2026-12-14 has freight, charges and a discount, shared among its lines. Flour on the last one |
| Sample Greengrocer | 5        | No numbers. A free tray. The last one is still to check: R$ 4.00 missing, and the price of Banana with no answer                                                                                                                                                                  |
| Sample Dairy       | 4        | Milk in two packages, a discount on a line, and freight on the last one, which gives Milk its last price. Butter on its own                                                                                                                                                       |
| Sample Butcher     | 3        | No numbers. Whole beef cut at R$ 38.00 and then R$ 40.00 a kilo. The last one is dated 2026-12-19 and arrived on 2026-12-21, after the last count: it is in no period yet (#113)                                                                                                  |

The lines of Banana have no quantity in base units: the weight of one is missing.

Places (`…0701` to `…0703`): Walk-in, Dry store and Bar, with Milk in all three. Counts and their lines (from `…1001`) and amounts (from `…1101`):

| Count   | Day        | Shows                                                                                                                            |
| ------- | ---------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `…0801` | 2026-11-22 | Complete. Egg in box, tray and loose, and Milk in three places                                                                   |
| `…0802` | 2026-12-13 | Partial: Burger bun, and Milk in the Bar, were not counted. Mushroom ran out, and White sauce has 3 ladles, so it is `simulated` |
| `…0803` | 2026-12-20 | Complete, a week after a period of three, so what left the stock is compared per day                                             |

All are closed, with the unit costs they stored then: the seed calculates them last, from the oldest count to the newest one.

Between the last two (#73): Egg adds up, Mushroom has 500 g more than came in, White sauce is made in the house, and Milk, Burger bun and Banana have no number (not counted before, and the weight of one).

Between the same two (#72, ids from `…1201`): a staff meal of R$ 180.00, 12 eggs that the staff ate, and 2 L of Milk that went to the bar. Nobody said yet that this is everything.

The sales of the same period (#113): R$ 3,200.00, of which R$ 2,400.00 food and R$ 800.00 beverage. There is no percentage yet: Milk, Burger bun and Banana still have no number, so the sold has no value.

Recipes (`…0901` to `…0904`) and their lines (from `…0951`):

| Recipe         | Shows                                                                        |
| -------------- | ---------------------------------------------------------------------------- |
| White sauce    | Yields 120 ladles, and nobody weighed the concha, so its cost is `simulated` |
| Mushroom sauce | A preparation inside another, and an ingredient with a loss                  |
| Beef portion   | 8.5 kg of the piece, weighed before cleaning, yield 32 portions              |
| Ground beef    | The other 1.5 kg of the same 10 kg, because mince is counted                 |

## How it works

- `run.ts` checks the target (`guard.ts`), creates or finds the two accounts through the Auth Admin API, then runs `restaurante-x.sql` as postgres in the database container.
- It refuses to run unless `npx supabase status` answers, the API is on `127.0.0.1` or `localhost`, and the container `supabase_db_<project_id>` is running.
- The secret key comes from `npx supabase status -o env` at run time. It is never written or printed.
- `supabase/config.toml` has `[db.seed] enabled = false`: `npx supabase db reset` does not seed. Run `npm run seed` after it.

## Running it twice

The second run says `nothing changed`. Each run puts the demo company back to this state: it deletes the invites of the demo company, any membership in it other than the two above, and any item, package, supplier, product, invoice, place, count, recipe or outflow other than the ones above. Changed or archived ones go back. It touches only rows of the demo company, never `e2e-` or `pgtap-` data.

## Numbers

`generate.ts` gives deterministic numbers (same seed, same sequence): `between(min, max, decimals)` and `pick(list)`. Ranges are written in the seed code, invented and round. The items and the invoices use fixed values: an invoice has to add up.

## Prefixes

`demo-` e-mails and `de300000-` ids belong to the seed; `e2e-`/`e2e00000-` to the E2E (`tests/e2e/README.md`); `pgtap-`/`7e570000-` to pgTAP (`supabase/tests/README.md`).
