import { Screen } from "@/components/ui/Screen";
import { WrongRolePage } from "@/lib/modules/AccessPages";
import { requireModule } from "@/lib/modules/guard";
import { OutflowsRow } from "@/modules/cmv/components/OutflowsRow";
import { isUuid } from "@/modules/core/rules";
import { CountScreen } from "@/modules/inventory/components/CountScreen";
import { Counts } from "@/modules/inventory/components/Counts";
import {
  askStockValue,
  getCount,
  getCountData,
  getCounts,
  getOpenCount,
} from "@/modules/inventory/queries";
import { readPage } from "@/modules/purchases/components/PurchaseList";
import { dayOf } from "@/modules/purchases/rules";

// One count. On the computer the list of counts stays beside it.
export default async function CountPage({
  params,
  searchParams,
}: {
  params: Promise<{ companyId: string; countId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { companyId, countId } = await params;
  const access = await requireModule("inventory.counts", companyId);
  if (!access.allowed) return <WrongRolePage companyId={companyId} />;

  const page = readPage((await searchParams).pagina);
  const [count, { counts, more }, open] = await Promise.all([
    isUuid(countId) ? getCount(companyId, countId) : null,
    getCounts(companyId, { page }),
    getOpenCount(companyId),
  ]);
  // Asked for now and not waited for: the count opens before it is ready.
  const value = count ? askStockValue(companyId, count) : null;
  const data = count ? await getCountData(companyId, count) : null;

  return (
    <Counts
      companyId={companyId}
      page={page}
      counts={counts}
      more={more}
      open={open}
      outflows={<OutflowsRow companyId={companyId} />}
      chosen={count ? countId : undefined}
    >
      {data ? (
        <CountScreen
          companyId={companyId}
          userId={access.user.id}
          today={dayOf(new Date())}
          data={data}
          value={value}
        />
      ) : (
        <Screen
          title="Contagem não encontrada"
          back={{ label: "Estoque", href: `/empresa/${companyId}/estoque` }}
        >
          <p>Esse link não é de uma contagem da sua lista.</p>
        </Screen>
      )}
    </Counts>
  );
}
