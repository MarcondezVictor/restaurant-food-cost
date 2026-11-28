# Seed: Restaurante X (synthetic)

`npm run seed` builds the demo of the fictitious **Restaurante X** on the local Supabase of this project. Everything here is invented (ADR 0004): no name, supplier, price or quantity comes from a real restaurant, and none is "close to" a real one.

## What it builds

| What                            | Value                                                 |
| ------------------------------- | ----------------------------------------------------- |
| Company                         | Restaurante X, `de300000-0000-4000-8000-000000000001` |
| `demo-dono@restaurante-x.test`  | owner                                                 |
| `demo-admin@restaurante-x.test` | admin                                                 |

Suppliers, items, invoices and counts come with E1–E4, each with its stage.

## How it works

- `run.ts` checks the target (`guard.ts`), creates or finds the two accounts through the Auth Admin API, then runs `restaurante-x.sql` as postgres in the database container.
- It refuses to run unless `npx supabase status` answers, the API is on `127.0.0.1` or `localhost`, and the container `supabase_db_<project_id>` is running.
- The secret key comes from `npx supabase status -o env` at run time. It is never written or printed.
- `supabase/config.toml` has `[db.seed] enabled = false`: `npx supabase db reset` does not seed. Run `npm run seed` after it.

## Running it twice

The second run says `nothing changed`. Each run puts the demo company back to this state: it deletes the invites of the demo company and any membership in it other than the two above. It touches only rows of the demo company, never `e2e-` or `pgtap-` data.

## Numbers

`generate.ts` gives deterministic numbers (same seed, same sequence): `between(min, max, decimals)` and `pick(list)`. Ranges are written in the seed code, invented and round. The first ones come with R7.

## Prefixes

`demo-` e-mails and `de300000-` ids belong to the seed; `e2e-`/`e2e00000-` to the E2E (`tests/e2e/README.md`); `pgtap-`/`7e570000-` to pgTAP (`supabase/tests/README.md`).
