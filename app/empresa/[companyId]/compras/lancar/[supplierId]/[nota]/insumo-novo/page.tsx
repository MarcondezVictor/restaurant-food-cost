import { WrongRolePage } from "@/lib/modules/AccessPages";
import { requireModule } from "@/lib/modules/guard";
import { isUuid } from "@/modules/core/rules";
import { getActiveNames } from "@/modules/items/queries";
import { SupplierGone } from "@/modules/suppliers/components/Gone";
import { NewProduct } from "@/modules/suppliers/components/NewProduct";
import { getSupplier } from "@/modules/suppliers/queries";

// The wizard of a new item, and back to the invoice with the line open.
export default async function NewItemFromInvoicePage({
  params,
}: {
  params: Promise<{ companyId: string; supplierId: string; nota: string }>;
}) {
  const { companyId, supplierId, nota } = await params;
  const access = await requireModule("suppliers.list", companyId);
  if (!access.allowed) return <WrongRolePage companyId={companyId} />;

  const supplier = isUuid(supplierId)
    ? await getSupplier(companyId, supplierId)
    : null;
  const path = `/empresa/${companyId}/compras`;
  if (!supplier || supplier.archived)
    return (
      <SupplierGone listPath={`${path}/fornecedores`} supplier={supplier} />
    );

  const names = await getActiveNames(companyId);
  const invoice = `${path}/lancar/${supplierId}/${encodeURIComponent(nota)}`;

  return (
    <NewProduct
      companyId={companyId}
      userId={access.user.id}
      names={names}
      supplier={supplier}
      supplierPath={invoice}
      opens={`${invoice}?passo=produto-`}
    />
  );
}
