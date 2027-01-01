# Recipes: what the house makes

Owner: repository owner. Routes: `/empresa/[companyId]/insumos/[itemId]/receita` and `…/receita/insumo-novo`, plus the recipe on top of the screen of the ingredient. They open for who opens the ingredients (`items.list`). Dish recipes are E3.

## 1. Goal

The owner and the admin say once how each preparation is made, and the app knows what it costs. Without it, what is made in the house has no value on the shelf (R24) and the food cost (R25) is never `real`.

## 2. Who uses it and what they do

| Role              | Actions                         |
| ----------------- | ------------------------------- |
| `owner`, `admin`  | Read, create, correct, take out |
| `manager`, `chef` | Read, with no screen yet        |
| Anyone outside    | Nothing                         |

Nobody deletes.

## 3. Data

Columns and limits: `supabase/migrations/20261226000000_r19_recipes.sql`. Why it is like this: ADR 0012.

- `recipes`: one per prepared item, with what comes out of it.
- `recipe_lines`: what goes in, in the base unit of each ingredient. An ingredient may be another preparation.

Rules that later code must know:

- **Half a recipe has no cost.** Without a yield, or with one quantity or price unknown, the cost is `missing`. That is why the screens save each ingredient at once and ask the yield last.
- **The yield is what was typed** ("120 ladles"). `yieldInBase()` calculates its size with the packages of now.
- **`before_cleaning`:** the quantity was weighed with what is thrown away still in it. The yield already shows that loss, so the loss of the ingredient is left out. Without it, the same trimming counts twice (case 9b in `docs/unit-cases.md`).
- **`is_piece`** marks the piece that is cut into portions, at most one per recipe and always weighed before cleaning. Its quantity and the yield come from one weighing, so a screen that corrects one asks for both and saves them together.
- **Mince that is counted is another preparation,** and its weight comes out of the piece (case 9i).
- **Status:** what is typed here is `informed`, a guess is `simulated`, "Not sure" is empty and `missing`. `real` comes with the yield tests (#77).
- **The unit is in the foreign key.** An ingredient in a recipe, also one that was taken out, keeps its base unit, and so does a preparation with a yield. A change is refused with 23503. A preparation with no yield yet can still change its unit.

## 4. Saving

**Write only through `save_recipe`.** It takes the whole recipe and saves all of it or nothing, with the rights of the person (`security invoker`). It answers `created`, `corrected`, `same` or `conflict`.

- **The version** is the one that was on the screen, or null when there was no recipe. If someone else changed or started it first, the answer is `conflict` and nothing is written. After `corrected`, the version is the one that was sent plus 1.
- **Undo** is the recipe from before, saved by the same function with the version of now. It is refused, like any other change, if it would close a loop.
- **`before_cleaning` and `is_piece` go in every save,** for every line: `toRows()` writes both. Left out, `save_recipe` keeps what a line has, but a line that comes back after it was taken out would be a new one, weighed after cleaning: the portion would cost more and the piece would not be a piece.
- **The undo always sends both, as they were,** with the rest of the recipe from before.
- **No quantity is not "Not sure".** `save_recipe` takes a line with no quantity as `missing`. The app does not let one through: `readChange()` refuses a quantity that was not said.
- **Loops** are refused by a trigger (`recipe_lines_no_cycle`), with one lock per company, so two people cannot close one together. The action then looks for the way between the two and says the names.
- **The action changes one answer.** The screen sends the answer and the version it saw; the action puts it in the stored recipe and saves the whole.

## 5. Cost

`toRecipe()` turns a stored recipe into what `modules/items/rules.ts` calculates with. Recipes use the last purchase; the weighted average in the stock is calculated by the database (`modules/inventory/README.md`, section 5).

## 6. Screens

- **On the ingredient:** the cost of one kilo, litre or unit, what it was calculated from, each gap with a link to where it is answered, and what goes in. Something bought or made in the house also shows where it goes ("Goes into").
- **`/receita`:** one question at a time, kept in the address (`?passo=`). "I mix ingredients" goes to the list, how much of each one and the yield. "I cut or portion a piece" goes to the piece and then asks the piece and the portions together.
- **In the list and on the home,** something made in the house with no recipe or no yield is marked "Missing" (`getItemsWithGaps()`), and the mark leads to the answer.
- **Every answer is saved at once,** with an undo. Closed halfway, the recipe is there with no cost.
- **How it was weighed** ("Already clean" or "Before cleaning") is asked only for something bought with a loss, or with a loss nobody knows.
- **A package that changes size** changes a yield that was said in it. The message says from how much to how much.
- **Archived,** an ingredient stays in the recipe with its last price, and is not offered again.

## 7. In and out of this stage

In: tables, access, cost, seed, screens.
Out: dish recipes (E3), costs of a closed count (#70), yield tests (#77), taking ingredients out of the stock when something is made.
