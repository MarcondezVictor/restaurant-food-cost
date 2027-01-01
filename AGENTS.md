# AGENTS.md

Rules for every person and every AI agent working in this repository. Read this file, the issue, and the module README before writing anything.

## 1. What this project is

Food cost control for an independent restaurant: purchase invoice → ingredient cost → recipe cost → stock count → actual food cost (CMV) between two counts.

- **Private instance:** used by one real restaurant. Its data never touches this repository.
- **Public repository:** portfolio. The only company here is the fictitious **Restaurante X**, with synthetic data.
- **Not a commercial SaaS.** No billing, marketing, WhatsApp, or usage analytics until a second real user exists.

## 2. Golden rules

1. **No real data in the repository.** Never commit spreadsheets, invoice XML, CSV exports, photos, or `.env` values. Synthetic files live only in `supabase/seed/` and `tests/fixtures/`. CI fails on any data file elsewhere.
2. **Never invent a number.** An unknown price, weight, or yield is stored with status `missing` or `simulated` and shown as such.
3. **Less work than the POS.** Every screen is judged by how many taps and seconds a task takes. If a change makes a task slower, it needs a reason in the PR.

## 3. Language

- Code, database, commits, PRs, issues, and docs: **English**.
- Everything the user sees: **Brazilian Portuguese**, kitchen language (see section 9).

## 4. Stack

- Next.js (App Router), TypeScript `strict`, Tailwind with theme tokens only.
- Supabase: Postgres, Auth, Row Level Security. Local development with the Supabase CLI.
- Unit tests: `node --test` on pure functions. Database tests: pgTAP.
- Node version pinned in `.nvmrc` and `engines`.

## 5. Structure

```
app/                    thin routes: guard + one query + one component
modules/<id>/
  README.md             approved module plan
  types.ts              types and labels
  rules.ts              pure functions, unit tested
  queries.ts            reads (server only)
  actions.ts            server actions (writes)
  components/
lib/                    auth, module guard, supabase clients, shared helpers
components/ui/          design system
supabase/migrations/    never edit a migration that is on main
supabase/tests/         pgTAP: who can and who cannot
supabase/seed/          Restaurante X, synthetic only
tests/                  unit tests and synthetic fixtures
docs/                   product.md, module-plan.md, adr/
```

- A module touches only its own tables. To use another module, call its exported functions.
- Changes to `lib/` or `components/ui/` go in their own PR, with their own reason.
- Imports:
  - Relative imports carry the file extension (`./rules.ts`, `./ui.tsx`).
  - Imports across folders use the `@/` alias, without extension (`@/lib/auth`).
  - Pure files (`rules.ts`, `types.ts`, `lib/modules/access.ts`, `lib/data-status.ts`) import only by relative path, so `node --test` can load them.

## 6. Database and security

- Every business table has `company_id uuid not null` referencing `companies`, and RLS enabled.
- Policies use the helpers in the `access` schema (`access.is_member(company_id)`, `access.has_role(company_id, role)`). No `security definer` outside `access`; each one there needs an ADR.
- A new table ships in **one** migration with grants, RLS, policies, and pgTAP tests for who can **and** who cannot.
- Roles: `owner` and `admin` have screens now. `manager` and `chef` exist in the model and in the policies, with no screens yet.
- Naming: tables in `snake_case` plural (`items`, `item_packages`, `supplier_items`), foreign keys `<singular>_id`, dates `timestamptz`, money and quantities `numeric`.

## 7. Domain rules (from the unit specification)

