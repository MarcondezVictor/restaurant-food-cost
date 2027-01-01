# Items: ingredients and packages

Owner: repository owner. Routes: `/empresa/[companyId]/insumos` (list), `…/insumos/novo` (setup wizard), `…/insumos/[itemId]` (one item) and `…/insumos/arquivados`. Registry id: `items.list`.

## 0. Today

Two tables with their rules in the database (R7), the conversion and cost rules as pure functions (R8), the list and the setup wizard (R9), and the screen of one item, where each answer is corrected or completed (R10).

## 1. Goal

The owner and the admin register each ingredient once, the way it arrives, is counted and goes into a recipe. Every later number (invoice, recipe, count) uses it.

## 2. Who uses it and what they do

| Role              | Actions                                |
| ----------------- | -------------------------------------- |
| `owner`, `admin`  | Read, create, change, archive, restore |
| `manager`, `chef` | Read, with no screen yet               |
| Anyone outside    | Nothing                                |

## 3. Main path

1. "Ingredients" → "Add ingredient".
2. One question per screen, six steps: name and group (food, beverage or other), recipe unit, how it arrives (package inside package), count unit, loss, check. A tap on an option opens the next question.
3. "Looks right" saves the item and its packages together.

An egg box with two levels takes 13 taps and 3 typed answers from the list; `tests/e2e/items.spec.ts` counts them.

To complete what is missing: tap "Missing" in the list, answer, done. "Missing" opens the first question with no answer; the rest of the row opens the item. One missing number takes 2 taps and 1 typed answer, and a missing group takes 2 taps (`tests/e2e/item-changes.spec.ts`).

### Where things go

- **Tabs** (home, list, team) show the company header and the tab bar. **Inner screens** show the way back at the top left instead. **Questions** also hide the tab bar.
- The main button goes in `BottomBar`, the last thing in `<main>` or in a form that fills it. It stays above the tab bar, the keyboard and the edge of the screen.
- The marks that hide the header and the tab bar are in the page (`data-back`, `data-question`), read by `app/globals.css`, so the first paint is already right.
- `tests/e2e/layout.spec.ts` checks this on a common and on a small phone. A new screen goes in its list.

### The wizard

- `wizard.ts` has the questions, their order, and what each answer changes. The next question is the first one still open, so the order is never stored. The server runs the same functions again on what it receives.
- **The draft lives in the phone** (`draft.ts`), one per person and company, and is erased after saving. From a supplier, the wizard keeps another one, per supplier (`origin` in `ItemWizard.tsx`). The two weights of the loss are kept while typed, and count as an answer only after "Continue". Only saving needs the connection.
- **The draft id becomes the item id.** `create_item` writes everything or nothing, and a second try finds the first one: same answers count as saved, other answers are refused and the stored ones are shown.
- **Status of each number:** typed from the package or the scale, `real`; a typed percentage or "No, all of it is used", `informed`; "It is a guess", `simulated`; "Not sure" and "Yes, but not sure how much", empty and `missing`.
- **The group cannot be guessed:** oil is bought by volume and is food, and what is resold may be a dessert. So it is always asked, once. A draft from before the question goes back to it and keeps the other answers.
- **"I sell it as it arrives"** (soda, beer, water; only for what is bought) is one answer that fills in three: by the unit, nothing thrown away, and the weight of one left unknown, so neither the weight nor the loss is asked. It lives in the draft (`resale`). The item is stored like any other one in `un`, and its screen says "By the unit".
- **A dot is the decimal point, a comma only separates thousands**, in groups of three ("1,500" is 1500, "1.5" and "0.500" are decimals). A comma anywhere else ("1,5", "0,350") is refused with a message, never read as another number. The number understood shows up under the field, in the same format, so it can be typed back as it is shown.

### Changing a saved item

- **One answer, one update.** `changes.ts` says which columns each question fills. The update only finds the row while it still has the values the person saw, so nobody writes over a newer answer. The undo is the same update the other way round, with the same check.
- **Confirming a number keeps its status:** 10% that was weighed stays `real` when someone types 10 again.
- **The recipe unit** changes only while the item never had a package, no supplier ever sold it, and no count or recipe used it.
- **One more package** goes in without its number, which locks the unit in the database; then the unit is read again, and only then the number is written. If it stops halfway, the number is missing, never wrong. It may hold the product or a package the item already has.
- **The same package in another size** ("Box of another size") is named by its quantity: "Box of 20", "Box of 5 kg", "Box of 12 trays". The name is asked only when the quantity is unknown or that name is taken.
- **A name with the quantity in it follows the quantity:** correct "Box of 20" to 24 and it becomes "Box of 24", in the same update and with one undo (`renamedBy`). Any other name stays, and so does this one when the new name is taken; the message says why. A package that holds it keeps its own name ("Case of 2 boxes of 20").
- **Taking a package out** archives it, in one tap with undo. "Removed packages" brings it back later, together with what is inside of it. The one the item is counted in, or that is inside another one, does not go: its screen says where it is used and leads there (`usesOf`). Two people at the same moment may still archive one that the other just started to use; nothing breaks, because an archived package still counts where it is used.
- **Not here:** changing which package is inside which (take it out and register it again), and changing "Bought" to "Made in-house" (archive the item and register it again).

