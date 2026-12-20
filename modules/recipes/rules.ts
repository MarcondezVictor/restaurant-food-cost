// From a stored recipe to what the cost rules need. Pure: only relative
// imports, so `node --test` loads it. The costs themselves are calculated in
// modules/items/rules.ts. Worked examples: docs/unit-cases.md, section 9.
import { multiplyAmounts, packageSize } from "../items/rules.ts";
import type { Amount, Input, ItemPackage, Recipe } from "../items/types.ts";
import type { StoredRecipe } from "./types.ts";

const ONE: Input = { value: 1, status: "real" };

// What comes out, in base units of the preparation. "120 conchas" follows the
// size of the ladle of today (ADR 0012, rule 3): a ladle nobody weighed leaves
// no yield, and correcting it corrects the recipe. `packages` are all the ones
// of the preparation, archived ones included.
export function yieldInBase(
  recipe: Pick<StoredRecipe, "yield" | "yieldPackageId">,
  packages: readonly ItemPackage[],
): Amount {
  return multiplyAmounts(
    recipe.yield,
    recipe.yieldPackageId === null
      ? ONE
      : packageSize(recipe.yieldPackageId, packages),
  );
}

export function toRecipe(
  recipe: Pick<StoredRecipe, "yield" | "yieldPackageId" | "lines">,
  packages: readonly ItemPackage[],
): Recipe {
  return {
    yield: yieldInBase(recipe, packages),
    lines: recipe.lines.map(({ itemId, quantity, beforeCleaning }) => ({
      itemId,
      quantity,
      beforeCleaning,
    })),
  };
}
