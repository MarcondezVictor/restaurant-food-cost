import { Screen } from "@/components/ui/Screen";
import { TextLink } from "@/components/ui/TextLink";
import { WrongRolePage } from "@/lib/modules/AccessPages";
import { requireModule } from "@/lib/modules/guard";
import { CostScreen } from "@/modules/cmv/components/CostScreen";
import { getFoodCost } from "@/modules/cmv/queries";
import { isUuid } from "@/modules/core/rules";
import { getCount } from "@/modules/inventory/queries";
import { dayOf } from "@/modules/purchases/rules";

export default async function FoodCostPage({
  params,
}: {
  params: Promise<{ companyId: string; countId: string }>;
}) {
  const { companyId, countId } = await params;
  const access = await requireModule("cmv.period", companyId);
  if (!access.allowed) return <WrongRolePage companyId={companyId} />;

  const count = isUuid(countId) ? await getCount(companyId, countId) : null;
  const cost = count && (await getFoodCost(companyId, count));
  const stock = `/empresa/${companyId}/estoque`;
  if (!cost)
    return (
      <Screen title="Custo da comida" back={{ label: "Estoque", href: stock }}>
        <p>
          {!count
            ? "Esse link não é de uma contagem da sua lista."
            : count.cancelled
              ? "Esta contagem está cancelada, então não fecha nenhum período."
              : !count.finished
                ? "Esta contagem ainda está aberta. O custo da comida aparece quando ela terminar."
                : "Esta é a primeira contagem. O custo da comida aparece a partir da próxima, quando der para comparar as duas."}
        </p>
        {count && (
          <TextLink href={`${stock}/${count.id}`}>Ver a contagem</TextLink>
        )}
      </Screen>
    );
  return (
    <CostScreen
      companyId={companyId}
      countId={count.id}
      today={dayOf(new Date())}
      cost={cost}
    />
  );
}
