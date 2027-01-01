import { Screen } from "@/components/ui/Screen";
import { WrongRolePage } from "@/lib/modules/AccessPages";
import { requireModule } from "@/lib/modules/guard";
import {
  PurchaseList,
  readPage,
} from "@/modules/purchases/components/PurchaseList";
import { getPurchases } from "@/modules/purchases/queries";
import { dayOf } from "@/modules/purchases/rules";

export default async function CancelledPurchasesPage({
  params,
  searchParams,
}: {
  params: Promise<{ companyId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { companyId } = await params;
  const access = await requireModule("purchases.list", companyId);
  if (!access.allowed) return <WrongRolePage companyId={companyId} />;

  const page = readPage((await searchParams).pagina);
  const { purchases, more } = await getPurchases(companyId, {
    page,
    cancelled: true,
  });
  const path = `/empresa/${companyId}/compras`;

  return (
    <Screen
      title="Cancelled invoices"
      back={{ label: "Purchases", href: path }}
    >
      <p className="text-muted">Open an invoice to bring it back.</p>
      <PurchaseList
        path={path}
        listPath={`${path}/canceladas?`}
        purchases={purchases}
        today={dayOf(new Date())}
        page={page}
        more={more}
        empty="No cancelled invoices."
      />
    </Screen>
  );
}
