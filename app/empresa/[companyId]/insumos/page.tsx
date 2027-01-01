import { BottomBar } from "@/components/ui/BottomBar";
import { ButtonLink } from "@/components/ui/Button";
import { Screen } from "@/components/ui/Screen";
import { TextLink } from "@/components/ui/TextLink";
import { ToastProvider } from "@/components/ui/Toast";
import { WrongRolePage } from "@/lib/modules/AccessPages";
import { requireModule } from "@/lib/modules/guard";
import { ItemList } from "@/modules/items/components/ItemList";
import { getItemsWithGaps } from "@/modules/recipes/queries";

export default async function ItemsPage({
  params,
}: {
  params: Promise<{ companyId: string }>;
}) {
  const { companyId } = await params;
  const access = await requireModule("items.list", companyId);
  if (!access.allowed) return <WrongRolePage companyId={companyId} />;

  const items = await getItemsWithGaps(companyId);

  return (
    <ToastProvider>
      <Screen title="Ingredients">
        <ItemList companyId={companyId} items={items} />
        <TextLink href={`/empresa/${companyId}/insumos/arquivados`}>
          See archived
        </TextLink>
        <BottomBar>
          <ButtonLink href={`/empresa/${companyId}/insumos/novo`}>
            Add ingredient
          </ButtonLink>
        </BottomBar>
      </Screen>
    </ToastProvider>
  );
}
