import { WrongRolePage } from "@/lib/modules/AccessPages";
import { requireModule } from "@/lib/modules/guard";
import { isUuid } from "@/modules/core/rules";
import { PurchaseGone } from "@/modules/purchases/components/PurchaseGone";
import { PurchaseScreen } from "@/modules/purchases/components/PurchaseScreen";
import { getInvoiceProducts, getPurchase } from "@/modules/purchases/queries";
import { getSupplier } from "@/modules/suppliers/queries";

export default async function PurchasePage({
  params,
}: {
  params: Promise<{ companyId: string; purchaseId: string }>;
}) {
  const { companyId, purchaseId } = await params;
  const access = await requireModule("purchases.list", companyId);
  if (!access.allowed) return <WrongRolePage companyId={companyId} />;

  const purchase = isUuid(purchaseId)
    ? await getPurchase(companyId, purchaseId)
    : null;
  if (!purchase) return <PurchaseGone path={`/empresa/${companyId}/compras`} />;
  const [supplier, products] = await Promise.all([
    getSupplier(companyId, purchase.supplierId),
    getInvoiceProducts(companyId, purchase.supplierId),
  ]);

  return (
    <PurchaseScreen
      companyId={companyId}
      purchase={purchase}
      supplierName={supplier?.name ?? "Fornecedor"}
      products={products}
    />
  );
}
