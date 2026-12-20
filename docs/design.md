# Design system and layout plan

Status: plan for right after the MVP gate (milestone "D1 · Design system and brand"). Until then, new screens use the tokens that exist and add no new look. ADR 0009 (theme tokens only) still holds.

## Why the app looks generic today

A model picks the most common choice in its training data: Inter or Roboto, purple gradients, every block in the same card ([Anthropic, Improving frontend design through Skills](https://claude.com/blog/improving-frontend-design-through-skills)). The fix is to decide the identity once, write it as tokens, and have every screen use the tokens.

| Generic sign                         | In this app                                                                                       |
| ------------------------------------ | ------------------------------------------------------------------------------------------------- |
| Inter, Roboto, Space Grotesk         | One display face with character for titles and big numbers, one legible sans with tabular figures |
| Purple gradient, frosted glass, glow | Near-black background, one strong amber accent, color only where it means something               |
| Every block in an identical card     | Lists with dividers for items; a card only for an object (an invoice, a count)                    |
| Emoji as icons, gradient text        | One stroke icon set, always with a label                                                          |
| Animation everywhere                 | Motion only where it tells what changed, where it came from, or what is happening                 |

## Principles

| Rule                                                                                                           | Source                                                                                            |
| -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Targets at least 24 × 24 px; 44 × 44 px for important controls (the app uses 44 px)                            | [WCAG 2.2, 2.5.8 and 2.5.5](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html) |
| Phone: about 225 ms to enter, 195 ms to leave, never over 400 ms. Desktop: 150 to 200 ms                       | [Material Design, duration and easing](https://m1.material.io/motion/duration-easing.html)        |
| Animate only `transform` and `opacity`; anything that changes layout stutters on a cheap phone                 | [web.dev, high-performance animations](https://web.dev/articles/animations-guide)                 |
| Respect `prefers-reduced-motion`: the state changes, the motion does not play                                  | [web.dev, animation and motion](https://web.dev/learn/accessibility/motion)                       |
| Skeletons only for the first load of lists and cards, for a few seconds; a busy action shows progress in place | [IBM Carbon, loading pattern](https://carbondesignsystem.com/patterns/loading-pattern)            |
| A menu grows from the control that opened it                                                                   | [Emil Kowalski, origin-aware animations](https://emilkowal.ski/ui/origin-aware-animations)        |

## Tokens to add

- Motion: `--duration-fast: 150ms`, `--duration-base: 220ms`, `--duration-slow: 300ms`, `--ease-out: cubic-bezier(0.2, 0, 0, 1)`. One `@media (prefers-reduced-motion: reduce)` block sets the durations to 0.
- Type: `--font-display` and `--font-sans`. Every number uses `font-variant-numeric: tabular-nums`, so columns line up and a changing number does not jitter.
- Depth in the dark theme: lighter surfaces sit closer (`bg` → `surface` → `surface-raised`), no shadows.

## Components to add

`Skeleton`, `ProgressButton`, `HoldButton`, `Menu`, `SearchField`, `DataTable` (desktop only), `EmptyState`. Each one goes into `/dev/ui` with its states: normal, loading, error, disabled.

## Micro-interactions

The test: the motion tells the user something. Otherwise it costs battery and time on an entry-level phone and stays out.

| Pattern            | Where                                                                                   | Decision |
| ------------------ | --------------------------------------------------------------------------------------- | -------- |
| Button to progress | Save an invoice, save a count: `idle → saving → saved`, with the label                  | Use      |
| Skeleton handoff   | First load of ingredient, invoice and count lists (`loading.tsx`), cross-fade, no jump  | Use      |
| Tap pill glide     | Tab bar and `Segmented`: one highlight moved with `translateX`                          | Use      |
| Origin-aware menu  | The "…" menu of a row, with Radix's transform-origin variable                           | Use      |
| Toggle squash      | Switches in settings and permissions (#18)                                              | Use      |
| Hold to confirm    | Only where there is no undo: closing a count (#70). Keyboard and screen reader path too | Adapt    |
| Search expand      | Header on the phone. On the count list the search stays open: it is the main task there | Adapt    |
| Liquid heart       | No "like" in the app. At most one quiet success moment: count finished                  | Adapt    |
| Magnetic button    | Needs a mouse hover; does nothing on touch                                              | Skip     |
| Velocity tilt      | Decoration; large motion bothers people sensitive to motion                             | Skip     |

Start with CSS transitions on the tokens. Motion (formerly Framer Motion) only for a component that needs spring physics. List → detail uses the View Transitions API.

## Layout

The same tabs (five at most, `tabsFor`) in two frames, so no screen is built twice:

- **Phone (default):** company header, one column, tab bar at the bottom. Home starts with the week's number and its status badge, then "Fazer agora".
- **Desktop (`lg:`, 1024 px and up):** the tabs become a sidebar, search moves to the top, and list screens become list + detail side by side. Tables only here; on the phone the same data is a list with the number on the right.

## Order

1. Motion tokens, reduced motion, tabular numbers.
2. Brand: try two or three type pairs on a real phone, pick one, replace Inter, settle the accent and surfaces.
3. `Skeleton`, `ProgressButton`, sliding pill, switch.
4. `Menu`; `HoldButton` with #70.
5. Desktop frame, before the pilot (with the PWA).
