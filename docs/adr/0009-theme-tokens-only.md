# 0009. Theme tokens only, checked in CI

Date: 2026-11-28 · Status: accepted

## Context

Every screen must be readable on a cheap phone in a dark kitchen: dark theme by default, text at least 16 px, anything you tap at least 44 px (AGENTS.md section 9). Tailwind ships hundreds of colors and sizes. With all of them available, each screen picks a slightly different gray, and contrast is never checked.

## Decision

The design system has a closed set of tokens, and nothing else can be used:

- `app/globals.css` (`@theme`) turns off Tailwind's default colors, type sizes and radii (`--color-*: initial` and so on) and defines the only ones that exist: 11 colors, 5 type sizes in `rem`, 3 radii, and two named spaces (`tap`, 44 px; `gutter`, 16 px).
- `components/ui/tokens.ts` mirrors the colors for code that cannot read CSS. A unit test keeps the two equal and checks contrast on the backgrounds each color is used on: 4.5:1 for text, 3:1 for outlines of anything you tap (`tests/design-tokens.test.mjs`).
- `npm run check:colors` (`scripts/check-colors.mjs`, part of `npm run verify`) fails on any hex or color function outside those two files.
- Screens are built from the primitives in `components/ui/`. The `/dev/ui` gallery shows each one in every state; it is on in development and in the demo build only.
- The accent color is used only for the main button and the current tab.

## Consequences

- A color that is not a token fails the build, so contrast is checked once, in one place.
- Type sizes in `rem` follow the root font size, so a future "texto grande" setting scales every screen through one value.
- Adding a token means changing `globals.css`, `tokens.ts` and the test together, in a PR to `components/ui/` with its own reason (AGENTS.md section 5).
- There is no light theme. Adding one later means a second set of values for the same tokens, not new class names.
- Update 2026-12-23 (#81): the tokens became the Pumpkin kit, a light theme with 21 colors and 7 type sizes (`docs/design.md`, "Brand"). The primary button is ink; the brand color marks the current tab and the focus, and colors links. The checks above are unchanged. The dark theme comes later as a second set of values for the same names.
