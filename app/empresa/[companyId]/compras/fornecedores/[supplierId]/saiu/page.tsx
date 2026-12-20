import { Screen } from "@/components/ui/Screen";
import { WrongRolePage } from "@/lib/modules/AccessPages";
import { requireModule } from "@/lib/modules/guard";
import { isUuid } from "@/modules/core/rules";
import { RemovedProducts } from "@/modules/suppliers/components/BringBackList";
import { SupplierGone } from "@/modules/suppliers/components/Gone";
import { getProducts, getSupplier } from "@/modules/suppliers/queries";
import { productLine } from "@/modules/suppliers/rules";

export default async function RemovedProductsPage({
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
    <Screen
      title="O que saiu da lista"
      back={{ label: supplier.name, href: `${list}/${supplierId}` }}
    >
      <RemovedProducts
        companyId={companyId}
        supplierId={supplierId}
        rows={products
          .filter((one) => one.archived)
          .map((one) => ({
            id: one.id,
            name: one.itemName,
            line: productLine(one),
          }))}
      />
    </Screen>
  );
}
