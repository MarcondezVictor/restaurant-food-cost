import { Screen } from "@/components/ui/Screen";
import { WrongRolePage } from "@/lib/modules/AccessPages";
import { requireModule } from "@/lib/modules/guard";
import { CountList } from "@/modules/inventory/components/CountList";
import { getCounts } from "@/modules/inventory/queries";
import { readPage } from "@/modules/purchases/components/PurchaseList";
import { dayOf } from "@/modules/purchases/rules";

export default async function CancelledCountsPage({
  params,
  searchParams,
}: {
  params: Promise<{ companyId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { companyId } = await params;
  const access = await requireModule("inventory.counts", companyId);
  if (!access.allowed) return <WrongRolePage companyId={companyId} />;

  const page = readPage((await searchParams).pagina);
  const { counts, more } = await getCounts(companyId, {
    page,
    cancelled: true,
  });
  const path = `/empresa/${companyId}/estoque`;

  return (
    <Screen
      title="Contagens canceladas"
      back={{ label: "Estoque", href: path }}
    >
      <p className="text-muted">Abra uma contagem para trazer de volta.</p>
      <CountList
        path={path}
        listPath={`${path}/canceladas?`}
        counts={counts}
        today={dayOf(new Date())}
        page={page}
        more={more}
        empty="Nenhuma contagem cancelada."
      />
    </Screen>
  );
}
