# Design system and layout plan

Status: the brand is in (#81, milestone "D1 · Design system and brand"), and the desktop frame (#85): the side menu, and list + detail in Notas and Contagens. The desktop page, with cards and a table (#105), is in `components/ui`. The motion work comes next, in the order at the end. ADR 0009 (theme tokens only) still holds.

## Why the app looks generic today

A model picks the most common choice in its training data: Inter or Roboto, purple gradients, every block in the same card ([Anthropic, Improving frontend design through Skills](https://claude.com/blog/improving-frontend-design-through-skills)). The fix is to decide the identity once, write it as tokens, and have every screen use the tokens.

| Generic sign                         | In this app                                                                                            |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| Inter, Roboto, Space Grotesk         | A serif with character for page and section titles, one legible sans with tabular figures for the rest |
| Purple gradient, frosted glass, glow | Warm paper, black ink, pumpkin only where it points at something                                       |
| Every block in an identical card     | Lists with dividers for items; a card only for an object (an invoice, a count)                         |
| Emoji as icons, gradient text        | One stroke icon set, always with a label                                                               |
| Animation everywhere                 | Motion only where it tells what changed, where it came from, or what is happening                      |

## Brand

Name and logo are placeholders (owner, 2026-12-23): **Pumpkin**, a black pumpkin and the word "pumpkin". The idea is a kitchen recipe card: light paper, black ink, the pumpkin color only where it points at something. The visual reference (kit and screens) is the canvas "Pumpkin: kit de marca e telas".

| Part   | Rule                                                                                                                                                                                                                                                                                                                                            |
| ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Type   | Young Serif 400 only for page titles (`text-page`, 40/48 on the computer; `text-section` on the phone) and section titles (`text-section`, 28/36). Public Sans 400, 600 and 700 for everything else, numbers included, always with `tabular-nums` (set on `<body>`). A date in a title keeps the serif, with its lining figures (`lining-nums`) |
| Sizes  | 56 display (sans 700), 40 page, 28 section, 20 subtitle, 16 body, 14 label, 13 caption. Nothing under 13 px                                                                                                                                                                                                                                     |
| Ink    | `fg` #141414 for text and the primary button; `fg-inverse` on it. `muted` for captions                                                                                                                                                                                                                                                          |
| Paper  | `bg` #F6F4EF page, `surface` #FFFFFF cards and inputs, `hover` row under the mouse, `sidebar` side menu. `border` is decorative only; `control` outlines what you tap                                                                                                                                                                           |
| Brand  | `brand` #D9480F marks where you are (current tab, focus ring), never text and never a number. `brand-text` #A8380A for links. `brand-50` the current menu item, `brand-100` text selection                                                                                                                                                      |
| Status | `real`, `informed`, `simulated`, `missing`, always a dot and a word (`StatusBadge`). Their `-bg` tints carry ink, never their own color (real on `real-bg` is 4.41:1). Errors use `missing`                                                                                                                                                     |
| Logo   | `public/brand/` (ink, and white for the dark theme later). Never stretched, recolored or rotated; clear space of at least the height of the "n". Icons, share image and manifest: `app/` and `public/`                                                                                                                                          |

Contrast is a unit test (`tests/design-tokens.test.mjs`): 4.5:1 for text, 3:1 for outlines and marks.

## Theme

Light, on the computer and on the phone, for now (owner, 2026-12-21). The dark theme comes later for both, as a second set of values for the same token names (ADR 0009), not new class names.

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

- Motion (#80): `--duration-fast: 150ms`, `--duration-base: 220ms`, `--duration-slow: 300ms`, `--ease-out: cubic-bezier(0.2, 0, 0, 1)`. One `@media (prefers-reduced-motion: reduce)` block sets the durations to 0.
- Type and tabular numbers: done with the brand (#81).

## Components to add

`Skeleton`, `ProgressButton`, `HoldButton`, `Menu`, `SearchField`, `EmptyState`. (`DataTable` is in, with the desktop page: see Layout.) Each one goes into `/dev/ui` with its states: normal, loading, error, disabled.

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

- **Phone (default):** company header, one column, tab bar at the bottom. Home starts with the food cost of the last two closed counts and its status badge, then "To do now".
- **Desktop (`lg:`, 1024 px and up), first (#85):** a side menu of 264 px (`sidebar`; collapses to 64 px) with the logo on top and groups that open and close; list screens become a list column of 360 px (`list`) + detail. Content has a 40 px margin (`gutter`) and is at most 1200 px wide (`max-w-content`). Tables only here; on the phone the same data is a list with the number on the right.
  - Side menu (`components/ui/SideMenu.tsx`): the groups come from `menuFor`, built from the same registry as `tabsFor` (`lib/modules/access.ts`); each module says its group and its name there. A screen that only opens from inside another one (the food cost of a count) has no line, as it has no tab. Each group has the icon of its tab and opens and closes with a button (`aria-expanded`); before the page hydrates every group is open. The collapse button is a form, so it works before the page hydrates. Open and collapsed are the same rows, so nothing jumps: the width moves (200 ms), the labels and the logo fade where they are, the icons stay in place, and a group closes by its height. Collapsed, each icon is a link to the first screen of its group, with its name. The width is the one animated layout in the app: the menu exists only on the computer, never on the cheap phone, and with reduced motion it only changes. The choice is a cookie (`menu`) the layout reads, so the first paint has the right width. With a side menu, the company header, the tab bar and the "Sign out" of the home are phone only; a role with no tabs (manager and chef today) keeps the header and the home's "Sign out" on the computer.
  - List + detail (`components/ui/ListDetail.tsx`), in Notas and Contagens: the list is a column of 360 px, with its title and its main action at the top; what is chosen opens beside it, on the same page, and its row is marked as the side menu marks its screen (`brand-50`, a 3 px bar, `aria-current="page"`). The list page and the page of an invoice or a count both draw it from one module component (`Purchases`, `Counts`), so the list is built once; the page of the list keeps going into the address (`?pagina=2`), so the list beside does not jump. With nothing chosen, the room beside the list says what goes there. On the phone they stay two pages, and the main action stays at the bottom. The page always has one `<main>`: the list while nothing is chosen, the detail's own after; the list is then a `<nav>`, shown only on the computer. The page scrolls as one (#105): the list does not scroll on its own, so its title and its main action go up with the page.
  - Desktop page (`components/ui/Page.tsx`, #105), following the computer Home and Stock frames of the canvas: a header with a short tag ("Open · end of 21 Dec"), the title (40 px), one sentence that says what the numbers mean, and the actions at the top right; then cards for the numbers that matter (`PageCards` of `NumberCard`, their numbers at 28 px; two beside a list at 1280 px, three when there is more room) and a table for the lines (`DataTable`). Up to 1200 px. Each card has its status and a sentence; each row of a table has its status; the table has one sentence above it. One markup for both sizes, so nothing is sent twice over 3G: on the phone it is the column, with the way back at the top and the actions at the bottom, and the table is a list with the main number at the right of the name, the status under it, and the other columns as short lines under the name. A row that opens something has its name as a `RowTarget`: the whole row is what you tap, as in a list. A page that is one step of a task (a count, place by place) names the step (`screen`): the page goes back to the top and its title takes the focus, as a question screen does.
  - Until a screen gets its own desktop layout, its one column sits at the left of the content, 40 px from the menu. The invoice of Notas is a desktop page (issue 105): its total, the sum of its lines and the difference as cards, and the lines as a table, with the cost per kg, l or un and the status of each line. The count of Contagens is one too: open, how far it went and, with places, a table of what was counted, with no money (an open count has no value yet); closed, the stock value and a table with one row per item (its places and what was counted under its name, the value with the average cost under it, and the status), where a tap on a row corrects it; cancelled, the same with no value. The screens that ask one thing (how much there is of an item, why it changed) stay a column: a form is as wide as its fields.
- The home is a desktop page too (#107), following the computer Home frame of the canvas: the food cost of the last two closed counts as a card, in money (the percentage comes with the sales, R25), with food, beverage and what has no group as a small table when there is more than one; "To do now" beside it, with the question of the period and a transfer still to enter; and the five ingredients that weighed most as a table, with a link to the ones that have no value, so the biggest one is never hidden. No comparison with the period before: periods of different lengths would read as the cost going up or down. The phone gets the same, in one column, so nothing is fetched to be hidden.
- Below 1024 px the phone layout stays as it is until it gets its own design.

## Order

1. Brand, light theme and tabular numbers (#81).
2. Desktop frame (#85).
3. Motion tokens and reduced motion (#80).
4. `Skeleton`, `ProgressButton` (#82).
5. `Menu` and `HoldButton` (#84), with the first screen that needs a "…" menu.
6. Sliding pill and switch (#83), with the phone layout.
