import { WrongRolePage } from "@/lib/modules/AccessPages";
import { requireModule } from "@/lib/modules/guard";
import { isUuid } from "@/modules/core/rules";
import { getBoughtItems } from "@/modules/items/queries";
import { AddProduct } from "@/modules/suppliers/components/AddProduct";
import { SupplierGone } from "@/modules/suppliers/components/Gone";
import { getProducts, getSupplier } from "@/modules/suppliers/queries";

// The screen of the supplier, and back to the invoice with the line open.
export default async function AddFromInvoicePage({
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

  const [items, products] = await Promise.all([
    getBoughtItems(companyId),
    getProducts(companyId, supplierId),
  ]);
  const invoice = `${path}/lancar/${supplierId}/${encodeURIComponent(nota)}`;

  return (
    <AddProduct
      companyId={companyId}
      supplierPath={invoice}
      back={`${invoice}?passo=outra`}
      opens={`${invoice}?passo=produto-`}
      supplier={supplier}
      items={items}
      products={products}
    />
  );
}
