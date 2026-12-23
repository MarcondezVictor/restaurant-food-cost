import { WrongRolePage } from "@/lib/modules/AccessPages";
import { requireModule } from "@/lib/modules/guard";
import { isUuid } from "@/modules/core/rules";
import { PurchaseGone } from "@/modules/purchases/components/PurchaseGone";
import {
  listQuery,
  Purchases,
  readListSearch,
} from "@/modules/purchases/components/Purchases";
import { PurchaseScreen } from "@/modules/purchases/components/PurchaseScreen";
import {
  getInvoiceProducts,
  getPurchase,
  getPurchases,
} from "@/modules/purchases/queries";
import { getSupplier, getSuppliers } from "@/modules/suppliers/queries";

// One invoice. On the computer the list of invoices stays beside it.
export default async function PurchasePage({
  params,
  searchParams,
}: {
  params: Promise<{ companyId: string; purchaseId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { companyId, purchaseId } = await params;
  const access = await requireModule("purchases.list", companyId);
  if (!access.allowed) return <WrongRolePage companyId={companyId} />;

  const search = readListSearch(await searchParams);
  const path = `/empresa/${companyId}/compras`;
  const [purchase, { purchases, more }, suppliers] = await Promise.all([
    isUuid(purchaseId) ? getPurchase(companyId, purchaseId) : null,
    getPurchases(companyId, search),
    getSuppliers(companyId),
  ]);
  const [supplier, products] = purchase
    ? await Promise.all([
        getSupplier(companyId, purchase.supplierId),
        getInvoiceProducts(companyId, purchase.supplierId),
      ])
    : [null, []];

  return (
    <Purchases
      companyId={companyId}
      userId={access.user.id}
      search={search}
      purchases={purchases}
      more={more}
      suppliers={suppliers}
      chosen={purchase ? purchaseId : undefined}
    >
      {purchase ? (
        <PurchaseScreen
          companyId={companyId}
          purchase={purchase}
          supplierName={supplier?.name ?? "Fornecedor"}
          products={products}
          list={`${path}${listQuery(search)}`}
        />
      ) : (
        <PurchaseGone path={path} />
      )}
    </Purchases>
  );
}
