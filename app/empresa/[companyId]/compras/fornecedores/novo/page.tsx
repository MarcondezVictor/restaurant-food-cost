import { WrongRolePage } from "@/lib/modules/AccessPages";
import { requireModule } from "@/lib/modules/guard";
import { Frame } from "@/modules/items/components/Frame";
import { NewSupplier } from "@/modules/suppliers/components/NewSupplier";

export default async function NewSupplierPage({
  params,
}: {
  params: Promise<{ companyId: string }>;
}) {
  const { companyId } = await params;
  const access = await requireModule("suppliers.list", companyId);
  if (!access.allowed) return <WrongRolePage companyId={companyId} />;

  const list = `/empresa/${companyId}/compras/fornecedores`;

  return (
    <Frame
      title="Who sells to you?"
      back={{ label: "Suppliers", href: list }}
      screen="novo"
    >
      <NewSupplier companyId={companyId} listPath={list} />
    </Frame>
  );
}
