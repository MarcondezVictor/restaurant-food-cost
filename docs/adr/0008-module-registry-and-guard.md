# 0008. Module registry and server-side module guard

Date: 2026-12-06 · Status: accepted

## Context

The app grows module by module (invites now; ingredients, invoices and counts later), and each role sees a different set of screens (AGENTS.md section 9: one home per role). Without one place that says which role opens which module, the tab bar, the pages and the server actions would each carry their own copy of the rule, and they would drift apart.

## Decision

One registry and one guard decide who opens what:

- `lib/modules/access.ts` holds `MODULES`: for each module its id, title, path, the roles that may open it (explicit list, no hierarchy) and its tab. Only modules that exist are listed. The file is pure, so `node --test` covers it (`tests/module-access.test.mjs`).
- `decideAccess(role, moduleId)` returns `allow`, `not-member` or `wrong-role`. An unknown module is refused. `modulesFor`, `tabsFor` and `currentTab` build the home and the tab bar from the same registry; a bar with fewer than 2 tabs is not shown.
- `lib/modules/guard.ts` (server only) adds the session and the membership: `requireMember` for the company home, `requireModule` for a module page, `checkModule` for a server action. A non-member and a company that does not exist get the same 404 page; a wrong role gets a page that says who the screen is for. Actions get the same messages in Portuguese.
- RLS stays the final word on every read and write (ADR 0001). The guard decides what a person sees; the database decides what they can touch.

## Consequences

- A new module is one registry entry plus its pages and actions; the tab bar and the refusals follow.
- The role rule is written twice: in the registry for screens, in the RLS policies for data. The E2E replays requests with another user's cookies to prove the server, not the screen, refuses (`tests/e2e/replay.ts`).
- Per-person permissions (#18) will replace the role list in the registry; the guard's interface stays.
- A malformed company id is treated as "not a member", so a typo never reveals whether a company exists.
