// The food cost on the home (issue 107): the money that became sales between
// the last two closed counts, the question still open about it, and the
// ingredients that weighed most. No percentage until the sales exist (R25),
// and no comparison with the period before: periods of different lengths
// would read as the cost going up or down.
import { DataTable } from "@/components/ui/DataTable";
import { NumberCard } from "@/components/ui/NumberCard";
import { Row, Rows, RowTitle } from "@/components/ui/Rows";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { TextLink } from "@/components/ui/TextLink";
import { daysBetween, daysCount, signedMoney } from "@/modules/inventory/usage";
import { formatMoney, formatDay } from "@/modules/purchases/text";
import {
  crossingPhrase,
  GROUP_LABEL,
  groupLines,
  missingPhrase,
  noPeriodPhrase,
  noValueLine,
  soldMeaning,
  soldReason,
  topMeaning,
} from "../text.ts";
import type { GroupCost, HomeCost } from "../types.ts";

const LABEL = "Custo da comida";

type Props = { companyId: string; home: HomeCost; today: string };

const daysOf = (home: Extract<HomeCost, { kind: "period" }>, today: string) => {
  const { opening, closing } = home.cost.period;
  return {
    from: formatDay(opening, today),
    to: formatDay(closing, today),
    days: daysCount(daysBetween(opening, closing)),
  };
};

const hasNoValue = (one: GroupCost) =>
  one.sold === null || one.soldStatus === "missing";

// The number and its status, then the same money by group.
export function CostCard({ companyId, home, today }: Props) {
  const base = `/empresa/${companyId}`;
  if (home.kind === "none")
    return (
      <>
        <NumberCard
          label={LABEL}
          status="missing"
          value={null}
          meaning={noPeriodPhrase(home.hasClosed)}
        />
        <TextLink href={`${base}/estoque`}>Ir para o estoque</TextLink>
      </>
    );

  const { cost } = home;
  const { from, to, days } = daysOf(home, today);
  const total = cost.total;
  const lines = groupLines(cost);
  return (
    <>
      <p>
        De {from} a {to} · {days}
      </p>
      {total.sold === null || total.soldStatus === "missing" ? (
        <NumberCard
          label={LABEL}
          status="missing"
          value={null}
          meaning={missingPhrase(total)}
        />
      ) : total.soldStatus === "simulated" ? (
        <NumberCard
          label={LABEL}
          status="simulated"
          value={signedMoney(total.sold)}
          meaning={soldMeaning("total", from, to)}
          reason={soldReason(cost, "total", false)}
        />
      ) : (
        <NumberCard
          label={LABEL}
          status={total.soldStatus}
          value={signedMoney(total.sold)}
          meaning={soldMeaning("total", from, to)}
        />
      )}
      {lines && (
        <DataTable
          label="Por grupo"
          meaning="O mesmo custo, separado entre comida e bebida."
          columns={[
            { key: "group", label: "Grupo" },
            { key: "sold", label: "Virou venda", numeric: true },
          ]}
          main="sold"
          rows={lines.map((line) => ({
            id: line.key,
            status: hasNoValue(line.cost) ? "missing" : line.cost.soldStatus,
            cells: {
              group: line.label,
              sold: hasNoValue(line.cost) ? (
                <span className="text-muted">Sem valor</span>
              ) : (
                signedMoney(line.cost.sold!)
              ),
            },
          }))}
          empty=""
        />
      )}
      <TextLink href={`${base}/custo/${home.countId}`}>
        Ver o custo da comida
      </TextLink>
    </>
  );
}

// What is still to answer for the number to be certain, each with its tap.
// null: nothing.
export function CostToDo({ companyId, home, today }: Props) {
  if (home.kind === "none") return null;
  const { cost } = home;
  const crossing = cost.crossings.find((one) => one.isCertain);
  if (cost.isConfirmed && !crossing) return null;
  const href = `/empresa/${companyId}/custo/${home.countId}`;
  const { from, to } = daysOf(home, today);
  return (
    <Rows label={LABEL}>
      {crossing && (
        <Row href={href} end={<StatusBadge status="simulated" />}>
          <RowTitle
            title="Lançar uma troca entre cozinha e bar"
            line={crossingPhrase(crossing)}
          />
        </Row>
      )}
      {!cost.isConfirmed && (
        <Row href={href} end={<StatusBadge status="simulated" />}>
          <RowTitle
            title={`Lançou tudo de ${from} a ${to}?`}
            line="Comida da equipe, cortesia e trocas"
          />
        </Row>
      )}
    </Rows>
  );
}

// The ingredients that weighed most, and how many have no value: one of them
// could be the biggest.
export function TopItems({ companyId, home, today }: Props) {
  if (home.kind === "none") return null;
  const { from, to } = daysOf(home, today);
  const noValue = home.cost.total.noValue;
  return (
    <section aria-labelledby="top-items" className="flex flex-col gap-2">
      <h2 id="top-items" className="text-subtitle font-semibold">
        O que mais pesou
      </h2>
      <DataTable
        label="Insumos que mais pesaram"
        meaning={topMeaning(from, to)}
        columns={[
          { key: "name", label: "Insumo" },
          { key: "group", label: "Grupo" },
          { key: "consumed", label: "Saiu do estoque", numeric: true },
        ]}
        main="consumed"
        rows={home.top.map((one) => ({
          id: one.itemId,
          status: one.status,
          cells: {
            name: one.name,
            group: GROUP_LABEL[one.group ?? "none"],
            consumed: formatMoney(one.consumed),
          },
        }))}
        empty="Nenhum insumo com valor saiu do estoque neste período."
      />
      {noValue > 0 && (
        <TextLink href={`/empresa/${companyId}/custo/${home.countId}`}>
          {noValueLine(noValue)}
        </TextLink>
      )}
    </section>
  );
}
