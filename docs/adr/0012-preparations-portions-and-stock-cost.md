# 0012. Preparations, portions and stock cost

Date: 2026-12-19 · Status: accepted

## Context

ADR 0002 covers what is bought: base units, nested packages, loss and yield as separate fields. A restaurant also makes things in house (a sauce, a pudding), uses them inside each other, sells them by portion and counts them on the shelf. Checking the model against these cases (#17), before the first item table exists, showed rules that were missing or unclear.

## Decision

This adds to ADR 0002 and replaces nothing in it. Rules 1 to 7, 9 and 10 have worked examples in [`docs/unit-cases.md`](../unit-cases.md).

1. **A preparation is an item.** A recipe line points to any item, bought or prepared. Inner preparations are calculated first, and a cycle of any length is refused.
2. **Yield and loss never overlap.** Yield is what comes out of the pot, so evaporation and trimming while cooking are already in it. The loss of a prepared item is only what is thrown away afterwards. Each input of a recipe says if it was weighed before or after cleaning. Before cleaning, what is thrown away is in the yield, and the loss of that input is left out; after cleaning, its loss counts (R19, #90).
3. **Yield is stored as it was typed, and calculated in the base unit of the preparation when it is read** (changed in R19, #90; it was stored in base units before any recipe existed). "Makes 24 portions" is 24 `un` when the portion is the product. When the product is a weight or a volume, it is portions × portion size, with the weaker status of the two. Correcting the size of the ladle corrects the recipe: a recipe is how it is made now, not something that happened, so rule 7 does not apply to it.
4. **A portion is a package of the item** (ladle, slice, scoop). Package size and weight per unit each have a data status: a size printed on a box is `real`, a ladle nobody weighed is `simulated` or `missing`.
5. **The stock cost of a preparation is its recipe at weighted average cost**, all the way down: a preparation inside another also uses average costs, never the last price. If a yield or a cost is missing, the value is `missing`, never zero.
6. **Stock value ignores the counted item's own loss**, bought or prepared: what is on the shelf has not been thrown away yet. The losses of the inputs of a preparation stay in its cost.
7. **Each purchase or count line stores its quantity in base units, and the status of that quantity, when it is saved.** Correcting a package size changes only the lines saved afterwards. While a count is open, a wrong line is corrected on the line itself; once it is closed, with an adjustment (rule 10).
8. **Preparations come before stock value.** Their tables and cost (R19) are built right before stock value (R24). Dish recipes stay in E3, which is built after E4.
9. **The average cost of a count is what was there plus the purchases since** (added in R24, #93): (quantity of the last closed count × its cost + purchases after it, up to the day) ÷ (that quantity + what was bought). With no count before, every purchase up to the day. It is the only average where opening + purchases − closing gives the same money as the quantity used × the average. Every purchase ever made keeps old prices for ever, and only the purchases of the period forgets what was already on the shelf.
   - **Which cost is used, in this order:** the average; the last known cost, with its own status, when nothing was there and nothing was bought; the price of the first day after the count when it was paid, with a known size and no doubt, as `simulated`; `missing`.
   - **An estimate also when** a purchase is in doubt (it is left out), or when there is more on the shelf than what was there plus what came. This holds in the first count too, where most invoices are missing.
   - **Free goods give no price to what came with no invoice.** When there is more than there could be, and all that is known was free, the average is not used: the last known cost above zero, then the later price, then `missing`. Free goods with nothing over them are still worth R$ 0.00.
   - **A purchase of unknown size** leaves the cost `missing`: it has an answer, so it is asked for and not estimated.
   - **An estimate goes on to the next counts,** while some of that stock may still be there. An older invoice or the missing answer ends it, and corrects every count after it.
10. **A closed count keeps its unit costs, and no number changes by itself** (added in #70). Closing stores the cost, the status and the reason of each item, and the recipe of each preparation. An invoice that arrives later changes nothing: the count says that its costs changed, and a person updates them in one tap, with undo. Each moment is stored next to the one before, never over it.
    - **The next count starts from the stored cost** when it is `real` or `informed`, so the closing value of a period is the opening value of the next one. From an estimate, or with none, it calculates again: an older invoice already counts in the next closing.
    - **The update keeps the recipe of the day it closed,** at the new costs. Today's recipe may be a new one and not a correction, so it is used only when a person says so, one preparation at a time, or when the stored one had an answer missing.
    - **A quantity that changes after closing** (a correction, a late answer, a missing size) stores the cost of that item again: the cost depends on how much there was (rule 9).
    - **A count that a later one started from stays:** it is not cancelled, and it does not change its day.
    - **A quantity is corrected with an adjustment, never over the line** (#70, part B). The adjustment is a new line that points to the one it corrects, with a reason: counted wrong, typed wrong, or another reason in a few words, with no names. A late answer to what was not counted, and a package size of today, write their own reason. The database keeps one chain for each item and place: one first line, and one active line over each line. Food cost, the next count and the value read the end of the chain; the closing value is still the one of the lines it closed with. Only the newest adjustment can be undone, and the amounts of a closed line never change, except a missing package size that is answered later.

Alternatives considered: a separate portions table (one more table and one more list to choose from, for the same data); the last price for preparations in stock (simpler, but values the same milk in two ways in one count); forbidding edits to a package already used (a typing mistake would force a duplicate package); counting preparations with value `missing` until E3 (the food cost of the period would never be `real`).

## Consequences

- The first item tables (R7) need: items bought or prepared, and a status for package size and for weight per unit. Preparation tables are not part of them.
- The cost rules (R8) implement rules 1 to 6 as pure functions, with the cases as unit tests.
- Purchase lines (R13) and count lines (R23) keep the package and the quantity typed, plus the quantity in base units. The stored value is a copy made on purpose: it is computed by the server and never typed.
- A line saved with a package of unknown size has no quantity in base units and is `missing`. How the user completes it is decided with those screens. Decided with R13 (#64): when someone answers the missing size, the purchase lines that were `missing` get their quantity then; no other line changes. The amounts of a stock count (R23, #67) follow the same rule, and a count line keeps one amount for each kind of package on the shelf.
- Rule 7 keeps the quantity of a count line, and rule 10 its cost and the lines it closed with. Recipes do not keep versions: a closed count keeps the one it used.
- A cost stored as `missing` or `simulated` is completed by an invoice entered later in the same way as any other: the count says it, and one tap stores it (rule 10). Otherwise the first count, closed before the next purchase, would be `missing` for good.
- Only the count right before another one is looked at when it says that something changed. Updating one that is further back is seen one count at a time.
- An item has one base unit, with no density: something bought by volume and used by weight is registered in `g`, with its bottle as a package of X g.
- One batch makes one product. Something both bought and made in house is two items.
- A piece that is cut into portions is an item, and the portion is another one. Scraps that are counted, like mince, are a preparation of their own, and their weight comes out of the piece in the recipe of the portion; otherwise the same meat is on the shelf twice. Scraps that are not counted carry no cost.
