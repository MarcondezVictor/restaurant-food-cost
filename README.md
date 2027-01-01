# Food cost for independent restaurants

Track what every dish really costs, from the purchase invoice to the actual food cost between two stock counts, with less work than the POS.

> Status: **paused** since January 2027; the repository stays as a portfolio. What works: sign-in by e-mail code, companies, roles and invites (E0), ingredients registered one question at a time (E1), suppliers and invoices typed in by hand (E2), and stock counts on the phone, the stock value at the weighted average cost and the food cost between two counts, for food, beverage and in total (E4). Not built: invoice XML upload, closing a period, and dish recipes (E3).

## The problem

Restaurant POS systems already offer stock and food cost, but nobody feeds them: registering ingredients and invoices is slow and confusing. This app was built for a real independent restaurant (kept anonymous) with one rule: every task must take fewer taps than in the POS.

## Screens

There is no public demo: it runs locally (below) with **Restaurant X**, a fictitious company with synthetic data. On the computer the sections are in a side menu; on the phone they are the Home, Purchases, Stock, Ingredients and Team tabs.

| Home                                                                                                                                                                                                                             | Food cost                                                                                                                                                                                                              |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| <img src="docs/img/home.png" alt="Home of the owner of Restaurant X on a computer: the food cost between the last two counts, marked Missing because 4 ingredients have no value, and what to do now, with an invoice to check"> | <img src="docs/img/food-cost.png" alt="Food cost from 13 Dec 2026 to 20 Dec 2026: stock at each count, purchases, used, staff meals and comps, with Total, Food and Beverage to choose from">                          |
| **Stock count**                                                                                                                                                                                                                  | **Invoice**                                                                                                                                                                                                            |
| <img src="docs/img/stock-count.png" alt="Stock counts beside the closed count of 20 Dec 2026: its stock value, by group, and a table of what was counted, with the value and status of each ingredient">                         | <img src="docs/img/invoice.png" alt="Invoices beside a checked invoice from Sample Dairy: invoice total, sum of the lines and difference as cards, and the line with its share of the freight and its cost per litre"> |

An unknown value is never made up: it shows as Missing, and so does every result that depends on it.

## Run it locally

Requirements: Node 24 (`.nvmrc`), Docker running. The Supabase CLI comes with `npm ci` and runs through `npx`.

```bash
npm ci
npx supabase start
cp .env.example .env.local   # then paste API_URL and PUBLISHABLE_KEY from `npx supabase status`
npm run seed
npm run dev
```

Sign-in is a 6-digit code sent by e-mail. Locally, e-mails land in Mailpit at http://127.0.0.1:54324.

`npm run seed` builds the fictitious **Restaurant X** (synthetic data, `supabase/seed/`). Run it again at any time: it puts the demo company back as it was. Demo logins, local only:

| E-mail                          | Role  |
| ------------------------------- | ----- |
| `demo-dono@restaurante-x.test`  | owner |
| `demo-admin@restaurante-x.test` | admin |

Open http://localhost:3000, type one of the e-mails, then type the code that arrives in Mailpit.

## Technical decisions

Each one has a short ADR in [`docs/adr/`](docs/adr/).

- [Multi-company from day one, enforced by RLS](docs/adr/0001-multi-company-with-rls.md)
- [Base units and nested packages](docs/adr/0002-base-units-and-nested-packages.md)
- [Invoices by XML upload, no SEFAZ, no third parties](docs/adr/0003-invoices-by-xml-upload-not-sefaz.md)
- [No real data in the public repository](docs/adr/0004-no-real-data-in-the-repository.md)
- [Security definer functions only in the `access` schema](docs/adr/0005-security-definer-functions-in-access.md)
- Multi-company production: ADR 0006, planned with the production setup ([#24](https://github.com/MarcondezVictor/restaurant-food-cost/issues/24))
- [Sign-in by a 6-digit e-mail code](docs/adr/0007-sign-in-by-e-mail-code.md)
- [Module registry and server-side module guard](docs/adr/0008-module-registry-and-guard.md)
- [Theme tokens only, checked in CI](docs/adr/0009-theme-tokens-only.md)
- [End-to-end tests on a production build and the local Supabase](docs/adr/0010-end-to-end-tests-on-local-supabase.md)
- [Synthetic seed built by a script, not by `db reset`](docs/adr/0011-synthetic-seed-by-script.md)
- [Preparations, portions and stock cost](docs/adr/0012-preparations-portions-and-stock-cost.md)

## Tests

Row Level Security is covered by pgTAP tests in [`supabase/tests/`](supabase/tests/): each policy is checked for who can and who cannot read or write, including isolation between companies.

```bash
npm run verify          # lint, types, format, unit tests, build
npx supabase test db    # pgTAP: who can and who cannot
npm run e2e             # Playwright on a phone-sized browser
```

The end-to-end flow (sign-in, invites, roles, undo) runs in a production build against the local Supabase; see [`tests/e2e/README.md`](tests/e2e/README.md).

## How it is built

Built with an AI-assisted workflow: I define the requirements, architecture decisions ([ADRs](docs/adr/)) and acceptance criteria; Claude implements under the rules in [`AGENTS.md`](AGENTS.md). Every change is a pull request that goes through CI (lint, types, unit tests, build, pgTAP, end-to-end tests, and a check that blocks files that may hold real data) and my review before I merge it.

## Roadmap

| Stage | Delivers                                                                  | State                                   |
| ----- | ------------------------------------------------------------------------- | --------------------------------------- |
| E0    | Repository, auth, companies, roles, design system, synthetic seed         | Done                                    |
| E1    | Ingredients, units, setup wizard                                          | Done; import from a list not built      |
| E2    | Suppliers, catalog, invoice XML upload, manual entry                      | Manual entry done; XML upload not built |
| E3    | Dish recipes, sales import, theoretical food cost                         | Not started                             |
| E4    | House preparations, stock counts on the phone, actual food cost (**MVP**) | Done; closing a period not built        |

Build order: E0, E1, E2, E4, E3. Actual food cost (E4) needs counts and house preparations, not dish recipes, so it comes before E3.

## License

All rights reserved. The code is public for portfolio purposes.
