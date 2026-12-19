import { Screen } from "@/components/ui/Screen";
import { WrongRolePage } from "@/lib/modules/AccessPages";
import { requireModule } from "@/lib/modules/guard";
import { ArchivedSuppliers } from "@/modules/suppliers/components/BringBackList";
import { getSuppliers } from "@/modules/suppliers/queries";

export default async function ArchivedSuppliersPage({
  params,
}: {
  params: Promise<{ companyId: string }>;
}) {
  const { companyId } = await params;
  const access = await requireModule("suppliers.list", companyId);
  if (!access.allowed) return <WrongRolePage companyId={companyId} />;

  const suppliers = await getSuppliers(companyId, true);

  return (
    <Screen
      title="Fornecedores arquivados"
      back={{
        label: "Fornecedores",
        href: `/empresa/${companyId}/compras/fornecedores`,
      }}
    >
      <ArchivedSuppliers companyId={companyId} rows={suppliers} />
    </Screen>
  );
}
