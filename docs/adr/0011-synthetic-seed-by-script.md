# 0011. Synthetic seed built by a script, not by `db reset`

Date: 2026-12-06 · Status: accepted

## Context

The demo and every local setup need Restaurante X with two accounts that can sign in (ADR 0004: synthetic data only). Supabase's built-in seed runs SQL during `db reset`, but an account made by inserting into `auth.users` with SQL is fragile: it depends on internal columns of Supabase Auth that change between versions. The seed must also be safe to run again at any time without touching E2E or pgTAP data.

## Decision

`npm run seed` (`supabase/seed/run.ts`) builds the demo in three steps:

1. Checks the target (`supabase/seed/guard.ts`, unit tested): `npx supabase status` answers, the API is on `127.0.0.1` or `localhost`, and this project's database container is running.
2. Creates or finds the two accounts (`demo-dono@` and `demo-admin@restaurante-x.test`) through the Auth Admin API, with the secret key read from `supabase status` at run time, kept in memory and never printed.
3. Runs `supabase/seed/restaurante-x.sql` as `postgres` in the database container (`docker exec … psql`): the company, the two memberships, and the reset of anything else in the demo company.

`[db.seed] enabled = false` in `supabase/config.toml`, so `db reset` never seeds. Seed rows use their own prefixes (`demo-` e-mails, `de300000-` ids). Numbers, when they come with E1, are drawn from `supabase/seed/generate.ts`: a deterministic generator, so every run writes the same values.

## Consequences

- Accounts are made the way Supabase supports, so a CLI upgrade does not break sign-in for the demo.
- The seed is idempotent: a second run prints `nothing changed`, and CI checks it after the E2E.
- It needs Docker and the local stack running; it cannot run against a remote project, by design. The demo (#23) and production (#9) will need their own way to load data.
- Each stage adds its synthetic rows to the same script, with invented, round ranges.