## 4. Data

Why the model is like this: ADR 0002 and ADR 0012. Columns and limits: `supabase/migrations/20261219000000_r7_items.sql`.

- `items`: what is bought or prepared, its group, its base unit, the size of one unit, loss, and the package used for counting.
- `item_packages`: packages of an item, nested. The size in base units is computed (R8), never stored here.

Rules that later code must know:

- **Unknown is empty and `missing`.** "No loss" is 0, not empty. The size of one unit exists only for items in `un`; inserting one needs `unit_size_status` (`missing` when nobody knows).
- **The base unit is locked by the first package**, even an archived one, and by the first supplier that sells the item (R12). Counts and recipes store quantities without a package and have their own lock. Any other table that does it must add one.
- **One active name** per company, and per item for packages, ignoring capital letters and spaces at the ends. Restoring fails while the name is taken.
- **Archived is not broken.** An archived package still counts where it is already used; it is only not offered for new use.

### The group: food, beverage or other

`items.item_group` (#71) is where the ingredient is used the most. What is made in the house has its own group, whatever goes in it. Rules for the food cost (R25) and the closed counts (#70):

- **"Other" is never in the food cost.**
- **An empty group makes three results uncertain: food, beverage and the total.** The ingredient may be "Something else", which is out of the food cost. It may be added up as food, and then the three are estimated. It is never food in silence.
- **The group always comes from the item, as it is today, and is never copied** to a count, an invoice line or a closed cost. Correcting it corrects the past too. A copy would split one ingredient between two groups. Example: a beer registered as food, with R$ 1,000.00 in the opening count, is corrected to beverage; R$ 500.00 more is bought and R$ 600.00 is left:

  |                            | Food     | Beverage                            | Total  |
  | -------------------------- | -------- | ----------------------------------- | ------ |
  | Group copied to the count  | 1,000.00 | 500.00 − 600.00 = −100.00           | 900.00 |
  | Group of today, everywhere | 0.00     | 1,000.00 + 500.00 − 600.00 = 900.00 | 900.00 |

  If a food cost that was already reported must not move, R25 stores the result of the period, not the group of each line.

What is made in the house keeps its own group (#72). Lemons of R$ 100.00 (food) that became juice (beverage), still in stock at the end, show food at 100.00 and beverage at −100.00 until somebody enters the lemons as a transfer to the bar. The total is right, and the app says when a transfer is missing (`modules/cmv/README.md`, section 4).

### Saving at the same time

A new package, a change of what is inside a package, and a change of the base unit all take the same lock per item before they look. If the package is saved first, the change of the base unit is refused. If the base unit changes first, the package is saved under the new unit. `create_item` creates both in one transaction, so it is not exposed to this; `addPackage` checks the unit again after the package is in (see above).

### Cost rules

`rules.ts` holds the calculations and `fraction.ts` the exact arithmetic. Every rule has an example in `docs/unit-cases.md`.

- **Nothing is rounded on the way.** Values are exact fractions; `toDecimal()` rounds to show (2) or to store (6).
- **A result has a value and a status, or no value and `missing`.** Impossible values (loss of 100%, yield of 0) count as unknown.
- **A purchase is its net line total and its quantity in base units**, not a price per package. The purchase lines (R13) should store both.
- **A loop throws `CycleError`** with the ids in it, in recipes and in packages. The database refuses a loop before it is saved, and `modules/recipes/actions.ts` says where it is.
- **Only the last purchase is here.** The weighted average, for what is in the stock, is calculated by the database (`modules/inventory/README.md`, section 5).

## 5. In and out of this stage

In: tables, access, seed, cost rules, list, setup wizard, changing a saved item, archived items.
Out: suppliers (`modules/suppliers`), prices (E2), preparation recipes (`modules/recipes`, shown on top of the ingredient through `ItemScreen`'s `top`).

## 6. Stories

- [x] Task: migration, RLS, seed, pgTAP (R7).
- [x] Task: conversion and cost rules, unit tests (R8).
- [x] Owner and admin register, find, archive and restore an item (R9).
- [x] Owner and admin correct one answer and complete what is missing (R10).
- [x] Owner and admin say if it is food, beverage or neither (#71).
- [x] Owner and admin take a wrong package out of a saved item, and bring it back.