- Quantities are stored in a base unit: `g`, `ml`, or `un`. Packages nest (box → tray → unit); their size in base units is computed, never typed.
- Prices are **net**: line value minus line discount. Stored with 6 decimals, shown with 2.
- Recipe cost uses the **last purchase** by date. Stock value uses the **weighted average** cost.
- Loss and yield are their own fields, never hidden inside a conversion factor.
- The cost of a purchase includes freight and taxes that are not recoverable, and takes out discounts of the whole invoice, shared among its lines (CPC 16, item 11; #69).
- A closed count keeps the unit cost of each line from the moment it closed. A mistake found later is an adjustment with a reason, never an edit of the closed line (#70).
- Food cost is computed for food, for beverage, and in total (#71). Consumed = opening + purchases − closing; sold = consumed − staff meals − courtesies ± transfers between kitchen and bar (#72).
- Actual against theoretical usage is shown per ingredient, with both sides valued at the weighted average cost of the period (#73, #76).
- Data status: `real`, `informed`, `simulated`, `missing`. The weakest status of any input propagates to the result; with no input, the result is `missing`. Code: [`lib/data-status.ts`](lib/data-status.ts) (`weakestStatus`), the Postgres enum `data_status` ([migration](supabase/migrations/20261129000000_r5_data_status.sql); `max()` is the weakest, aggregates use `coalesce(max(status), 'missing')`), and the badge [`components/ui/StatusBadge.tsx`](components/ui/StatusBadge.tsx) (Real, Informado, Estimado, Falta).
- Service charge is out of scope and never mixed into sales.
- Profit is never computed while a required fixed cost is missing.
- Invoice parsing discards personal data (CPF, names of people, payment and bank data) before anything is stored.

## 8. Server actions, always in this order

1. `"use server"` at the top of the file.
2. Validate input (types, lengths, enum values).
3. Check session and role on the server (`requireUser()`, then the module guard).
4. Write, and confirm the write (`.select("id")` returned a row).
5. Only then `revalidatePath()`.
6. Return a result the UI shows: success, or an error message in Portuguese.

## 9. Usability rules (apply from the first screen)

1. **One home screen per role.** The owner sees only what the owner needs; no generic menus.
2. **Kitchen language.** "Custo da comida", not "CMV", on everyday screens. Every number comes with a sentence that says what it means.
3. **Tap before typing.** Previous values prefilled, + and − for quantities, lists instead of free text.
4. **Nothing gets lost.** No hard deletes, undo on every action, drafts saved automatically.
5. **Errors say what to do**, in Portuguese, pointing to the place: "a soma deu R$ 12 a menos que o total; confira a 3ª linha". Never an error code.
6. **Cheap phone, bad internet.** Every screen opens in up to 2 s on an entry-level Android on 3G. Buttons ≥ 44 px, body text ≥ 16 px (captions and labels 13 to 14 px, never smaller). Light theme for now; the dark theme comes later, for phone and computer.
7. **One task per screen.** No screen asks for two decisions at once.
8. **Less work than the POS** (golden rule 3), measured per task.

## 10. Workflow

One person owns this project. A step stays only if it catches mistakes.

| Kind of change                                                        | Path                                                                                |
| --------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| **Small:** text, small fix, look, configuration                       | PR → CI → owner merges. No issue, plan or review                                    |
| **Normal:** a screen or a feature                                     | Short issue → PR → CI → owner merges                                                |
| **Risky:** table, migration, access policy, role, or cost calculation | Issue → plan as a comment on the issue, owner's ok → PR → one review → owner merges |

- When in doubt, use the riskier path.
- On the risky path, a second review happens only if the first one found a serious error.
- The agent works alone: branch, commits, push, PR and fixes on the same branch. It stops early only if the issue or the plan turns out to be wrong.
- Only the owner merges (squash), never with a red check, `e2e` included.
- The agent asks first, with the exact command, before a force push, reset, rebase, tag, branch deletion, or creating, editing or closing an issue.
- Branch: `<module>/<issue>-<short-slug>` (no number when there is no issue), from an updated `origin/main`.
- Conventional Commits: `feat(<module>): …`, `fix(<module>): …`, `docs(<module>): …`, `chore(<module>): …`.
- PR body: what changed, how to test, and a screenshot if a screen changed. `Closes #N` when there is an issue. No pasted test output: CI shows it.
- An ADR only for a decision that is hard to undo.
- Issues, PRs and their comments are public: golden rule 1 applies to them too. No real data, not even as an example.
- No AI attribution lines in commits or PRs. The README says how AI is used.
- These rules win over any agent skill or plugin (for example superpowers): no extra approval steps, and no merge or worktree on its own.

## 11. Verify

- `npm run verify` = lint + format check + colors + typecheck + unit tests + build. Run it before every push.
- `npx supabase test db` = pgTAP. Run it when the database changes.
- `npm run e2e` = Playwright end-to-end against a production build and the local Supabase (`tests/e2e/README.md`). Run the specs of the screens that changed.
- CI runs everything on a clean machine, the seed included. Do not repeat that by hand.
- Never say something passed without having run it or seen it green in CI.

## 12. Definition of done

- CI is green.
- Every box in the issue's "Done when" is met, with a test for each rule and each permission.
- No real data, keys, or personal data in the diff.

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
