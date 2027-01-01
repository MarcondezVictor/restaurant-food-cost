import { Screen } from "@/components/ui/Screen";
import { TextLink } from "@/components/ui/TextLink";
import { WrongRolePage } from "@/lib/modules/AccessPages";
import { requireModule } from "@/lib/modules/guard";
import { SalesScreen } from "@/modules/cmv/components/SalesScreen";
import { getSalesForm } from "@/modules/cmv/queries";
import { isUuid } from "@/modules/core/rules";
import { dayOf } from "@/modules/purchases/rules";

export default async function SalesPage({
  params,
}: {
  params: Promise<{ companyId: string; countId: string }>;
}) {
  const { companyId, countId } = await params;
  const access = await requireModule("cmv.period", companyId);
  if (!access.allowed) return <WrongRolePage companyId={companyId} />;

  const form = isUuid(countId) ? await getSalesForm(companyId, countId) : null;
  const cost = `/empresa/${companyId}/custo/${countId}`;
  if (!form)
    return (
      <Screen title="Vendas do período" back={{ label: "Voltar", href: cost }}>
        <p>
          Esta contagem não fecha um período, então não tem vendas para digitar.
        </p>
        <TextLink href={cost}>Ver o custo da comida</TextLink>
      </Screen>
    );
  return (
    <SalesScreen
      companyId={companyId}
      countId={countId}
      today={dayOf(new Date())}
      form={form}
    />
  );
}
