import { WrongRolePage } from "@/lib/modules/AccessPages";
import { requireModule } from "@/lib/modules/guard";
import { isUuid } from "@/modules/core/rules";
import { InvoiceEditor } from "@/modules/purchases/components/InvoiceEditor";
import { PurchaseGone } from "@/modules/purchases/components/PurchaseGone";
import {
  getHistory,
  getInvoiceProducts,
  getPurchase,
} from "@/modules/purchases/queries";
import { dayOf } from "@/modules/purchases/rules";
import { SupplierGone } from "@/modules/suppliers/components/Gone";
import { getSupplier } from "@/modules/suppliers/queries";

// `nota`: "nova", or the id of the invoice being corrected.
export default async function InvoicePage({
  params,
}: {
  params: Promise<{ companyId: string; supplierId: string; nota: string }>;
}) {
  const { companyId, supplierId, nota } = await params;
  const access = await requireModule("purchases.list", companyId);
  if (!access.allowed) return <WrongRolePage companyId={companyId} />;

  const isNew = nota === "nova";
  const path = `/empresa/${companyId}/compras`;
  const [supplier, saved] = await Promise.all([
    isUuid(supplierId) ? getSupplier(companyId, supplierId) : null,
    isUuid(nota) ? getPurchase(companyId, nota) : null,
  ]);
  if (!supplier || (supplier.archived && isNew))
    return (
      <SupplierGone listPath={`${path}/fornecedores`} supplier={supplier} />
    );
  if (!isNew && (!saved || saved.cancelled || saved.supplierId !== supplierId))
    return <PurchaseGone path={path} cancelled={saved?.cancelled ?? false} />;

  const products = await getInvoiceProducts(companyId, supplierId);
  const history = await getHistory(companyId, supplierId, products, {
    id: saved?.draft.id ?? null,
    date: dayOf(new Date()),
    number: null,
    total: null,
  });

  return (
    <InvoiceEditor
      companyId={companyId}
      userId={access.user.id}
      supplier={supplier}
      products={products}
      history={history}
      saved={saved}
    />
  );
}
