# Food cost for independent restaurants

Track what every dish really costs, from the purchase invoice to the actual food cost between two stock counts, with less work than the POS.

> Status: **E0 base done.** Sign-in by e-mail code, companies, roles, invites, the dark design system, data status and the synthetic seed work end to end. Ingredients are registered one question at a time (E1), and each supplier has the list of what it sells and gets its invoices typed in (E2, in progress). The stock is counted on the phone, place by place (E4, in progress). Roadmap below.

## The problem

Restaurant POS systems already offer stock and food cost, but nobody feeds them: registering ingredients and invoices is slow and confusing. This app was built for a real independent restaurant (kept anonymous) with one rule: every task must take fewer taps than in the POS.

## Demo

A public demo comes later. Today it runs locally (below) with **Restaurante X**, a fictitious company with synthetic data.

<img src="docs/img/home.png" alt="Home screen of the owner of Restaurante X on a phone: what to do now, with one invoice to check, a new one to enter and an ingredient to register, and the Início, Compras, Estoque, Insumos and Equipe tabs" width="300">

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

`npm run seed` builds the fictitious **Restaurante X** (synthetic data, `supabase/seed/`). Run it again at any time: it puts the demo company back as it was. Demo logins, local only:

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

| Stage | Delivers                                                                  |
| ----- | ------------------------------------------------------------------------- |
| E0    | Repository, auth, companies, roles, dark design system, synthetic seed    |
| E1    | Ingredients, units, setup wizard                                          |
| E2    | Suppliers, catalog, invoice XML upload, manual entry                      |
| E3    | Dish recipes, sales import, theoretical food cost                         |
| E4    | House preparations, stock counts on the phone, actual food cost (**MVP**) |

Build order: E0, E1, E2, E4, E3. Actual food cost (E4) needs counts and house preparations, not dish recipes, so it comes before E3.

## License

All rights reserved. The code is public for portfolio purposes.
