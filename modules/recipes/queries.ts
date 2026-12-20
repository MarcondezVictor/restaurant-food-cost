// Reads for the recipes module. Server only: every query runs with the user's
// session and is filtered again by RLS. Items and prices come from their own
// modules.
//
// The API cuts a list at 1,000 rows without saying so, and a recipe with a
// line cut off would cost less and look complete. So only the recipes that are
// needed are read, a few at a time.
import { createClient } from "@/lib/supabase/server";
import { getItems, getLinkedItems } from "@/modules/items/queries";
import { lastCost } from "@/modules/items/rules";
import type { BaseUnit, LinkedItem, ListedItem } from "@/modules/items/types";
import type { StoredNumber } from "@/modules/items/wizard";
import { getLastPrice, getLastPurchases } from "@/modules/purchases/queries";
import { quantityPhrase, recipeCard, recipeGap } from "./text.ts";
import type { RecipeCard, RecipeUse, StoredRecipe } from "./types.ts";

// The ids go in the address of the request, which has a maximum size.
const IDS_AT_ONCE = 100;
const MAX_ROWS = 1000;

type Status = StoredNumber["status"];
type RecipeRow = {
  item_id: string;
  yield_quantity: number | null;
  yield_status: Status;
  yield_package_id: string | null;
  base_unit: BaseUnit | null;
  version: number;
  lines: {
    item_id: string;
    base_unit: BaseUnit;
    quantity: number | null;
    quantity_status: Status;
    before_cleaning: boolean;
    is_piece: boolean;
  }[];
};

const stored = (value: number | null, status: Status): StoredNumber => ({
  value: value === null ? null : String(value),
  status,
});

async function getRecipes(
  companyId: string,
  itemIds: readonly string[],
): Promise<StoredRecipe[]> {
  if (itemIds.length === 0) return [];
  const supabase = await createClient();
  const parts = Array.from(
    { length: Math.ceil(itemIds.length / IDS_AT_ONCE) },
    (_, at) => itemIds.slice(at * IDS_AT_ONCE, (at + 1) * IDS_AT_ONCE),
  );
  const answers = await Promise.all(
    parts.map((ids) =>
      supabase
        .from("recipes")
        .select(
          `item_id, yield_quantity, yield_status, yield_package_id, base_unit, version,
           lines:recipe_lines!recipe_lines_recipe_fkey(
             item_id, base_unit, quantity, quantity_status, before_cleaning, is_piece
           )`,
        )
        .eq("company_id", companyId)
        .in("item_id", ids)
        .is("lines.removed_at", null)
        .order("position", { referencedTable: "lines" })
        .returns<RecipeRow[]>(),
    ),
  );
  return answers.flatMap(({ data, error }) => {
    if (error) throw new Error(`recipes query failed: ${error.message}`);
    return (data ?? []).map((row) => ({
      itemId: row.item_id,
      yield: stored(row.yield_quantity, row.yield_status),
      yieldPackageId: row.yield_package_id,
      baseUnit: row.base_unit,
      version: row.version,
      lines: row.lines.map((line) => ({
        itemId: line.item_id,
        baseUnit: line.base_unit,
        quantity: stored(line.quantity, line.quantity_status),
        beforeCleaning: line.before_cleaning,
        isPiece: line.is_piece,
      })),
    }));
  });
}

export async function getRecipe(
  companyId: string,
  itemId: string,
): Promise<StoredRecipe | null> {
  return (await getRecipes(companyId, [itemId]))[0] ?? null;
}

// The recipes of these items and of every preparation inside them, one level
// at a time. Each item is asked for once, so it always ends.
export async function getRecipesInside(
  companyId: string,
  itemIds: readonly string[],
): Promise<Map<string, StoredRecipe>> {
  const recipes = new Map<string, StoredRecipe>();
  const asked = new Set(itemIds);
  let next = [...asked];
  while (next.length > 0) {
    const level = await getRecipes(companyId, next);
    next = [];
    for (const recipe of level) {
      recipes.set(recipe.itemId, recipe);
      for (const { itemId } of recipe.lines)
        if (!asked.has(itemId)) {
          asked.add(itemId);
          next.push(itemId);
        }
    }
  }
  return recipes;
}

