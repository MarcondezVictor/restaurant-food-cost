# 0007. Sign-in by a 6-digit e-mail code

Date: 2026-11-21 · Status: accepted

## Context

The people who will use the app are a restaurant owner and, later, a manager and a chef. They sign in on a cheap phone, often in the kitchen, and forget passwords. A magic link opens in whatever browser the e-mail app picks, which is often not the one where the app is installed, so the session lands in the wrong place. Each person is invited by e-mail, so the e-mail address is already the identity.

## Decision

Sign-in is a 6-digit code sent by e-mail through Supabase Auth, with no password and no link:

- `/entrar` asks for the e-mail and calls `signInWithOtp` with `shouldCreateUser: true`; `/entrar/codigo` asks for the code and calls `verifyOtp` with `type: "email"`.
- `supabase/config.toml`: `otp_length = 6`, `otp_expiry = 600` (10 minutes), anonymous sign-in off. Both e-mail templates Supabase may send (`magic_link` for an existing account, `confirmation` for a new one) show only the code, in Portuguese (`supabase/templates/codigo-de-acesso.html`).
- Anyone can create an account, but an account sees nothing until an invite turns into a membership. `access.accept_invites()` (ADR 0005) does that after the code is checked, and the home tries again if it failed.
- The server reads the user with `getClaims()`, which verifies the JWT, never with `getSession()`. `proxy.ts` only refreshes the session cookies; it decides nothing.
- Locally and in CI, e-mails land in Mailpit; the E2E reads the code from its API (ADR 0010).

## Consequences

- No password to store, reset or leak, and the session opens in the same browser that asked for the code.
- Every sign-in depends on e-mail delivery. Production needs its own SMTP with a domain, SPF and DKIM, because the default Supabase sender only reaches the project team. That is the job of the production issue (#9).
- Auth rate limits apply to codes (`sign_in_sign_ups`, per IP; the number for the local Supabase is in `supabase/config.toml`). A user who asks too often gets a Portuguese message to wait a minute.
- Open sign-up creates empty accounts. They see "Você ainda não tem acesso" and nothing else; RLS keeps them out of every company. Whether production keeps sign-up open is a question for #9.
