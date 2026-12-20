"use client";

// The screen of something made in the house. When a package changes and the
// yield was said in it, "Salvo." also says what the recipe makes now.
import { ItemScreen } from "@/modules/items/components/ItemScreen";
import { packageOf, readTarget } from "@/modules/items/changes";
import type { LinkedItem, Undo } from "@/modules/items/types";
import { yieldChanged } from "../text.ts";
import type { RecipeContent } from "../types.ts";

export function PreparedItem({
  recipe,
  packages,
  ...props
}: React.ComponentProps<typeof ItemScreen> & {
  recipe: Pick<RecipeContent, "yield" | "yieldPackageId">;
  // All of them, also the ones taken out.
  packages: LinkedItem["packages"];
}) {
  function noteAfter({ target, seen, back }: Undo): string | null {
    const read = readTarget(target);
    const packageId = read && packageOf(read);
    return packageId
      ? yieldChanged(
          recipe,
          { baseUnit: props.item.baseUnit, packages },
          packageId,
          back.quantity,
          seen.quantity,
        )
      : null;
  }
  return <ItemScreen {...props} noteAfter={noteAfter} />;
}
