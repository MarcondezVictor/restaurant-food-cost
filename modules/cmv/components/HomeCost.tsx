// The food cost on the home (issue 107): the money that became sales between
// the last two closed counts, the question still open about it, and the
// ingredients that weighed most. The percentage of the sales (issue 113) is one
// line of the card. No comparison with the period before: periods of
// different lengths would read as the cost going up or down.
import { DataTable } from "@/components/ui/DataTable";
import { NumberCard } from "@/components/ui/NumberCard";
import { Row, Rows, RowTitle } from "@/components/ui/Rows";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { TextLink } from "@/components/ui/TextLink";
import { daysBetween, daysCount, signedMoney } from "@/modules/inventory/usage";
import { formatMoney, formatDay } from "@/modules/purchases/text";
import { percentGap } from "../rules.ts";
import {
  CMV,
  crossingPhrase,
  formatPercent,
  GROUP_LABEL,
  groupLines,
  missingPhrase,
  noPeriodPhrase,
  noValueLine,
  OUTFLOWS,
  percentGapPhrase,
  salesDays,
  salesMeaning,
  soldMeaning,
  soldReason,
  topMeaning,
} from "../text.ts";
import type { GroupCost, HomeCost } from "../types.ts";

const LABEL = "Cost of sales";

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
        <TextLink href={`${base}/estoque`}>Go to stock</TextLink>
      </>
    );

  const { cost } = home;
  const { from, to, days } = daysOf(home, today);
  const total = cost.total;
  const lines = groupLines(cost);
  const isSplit = cost.sales !== null && cost.sales.food !== null;
  return (
    <>
      <p>
        From {from} to {to} · {days}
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
      <PercentLine companyId={companyId} home={home} />
      {lines && (
        <DataTable
          label="By group"
          meaning="The same cost, split between food and beverage."
          columns={[
            { key: "group", label: "Group" },
            { key: "sold", label: "Cost of sales", numeric: true },
            ...(isSplit ? [{ key: "percent", label: CMV, numeric: true }] : []),
          ]}
          main="sold"
          rows={lines.map((line) => ({
            id: line.key,
            status: hasNoValue(line.cost) ? "missing" : line.cost.soldStatus,
            cells: {
              group: line.label,
              sold: hasNoValue(line.cost) ? (
                <span className="text-muted">No value</span>
              ) : (
                signedMoney(line.cost.sold!)
              ),
              percent:
                line.cost.percent === null ? (
                  <span className="text-muted">No value</span>
                ) : (
                  formatPercent(line.cost.percent)
                ),
            },
          }))}
          empty=""
        />
      )}
      <TextLink href={`${base}/custo/${home.countId}`}>
        See the food cost
      </TextLink>
    </>
  );
}

// Under the money: the percentage of the sales, or the tap that types them.
function PercentLine({
  companyId,
  home,
}: Pick<Props, "companyId"> & { home: Extract<HomeCost, { kind: "period" }> }) {
  const { total, sales } = home.cost;
  const gap = percentGap(total, sales, "total");
  if (gap === "no_sales")
    return (
      <TextLink href={`/empresa/${companyId}/custo/${home.countId}/vendas`}>
        {percentGapPhrase(gap, "total")}
      </TextLink>
    );
  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <strong className="text-subtitle">
        {CMV}
        {total.percent === null
          ? ": no value"
          : ` ${formatPercent(total.percent)}`}
      </strong>
      <span className="text-muted">
        {gap === null && total.sales !== null
          ? salesMeaning("total", total.sales)
          : percentGapPhrase(gap ?? "no_sold", "total")}
      </span>
      <StatusBadge status={total.percentStatus} />
    </p>
  );
}

// What is still to answer for the number to be certain, each with its tap.
// null: nothing.
export function CostToDo({ companyId, home, today }: Props) {
  if (home.kind === "none") return null;
  const { cost } = home;
  const crossing = cost.crossings.find((one) => one.isCertain);
  if (cost.isConfirmed && !crossing && cost.sales !== null) return null;
  const href = `/empresa/${companyId}/custo/${home.countId}`;
  const { from, to } = daysOf(home, today);
  return (
    <Rows label={LABEL}>
      {cost.sales === null && (
        <Row href={`${href}/vendas`} end={<StatusBadge status="missing" />}>
          <RowTitle
            title={`Type the sales from ${salesDays(cost.period, today)}`}
            line="To see the food cost"
          />
        </Row>
      )}
      {crossing && (
        <Row href={href} end={<StatusBadge status="simulated" />}>
          <RowTitle
            title="Add a transfer between kitchen and bar"
            line={crossingPhrase(crossing)}
          />
        </Row>
      )}
      {!cost.isConfirmed && (
        <Row href={href} end={<StatusBadge status="simulated" />}>
          <RowTitle
            title={`Is everything from ${from} to ${to} added?`}
            line={OUTFLOWS}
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
        What weighed most
      </h2>
      <DataTable
        label="Ingredients that weighed most"
        meaning={topMeaning(from, to)}
        columns={[
          { key: "name", label: "Ingredient" },
          { key: "group", label: "Group" },
          { key: "consumed", label: "Used", numeric: true },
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
        empty="No ingredient with a value was used in this period."
      />
      {noValue > 0 && (
        <TextLink href={`/empresa/${companyId}/custo/${home.countId}`}>
          {noValueLine(noValue)}
        </TextLink>
      )}
    </section>
  );
}
