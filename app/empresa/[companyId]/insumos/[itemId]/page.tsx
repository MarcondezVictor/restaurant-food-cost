import { Screen } from "@/components/ui/Screen";
import { TextLink } from "@/components/ui/TextLink";
import { WrongRolePage } from "@/lib/modules/AccessPages";
import { requireModule } from "@/lib/modules/guard";
import { isUuid } from "@/modules/core/rules";
import { isCounted } from "@/modules/inventory/queries";
import { ItemScreen } from "@/modules/items/components/ItemScreen";
import { getItem, getLinkedItems } from "@/modules/items/queries";
import { LastPriceCard } from "@/modules/purchases/components/LastPriceCard";
import { getLastPrice } from "@/modules/purchases/queries";
import { dayOf } from "@/modules/purchases/rules";
import { contentOf } from "@/modules/recipes/changes";
import { PreparedItem } from "@/modules/recipes/components/PreparedItem";
import { Recipe } from "@/modules/recipes/components/Recipe";
import { Uses } from "@/modules/recipes/components/Uses";
import { getRecipeOf, getUses, isInRecipe } from "@/modules/recipes/queries";
import { YIELD_PACKAGE_NOTE } from "@/modules/recipes/text";
import { Sellers } from "@/modules/suppliers/components/Sellers";
import { getSellers } from "@/modules/suppliers/queries";
import { soldInNotes } from "@/modules/suppliers/rules";

export default async function ItemPage({
  params,
}: {
  params: Promise<{ companyId: string; itemId: string }>;
}) {
  const { companyId, itemId } = await params;
  const access = await requireModule("items.list", companyId);
  if (!access.allowed) return <WrongRolePage companyId={companyId} />;

  const list = `/empresa/${companyId}/insumos`;
  const item = isUuid(itemId) ? await getItem(companyId, itemId) : null;
  if (!item || item.archived)
    return (
      <Screen
        title={item?.name ?? "Insumo não encontrado"}
        back={{ label: "Insumos", href: list }}
      >
        <p>
          {item
            ? "Este insumo está arquivado. Traga de volta para mudar uma resposta."
            : "Esse link não é de um insumo da sua lista."}
        </p>
        {item && (
          <TextLink href={`${list}/arquivados`}>Ver arquivados</TextLink>
        )}
      </Screen>
    );

  const [counted, inRecipe, uses] = await Promise.all([
    isCounted(companyId, item.id),
    isInRecipe(companyId, item.id),
    getUses(companyId, item.id),
  ]);
  const screen = {
    companyId,
    userId: access.user.id,
    item: { ...item, unitLocked: item.unitLocked || counted || inRecipe },
  };

  if (item.kind === "prepared") {
    const [{ recipe, card }, [linked]] = await Promise.all([
      getRecipeOf(companyId, item.id),
      getLinkedItems(companyId, item.id),
    ]);
    const yieldPackage = recipe?.yieldPackageId;
    return (
      <PreparedItem
        {...screen}
        recipe={contentOf(recipe)}
        packages={linked?.packages ?? []}
        packageNotes={
          yieldPackage ? { [yieldPackage]: YIELD_PACKAGE_NOTE } : {}
        }
        top={<Recipe itemPath={`${list}/${item.id}`} card={card} />}
      >
        <Uses listPath={list} uses={uses} />
      </PreparedItem>
    );
  }

  const [{ sellers, inCatalog }, last] = await Promise.all([
    getSellers(companyId, item.id),
    getLastPrice(companyId, item.id),
  ]);
  return (
    <ItemScreen
      {...screen}
      item={{
        ...screen.item,
        unitLocked: screen.item.unitLocked || inCatalog,
      }}
      packageNotes={soldInNotes(sellers)}
    >
      <LastPriceCard
        purchasesPath={`/empresa/${companyId}/compras`}
        itemPath={`${list}/${item.id}`}
        baseUnit={item.baseUnit}
        hasLoss={item.loss.value !== null && Number(item.loss.value) > 0}
        today={dayOf(new Date())}
        price={last.price}
        waiting={last.waiting}
      />
      <Sellers
        listPath={`/empresa/${companyId}/compras/fornecedores`}
        sellers={sellers}
      />
      <Uses listPath={list} uses={uses} />
    </ItemScreen>
  );
}
