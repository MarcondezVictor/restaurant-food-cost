import { BottomBar } from "@/components/ui/BottomBar";
import { ButtonLink } from "@/components/ui/Button";
import { Screen } from "@/components/ui/Screen";
import { TextLink } from "@/components/ui/TextLink";
import { ToastProvider } from "@/components/ui/Toast";
import { WrongRolePage } from "@/lib/modules/AccessPages";
import { requireModule } from "@/lib/modules/guard";
import { ItemList } from "@/modules/items/components/ItemList";
import { getItems } from "@/modules/items/queries";

export default async function ItemsPage({
  params,
}: {
  params: Promise<{ companyId: string }>;
}) {
  const { companyId } = await params;
  const access = await requireModule("items.list", companyId);
  if (!access.allowed) return <WrongRolePage companyId={companyId} />;

  const items = await getItems(companyId);

  return (
    <ToastProvider>
      <Screen title="Insumos">
        <ItemList companyId={companyId} items={items} />
        <TextLink href={`/empresa/${companyId}/insumos/arquivados`}>
          Ver arquivados
        </TextLink>
        <BottomBar>
          <ButtonLink href={`/empresa/${companyId}/insumos/novo`}>
            Cadastrar insumo
          </ButtonLink>
        </BottomBar>
      </Screen>
    </ToastProvider>
  );
}
