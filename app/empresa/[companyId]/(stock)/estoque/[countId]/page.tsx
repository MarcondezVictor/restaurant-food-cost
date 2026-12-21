import { Screen } from "@/components/ui/Screen";
import { WrongRolePage } from "@/lib/modules/AccessPages";
import { requireModule } from "@/lib/modules/guard";
import { isUuid } from "@/modules/core/rules";
import { CountScreen } from "@/modules/inventory/components/CountScreen";
import {
  askStockValue,
  getCount,
  getCountData,
} from "@/modules/inventory/queries";
import { dayOf } from "@/modules/purchases/rules";

export default async function CountPage({
  params,
}: {
  params: Promise<{ companyId: string; countId: string }>;
}) {
  const { companyId, countId } = await params;
  const access = await requireModule("inventory.counts", companyId);
  if (!access.allowed) return <WrongRolePage companyId={companyId} />;

  const count = isUuid(countId) ? await getCount(companyId, countId) : null;
  if (!count)
    return (
      <Screen
        title="Contagem não encontrada"
        back={{ label: "Estoque", href: `/empresa/${companyId}/estoque` }}
      >
        <p>Esse link não é de uma contagem da sua lista.</p>
      </Screen>
    );

  // Asked for now and not waited for: the count opens before it is ready.
  const value = askStockValue(companyId, count);
  const data = await getCountData(companyId, count);
  return (
    <CountScreen
      companyId={companyId}
      userId={access.user.id}
      today={dayOf(new Date())}
      data={data}
      value={value}
    />
  );
}
