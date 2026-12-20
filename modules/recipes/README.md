# Recipes: what the house makes

Owner: repository owner. No route yet: the screens come in the next PR of #90, inside the ingredient. Dish recipes are E3.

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
- **The yield is what was typed** ("120 conchas"). `yieldInBase()` calculates its size with the packages of now.
- **`before_cleaning`:** the quantity was weighed with what is thrown away still in it. The yield already shows that loss, so the loss of the ingredient is left out. Without it, the same trimming counts twice (case 9b in `docs/unit-cases.md`).
- **`is_piece`** marks the piece that is cut into portions, at most one per recipe and always weighed before cleaning. Its quantity and the yield come from one weighing, so a screen that corrects one asks for both and saves them together.
- **Mince that is counted is another preparation,** and its weight comes out of the piece (case 9i).
- **Status:** what is typed here is `informed`, a guess is `simulated`, "Não sei" is empty and `missing`. `real` comes with the yield tests (#77).
- **The unit is in the foreign key.** An ingredient in a recipe, also one that was taken out, keeps its base unit, and so does a preparation with a yield. A change is refused with 23503. A preparation with no yield yet can still change its unit.

## 4. Saving

**Write only through `save_recipe`.** It takes the whole recipe and saves all of it or nothing, with the rights of the person (`security invoker`). It answers `created`, `corrected`, `same` or `conflict`.

- **The version** is the one that was on the screen, or null when there was no recipe. If someone else changed or started it first, the answer is `conflict` and nothing is written. After `corrected`, the version is the one that was sent plus 1.
- **Undo** is the recipe from before, saved by the same function with the version of now. It is refused, like any other change, if it would close a loop.
- **`before_cleaning` and `is_piece` left out** keep what the line has. A screen sends them only when it asked the person.
- **Loops** are refused by a trigger (`recipe_lines_no_cycle`), with one lock per company, so two people cannot close one together.

## 5. Cost

`toRecipe()` turns a stored recipe into what `modules/items/rules.ts` calculates with. Recipes use the last purchase; the weighted average in the stock is R24.

## 6. In and out of this stage

In: tables, access, cost, seed. Next: the screens (#90).
Out: dish recipes (E3), stock value (R24), costs of a closed count (#70), yield tests (#77), taking ingredients out of the stock when something is made.
