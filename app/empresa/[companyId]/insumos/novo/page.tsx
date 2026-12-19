import { ToastProvider } from "@/components/ui/Toast";
import { WrongRolePage } from "@/lib/modules/AccessPages";
import { requireModule } from "@/lib/modules/guard";
import { ItemWizard } from "@/modules/items/components/ItemWizard";
import { getActiveNames } from "@/modules/items/queries";

export default async function NewItemPage({
  params,
}: {
  params: Promise<{ companyId: string }>;
}) {
  const { companyId } = await params;
  const access = await requireModule("items.list", companyId);
  if (!access.allowed) return <WrongRolePage companyId={companyId} />;

  const names = await getActiveNames(companyId);

  return (
    <ToastProvider>
      <ItemWizard companyId={companyId} userId={access.user.id} names={names} />
    </ToastProvider>
  );
}
