import { Screen } from "@/components/ui/Screen";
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
      <Screen
        title="Archived ingredients"
        back={{ label: "Ingredients", href: `/empresa/${companyId}/insumos` }}
      >
        <ArchivedList companyId={companyId} items={items} />
      </Screen>
    </ToastProvider>
  );
}
