# End-to-end tests (Playwright)

The full flow in a real browser: sign-in by e-mail code, invites, roles, the screens at 390 px, and the `/dev/ui` gallery. Chromium only, emulating an entry-level phone (390 × 844, touch).

## Run

```
npx supabase start
npx playwright install chromium   # once per Playwright version
npm run e2e
```

`npm run e2e` builds the app for production (with `NEXT_PUBLIC_SHOW_DEV_UI=1`, like the demo), starts it on port 3100 and runs the flow. It takes a few minutes, so it is not part of `npm run verify`. A PR that changes a screen runs it (AGENTS.md section 11).

It reads `NEXT_PUBLIC_SUPABASE_URL` and the publishable key from `.env.local`, like the app. The build writes `.next/`, so stop `npm run dev` first.

## What it touches

Before the run, `tests/e2e/global-setup.ts` deletes what earlier runs left and prints one line, for example:

```
e2e cleanup deleted: 2 companies, 1 invites, 3 items, 2 memberships, 1 suppliers, 2 users
```

It only deletes:

- accounts whose e-mail starts with `e2e-`;
- the E2E companies, whose ids start with `e2e00000-`;
- invites and memberships pointing to them, and the suppliers and items of those companies.

It refuses to run, and deletes nothing, unless the target is this project's local Supabase: `NEXT_PUBLIC_SUPABASE_URL` and Mailpit on `127.0.0.1` or `localhost`, the container `supabase_db_<project_id>` running, and the ports published by this project's containers (another local Supabase project may be running too). The check is `tests/e2e/target.ts`, unit tested in `tests/e2e-target.test.mjs`.

To start from an empty database instead, `npx supabase db reset` (it also wipes your local development data).

## Reserved e-mails and ids

- The E2E uses only `e2e-...@restaurante-x.test` e-mails and `e2e00000-` company ids. `tests/e2e/mailpit.ts` refuses any other address.
- pgTAP uses `pgtap-` e-mails and `7e570000-` ids (`supabase/tests/README.md`).
- The seed (`npm run seed`, `supabase/seed/`) uses `demo-...@restaurante-x.test` e-mails and `de300000-` ids, and resets only its own company.
- No group uses another's prefix, so all three live in the same local database, and the E2E cleanup never touches the demo.

## Sign-in codes

No real e-mail is sent. Supabase Auth delivers to the local Mailpit (`http://127.0.0.1:54324`), and `tests/e2e/mailpit.ts` reads the 6-digit code through the Mailpit API. Before each code request it clears that address's inbox, so it never reads an old code.

## Writing steps

- Selectors by role, label and visible text (`getByRole`, `getByLabel`, `getByText`), never by CSS class.
- No retries and no longer waits to hide a flaky step: fix it or remove it and say why in the PR.
- To control time, hold or abort the request (`page.route`) or move the page clock (`page.clock`), never a fixed wait.
- To prove the server decides who may write, record the request a screen sends and send it again with other cookies: `tests/e2e/replay.ts` (`capture`, `replay`, `withExtraKeys`).
- `r3-access`, `undo-invite`, `items`, `item-changes`, `layout`, `suppliers`, `purchases`, `counts`, `recipes` and `food-cost` have their own company and accounts (`e2e-z-`, `e2e-w-`, `e2e-i-`, `e2e-j-`, `e2e-l-`, `e2e-f-`, `e2e-n-`, `e2e-c-`, `e2e-r-`, `e2e-k-`), so each runs alone (`npx playwright test undo-invite`; for the food cost, `food-cost.spec`, because the folder of the project has the same name). `r2-flow` uses `e2e-dono@` and friends.

The full run signs in 34 times. The local Auth allows 100 sign-ins per 5 minutes per IP (`sign_in_sign_ups` and `token_verifications` in `supabase/config.toml`), so two full runs in a row still fit. A local Supabase that was started before the limit went up keeps 30 until `npx supabase stop` and `npx supabase start`.

## Output

Reports, traces and failure screenshots go to `playwright-report/` and `test-results/` (git-ignored). In CI they are uploaded as an artifact only when the job fails.
