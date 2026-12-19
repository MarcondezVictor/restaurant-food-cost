import { Screen } from "@/components/ui/Screen";
import { TextLink } from "@/components/ui/TextLink";
import { ToastProvider } from "@/components/ui/Toast";
import { WrongRolePage } from "@/lib/modules/AccessPages";
import { requireModule } from "@/lib/modules/guard";
import { ArchivedList } from "@/modules/items/components/ArchivedList";
import { getItems } from "@/modules/items/queries";

export default async function ArchivedItemsPage({
  params,
}: {
  params: Promise<{ companyId: string }>;
}) {
  const { companyId } = await params;
  const access = await requireModule("items.list", companyId);
  if (!access.allowed) return <WrongRolePage companyId={companyId} />;

  const items = await getItems(companyId, true);

  return (
    <ToastProvider>
      <Screen title="Insumos arquivados">
        <ArchivedList companyId={companyId} items={items} />
        <TextLink href={`/empresa/${companyId}/insumos`}>
          Voltar para a lista
        </TextLink>
      </Screen>
    </ToastProvider>
  );
}
