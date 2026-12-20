import { redirect } from "next/navigation";
import { WrongRolePage } from "@/lib/modules/AccessPages";
import { requireModule } from "@/lib/modules/guard";
import { isUuid } from "@/modules/core/rules";
import { getLinkedItems } from "@/modules/items/queries";
import { RecipeScreen } from "@/modules/recipes/components/RecipeScreen";
import { getRecipe } from "@/modules/recipes/queries";

export default async function RecipePage({
  params,
}: {
  params: Promise<{ companyId: string; itemId: string }>;
}) {
  const { companyId, itemId } = await params;
  const access = await requireModule("items.list", companyId);
  if (!access.allowed) return <WrongRolePage companyId={companyId} />;

  const itemPath = `/empresa/${companyId}/insumos/${itemId}`;
  const [recipe, items] = isUuid(itemId)
    ? await Promise.all([
        getRecipe(companyId, itemId),
        getLinkedItems(companyId),
      ])
    : [null, []];
  const item = items.find(({ id }) => id === itemId);
  // The screen of the item says what happened to it.
  if (!item || item.archived || item.kind !== "prepared") redirect(itemPath);

  return (
    <RecipeScreen
      companyId={companyId}
      itemPath={itemPath}
      item={item}
      recipe={recipe}
      // Only what the questions need goes to the phone.
      ingredients={items
        .filter((one) => one.id !== itemId)
        .map(({ id, name, kind, archived, baseUnit, unitSize, loss }) => ({
          id,
          name,
          kind,
          archived,
          baseUnit,
          unitSize,
          loss,
        }))
        .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"))}
    />
  );
}
