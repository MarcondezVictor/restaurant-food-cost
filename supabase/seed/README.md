# Seed: Restaurante X (synthetic)

`npm run seed` builds the demo of the fictitious **Restaurante X** on the local Supabase of this project. Everything here is invented (ADR 0004): no name, supplier, price or quantity comes from a real restaurant, and none is "close to" a real one.

## What it builds

| What                            | Value                                                 |
| ------------------------------- | ----------------------------------------------------- |
| Company                         | Restaurante X, `de300000-0000-4000-8000-000000000001` |
| `demo-dono@restaurante-x.test`  | owner                                                 |
| `demo-admin@restaurante-x.test` | admin                                                 |

Items (ids `…0101` to `…0109`) and packages (`…0201` to `…0209`). All are food, except where it says so:

| Item                  | Shows                                                                                      |
| --------------------- | ------------------------------------------------------------------------------------------ |
| Ovo                   | Nested packages: 1 caixa = 12 bandejas, 1 bandeja = 30 un. Unit size `simulated`           |
| Leite                 | 1 fardo = 12 caixinhas, 1 caixinha = 1.000 ml                                              |
| Cogumelo              | 10% loss, `informed`, and no package                                                       |
| Molho branco          | Prepared in house: pote of 4.000 g, and a concha of 60 g that nobody weighed (`simulated`) |
| Pão de hambúrguer     | Group, unit size and loss still `missing`, and no supplier                                 |
| Banana                | Used by the unit and bought by the kilo, with the weight of one still `missing`            |
| Refrigerante, Cerveja | Beverages, sold as they arrive: 1 fardo = 12 un, 1 caixa = 24 un. No supplier yet          |
| Guardanapo            | Neither food nor beverage: 1 pacote = 100 un                                               |

Suppliers (`…0301` to `…0303`) and what they sell (`…0401` to `…0407`):

| Supplier           | Sells                                                  |
| ------------------ | ------------------------------------------------------ |
| Atacado Exemplo    | Ovo in caixa, Leite in fardo                           |
| Hortifruti Exemplo | Ovo in bandeja, Cogumelo and Banana loose, by the kilo |
| Laticínios Exemplo | Leite in fardo and in caixinha: one item, two packages |

Invoices (`…0501` to `…0515`) and their lines (from `…0601`), from 2026-11-09 to 2026-12-18, with fixed dates:

| Supplier           | Invoices | Shows                                                                                                                                                                                                                                              |
| ------------------ | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Atacado Exemplo    | 6 and 1  | Weekly, with numbers. Freight, charges, a discount on the whole invoice, a line that is not an item (Detergente), a 20% jump of Ovo that was confirmed, a cancelled copy. The last one has freight, charges and a discount, shared among its lines |
| Hortifruti Exemplo | 5        | No numbers. A free tray. The last one is "para conferir": R$ 4.00 missing, and the price of Banana with no answer                                                                                                                                  |
| Laticínios Exemplo | 3        | Leite in two packages, a discount on a line, and freight on the last one, which gives Leite its last price                                                                                                                                         |

The lines of Banana have no quantity in base units: the weight of one is missing.

Places (`…0701` to `…0703`): Câmara fria, Estoque seco and Bar, with Leite in all three. Counts and their lines (from `…1001`) and amounts (from `…1101`):

| Count   | Day        | Shows                                                                                                                                          |
| ------- | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `…0801` | 2026-11-22 | Complete. Ovo in caixa, bandeja and loose, and Leite in three places                                                                           |
| `…0802` | 2026-12-13 | Partial: Pão de hambúrguer, and Leite in the Bar, were not counted. Cogumelo is "Acabou", and Molho branco has 3 conchas, so it is `simulated` |

## How it works

- `run.ts` checks the target (`guard.ts`), creates or finds the two accounts through the Auth Admin API, then runs `restaurante-x.sql` as postgres in the database container.
- It refuses to run unless `npx supabase status` answers, the API is on `127.0.0.1` or `localhost`, and the container `supabase_db_<project_id>` is running.
- The secret key comes from `npx supabase status -o env` at run time. It is never written or printed.
- `supabase/config.toml` has `[db.seed] enabled = false`: `npx supabase db reset` does not seed. Run `npm run seed` after it.

## Running it twice

The second run says `nothing changed`. Each run puts the demo company back to this state: it deletes the invites of the demo company, any membership in it other than the two above, and any item, package, supplier, product, invoice, place or count other than the ones above. Changed or archived ones go back. It touches only rows of the demo company, never `e2e-` or `pgtap-` data.

## Numbers

`generate.ts` gives deterministic numbers (same seed, same sequence): `between(min, max, decimals)` and `pick(list)`. Ranges are written in the seed code, invented and round. The items and the invoices use fixed values: an invoice has to add up.

## Prefixes

`demo-` e-mails and `de300000-` ids belong to the seed; `e2e-`/`e2e00000-` to the E2E (`tests/e2e/README.md`); `pgtap-`/`7e570000-` to pgTAP (`supabase/tests/README.md`).
