import { Screen } from "@/components/ui/Screen";
import { WrongRolePage } from "@/lib/modules/AccessPages";
import { requireModule } from "@/lib/modules/guard";
import { isUuid } from "@/modules/core/rules";
import { CountScreen } from "@/modules/inventory/components/CountScreen";
import { getCountData } from "@/modules/inventory/queries";
import { dayOf } from "@/modules/purchases/rules";

export default async function CountPage({
  params,
}: {
  params: Promise<{ companyId: string; countId: string }>;
}) {
  const { companyId, countId } = await params;
  const access = await requireModule("inventory.counts", companyId);
  if (!access.allowed) return <WrongRolePage companyId={companyId} />;

  const data = isUuid(countId) ? await getCountData(companyId, countId) : null;
  if (!data)
    return (
      <Screen
        title="Contagem não encontrada"
        back={{ label: "Estoque", href: `/empresa/${companyId}/estoque` }}
      >
        <p>Esse link não é de uma contagem da sua lista.</p>
      </Screen>
    );

  return (
    <CountScreen
      companyId={companyId}
      userId={access.user.id}
      today={dayOf(new Date())}
      data={data}
    />
  );
}
