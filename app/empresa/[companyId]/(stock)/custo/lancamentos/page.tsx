import { BottomBar } from "@/components/ui/BottomBar";
import { ButtonLink } from "@/components/ui/Button";
import { Screen } from "@/components/ui/Screen";
import { TextLink } from "@/components/ui/TextLink";
import { WrongRolePage } from "@/lib/modules/AccessPages";
import { requireModule } from "@/lib/modules/guard";
import { OutflowList } from "@/modules/cmv/components/OutflowList";
import { getRecentOutflows } from "@/modules/cmv/queries";
import { OUTFLOWS } from "@/modules/cmv/text";
import { dayOf } from "@/modules/purchases/rules";
import { formatDay } from "@/modules/purchases/text";

export default async function OutflowsPage({
  params,
}: {
  params: Promise<{ companyId: string }>;
}) {
  const { companyId } = await params;
  const access = await requireModule("cmv.period", companyId);
  if (!access.allowed) return <WrongRolePage companyId={companyId} />;

  const { last, outflows, more } = await getRecentOutflows(companyId);
  const today = dayOf(new Date());
  const base = `/empresa/${companyId}`;
  const day = last && formatDay(last.date, today);
  return (
    <Screen
      title={OUTFLOWS}
      back={{ label: "Estoque", href: `${base}/estoque` }}
    >
      <p>
        O que saiu do estoque e não foi vendido. Lance no dia, e a próxima
        contagem já sai com o custo certo.
      </p>
      <h2 className="font-semibold">
        {day ? `Desde a contagem de ${day}` : "O que já foi lançado"}
      </h2>
      {outflows.length === 0 ? (
        <p className="text-muted">Nada foi lançado ainda.</p>
      ) : (
        <OutflowList
          companyId={companyId}
          outflows={outflows}
          today={today}
          isClosed={false}
        />
      )}
      {more && (
        <p className="text-muted">
          Só os {outflows.length} mais novos aparecem aqui. Os outros contam do
          mesmo jeito.
        </p>
      )}
      {last?.hasCost && (
        <TextLink href={`${base}/custo/${last.id}`}>
          Ver o custo da comida até {day}
        </TextLink>
      )}
      <BottomBar>
        <ButtonLink href={`${base}/custo/lancar`}>Lançar</ButtonLink>
      </BottomBar>
    </Screen>
  );
}
