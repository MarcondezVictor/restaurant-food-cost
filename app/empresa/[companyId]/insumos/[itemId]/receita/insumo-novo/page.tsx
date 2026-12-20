import { redirect } from "next/navigation";
import { WrongRolePage } from "@/lib/modules/AccessPages";
import { requireModule } from "@/lib/modules/guard";
import { isUuid } from "@/modules/core/rules";
import { getActiveNames, getItem } from "@/modules/items/queries";
import { NewIngredient } from "@/modules/recipes/components/NewIngredient";

export default async function NewIngredientPage({
  params,
  searchParams,
}: {
  params: Promise<{ companyId: string; itemId: string }>;
  searchParams: Promise<{ para?: string }>;
}) {
  const { companyId, itemId } = await params;
  const access = await requireModule("items.list", companyId);
  if (!access.allowed) return <WrongRolePage companyId={companyId} />;

  const itemPath = `/empresa/${companyId}/insumos/${itemId}`;
  const [item, names] = await Promise.all([
    isUuid(itemId) ? getItem(companyId, itemId) : null,
    getActiveNames(companyId),
  ]);
  if (!item || item.archived || item.kind !== "prepared") redirect(itemPath);

  return (
    <NewIngredient
      companyId={companyId}
      userId={access.user.id}
      names={names}
      item={{ id: item.id, name: item.name }}
      recipePath={`${itemPath}/receita`}
      isPiece={(await searchParams).para === "peca"}
    />
  );
}
