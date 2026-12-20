import { WrongRolePage } from "@/lib/modules/AccessPages";
import { requireModule } from "@/lib/modules/guard";
import { isUuid } from "@/modules/core/rules";
import { getActiveNames } from "@/modules/items/queries";
import { SupplierGone } from "@/modules/suppliers/components/Gone";
import { NewProduct } from "@/modules/suppliers/components/NewProduct";
import { getSupplier } from "@/modules/suppliers/queries";

export default async function NewItemOfSupplierPage({
  params,
}: {
  params: Promise<{ companyId: string; supplierId: string }>;
}) {
  const { companyId, supplierId } = await params;
  const access = await requireModule("suppliers.list", companyId);
  if (!access.allowed) return <WrongRolePage companyId={companyId} />;

  const supplier = isUuid(supplierId)
    ? await getSupplier(companyId, supplierId)
    : null;
  const list = `/empresa/${companyId}/compras/fornecedores`;
  if (!supplier || supplier.archived)
    return <SupplierGone listPath={list} supplier={supplier} />;

  const names = await getActiveNames(companyId);

  return (
    <NewProduct
      companyId={companyId}
      userId={access.user.id}
      names={names}
      supplier={supplier}
      supplierPath={`${list}/${supplierId}`}
    />
  );
}
