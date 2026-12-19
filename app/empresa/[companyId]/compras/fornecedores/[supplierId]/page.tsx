import { WrongRolePage } from "@/lib/modules/AccessPages";
import { requireModule } from "@/lib/modules/guard";
import { isUuid } from "@/modules/core/rules";
import { SupplierGone } from "@/modules/suppliers/components/Gone";
import { SupplierScreen } from "@/modules/suppliers/components/SupplierScreen";
import { getProducts, getSupplier } from "@/modules/suppliers/queries";

export default async function SupplierPage({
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

  const products = await getProducts(companyId, supplierId);

  return (
    <SupplierScreen
      companyId={companyId}
      listPath={list}
      supplier={supplier}
      products={products.filter((one) => !one.archived)}
    />
  );
}
