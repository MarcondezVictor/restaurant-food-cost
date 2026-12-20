import { WrongRolePage } from "@/lib/modules/AccessPages";
import { requireModule } from "@/lib/modules/guard";
import { isUuid } from "@/modules/core/rules";
import { getBoughtItems } from "@/modules/items/queries";
import { AddProduct } from "@/modules/suppliers/components/AddProduct";
import { SupplierGone } from "@/modules/suppliers/components/Gone";
import { getProducts, getSupplier } from "@/modules/suppliers/queries";

export default async function AddProductPage({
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

  const [items, products] = await Promise.all([
    getBoughtItems(companyId),
    getProducts(companyId, supplierId),
  ]);

  return (
    <AddProduct
      companyId={companyId}
      supplierPath={`${list}/${supplierId}`}
      supplier={supplier}
      items={items}
      products={products}
    />
  );
}