// The active items, by name, with what is missing in each one. The recipe comes
// first: without it, what is made in the house has no cost.
export async function getItemsWithGaps(
  companyId: string,
): Promise<ListedItem[]> {
  const supabase = await createClient();
  const [items, { data, error }] = await Promise.all([
    getItems(companyId),
    supabase
      .from("recipes")
      .select(
        "item_id, yield_status, lines:recipe_lines!recipe_lines_recipe_fkey(id)",
      )
      .eq("company_id", companyId)
      .is("lines.removed_at", null)
      .limit(1, { referencedTable: "lines" })
      .returns<{ item_id: string; yield_status: Status; lines: unknown[] }[]>(),
  ]);
  if (error) throw new Error(`recipe gaps failed: ${error.message}`);
  const rows = data ?? [];
  if (rows.length >= MAX_ROWS) throw new Error("too many recipes");
  const recipes = new Map(
    rows
      .filter((row) => row.lines.length > 0)
      .map((row) => [
        row.item_id,
        { hasYield: row.yield_status !== "missing" },
      ]),
  );
  return items.map((item) => {
    const gap =
      item.kind === "prepared" ? recipeGap(recipes.get(item.id) ?? null) : null;
    return gap ? { ...item, missing: [gap, ...item.missing] } : item;
  });
}

// What the screen of a preparation shows about its recipe.
export async function getRecipeOf(
  companyId: string,
  itemId: string,
): Promise<{ recipe: StoredRecipe | null; card: RecipeCard | null }> {
  const recipes = await getRecipesInside(companyId, [itemId]);
  const recipe = recipes.get(itemId) ?? null;
  if (!recipe) return { recipe, card: null };
  const ids = new Set([itemId]);
  for (const { lines } of recipes.values())
    for (const line of lines) ids.add(line.itemId);
  const items = new Map(
    (await getLinkedItems(companyId, [...ids])).map((one) => [one.id, one]),
  );
  const purchases = await getLastPurchases(
    companyId,
    [...items.values()]
      .filter((one) => one.kind === "purchased")
      .map((one) => one.id),
  );
  // Bought, and still with no price: the invoice of each one says why.
  const gaps = recipe.lines
    .map((line) => line.itemId)
    .filter((id) => {
      const bought = purchases.get(id);
      return bought !== undefined && lastCost(bought).value === null;
    });
  const unmeasured = new Map(
    await Promise.all(
      gaps.map(
        async (id) =>
          [
            id,
            (await getLastPrice(companyId, id)).price?.missing ?? null,
          ] as const,
      ),
    ),
  );
  const item = items.get(itemId);
  return {
    recipe,
    card: item
      ? recipeCard({
          item,
          recipes,
          items,
          purchases,
          unmeasured,
          base: `/empresa/${companyId}`,
        })
      : null,
  };
}

// The preparations that take an item, by name.
export async function getUses(
  companyId: string,
  itemId: string,
): Promise<RecipeUse[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("recipe_lines")
    .select(
      "base_unit, quantity, quantity_status, recipe:recipes!recipe_lines_recipe_fkey(item_id)",
    )
    .eq("company_id", companyId)
    .eq("item_id", itemId)
    .is("removed_at", null)
    .returns<
      {
        base_unit: BaseUnit;
        quantity: number | null;
        quantity_status: Status;
        recipe: { item_id: string };
      }[]
    >();
  if (error) throw new Error(`recipe uses failed: ${error.message}`);
  const rows = data ?? [];
  if (rows.length >= MAX_ROWS) throw new Error("too many recipe uses");
  const made = new Map(
    (
      await getLinkedItems(
        companyId,
        rows.map((one) => one.recipe.item_id),
      )
    ).map((one): [string, LinkedItem] => [one.id, one]),
  );
  return rows
    .flatMap((row) => {
      const item = made.get(row.recipe.item_id);
      return item
        ? [
            {
              itemId: item.id,
              name: item.name,
              quantity: quantityPhrase(
                stored(row.quantity, row.quantity_status),
                row.base_unit,
              ),
              archived: item.archived,
            },
          ]
        : [];
    })
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}

// A recipe keeps the unit of what goes in it, also of what was taken out, and
// of what it makes once the yield was said.
export async function isInRecipe(
  companyId: string,
  itemId: string,
): Promise<boolean> {
  const supabase = await createClient();
  const [inside, made] = await Promise.all([
    supabase
      .from("recipe_lines")
      .select("id", { count: "exact", head: true })
      .eq("company_id", companyId)
      .eq("item_id", itemId),
    supabase
      .from("recipes")
      .select("id", { count: "exact", head: true })
      .eq("company_id", companyId)
      .eq("item_id", itemId)
      .not("base_unit", "is", null),
  ]);
  for (const { error } of [inside, made])
    if (error) throw new Error(`item in recipe failed: ${error.message}`);
  return (inside.count ?? 0) + (made.count ?? 0) > 0;
}
