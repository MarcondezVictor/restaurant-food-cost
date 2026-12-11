# 0010. End-to-end tests on a production build and the local Supabase

Date: 2026-11-28 · Status: accepted

## Context

Unit tests cover pure functions and pgTAP covers who can read and write each table. Neither proves that a person can sign in with a code, invite someone, be refused a screen, and undo an action on a 390 px phone. Those flows cross the browser, Next.js server actions, Supabase Auth and RLS.

## Decision

Playwright runs the real flows (`tests/e2e/`, `npm run e2e`):

- Against a production build (`npm run build && next start`, port 3100) and the local Supabase, in Chromium emulating an entry-level phone (390 × 844, touch, `pt-BR`).
- Sign-in codes are read from the local Mailpit API (`tests/e2e/mailpit.ts`); no real e-mail is sent.
- Selectors by role, label and visible text. No retries, no fixed waits, no `force`, `skip` or `only`. Time is controlled with `page.route` or `page.clock`.
- To prove the server decides who may write, a request is recorded and sent again with another user's cookies (`tests/e2e/replay.ts`).
- The run deletes only its own data (`e2e-` e-mails, `e2e00000-` company ids) and refuses to run unless the target is this project's local Supabase: local URLs, this project's database container running, and the ports published by this project's containers (`tests/e2e/target.ts`, unit tested).
- CI runs it in its own `e2e` job, in parallel with `verify` and `db-tests`. A failed run uploads the report and traces as an artifact for 7 days.

## Consequences

- A PR that changes a screen runs the E2E (AGENTS.md section 11), so the sign-in, the guard and the undo stay proven end to end.
- The job takes about 2.5 minutes in CI and needs Docker locally; it is not part of `npm run verify`.
- The full run signs in 17 times and local Auth allows 30 per 5 minutes per IP, so two full runs in a row may hit the limit; running one spec avoids it.
- Seed, E2E and pgTAP use separate prefixes (`demo-`, `e2e-`, `pgtap-`), so they share one local database and never delete each other's data.
