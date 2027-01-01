"use client";

// The food cost between two closed counts: the sum, what was not sold, and what
// is still to answer, each with the tap that answers it.
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, use, useState } from "react";
import type { Back } from "@/components/ui/BackHeader";
import { Button, ButtonLink } from "@/components/ui/Button";
import { NumberCard } from "@/components/ui/NumberCard";
import { Row, Rows, RowTitle } from "@/components/ui/Rows";
import { Segmented } from "@/components/ui/Segmented";
import { useToast } from "@/components/ui/Toast";
import { answerNone, undoCorrection } from "@/modules/inventory/actions";
import {
  CostNotices,
  type CostProps,
} from "@/modules/inventory/components/CostNotices";
import {
  OFFLINE,
  useChange,
  useCosts,
} from "@/modules/inventory/components/useChange";
import type { CorrectionResult, CostState } from "@/modules/inventory/types";
import { daysBetween, daysCount, signedMoney } from "@/modules/inventory/usage";
import { Frame } from "@/modules/items/components/Frame";
import { OptionButtons } from "@/modules/items/components/questions";
import { lowerFirst } from "@/modules/items/text";
import { formatDay } from "@/modules/purchases/text";
import { percentGap } from "../rules.ts";
import {
  amountQuestion,
  CMV,
  crossingPhrase,
  formatPercent,
  dayOfSide,
  gapPhrase,
  isOf,
  isTooMuch,
  maybePhrase,
  missingPhrase,
  NO_LINE,
  NOT_THE_LIST,
  notItemsPhrase,
  outflowsCount,
  percentGapPhrase,
  salesLine,
  salesMeaning,
  soldMeaning,
  soldReason,
  VIEWS,
  type View,
} from "../text.ts";
import type { CostItem, FoodCost, GroupCost, Side } from "../types.ts";
import { OutflowList } from "./OutflowList.tsx";
import { Sum } from "./Sum.tsx";
import { useEntries } from "./useEntries.ts";

const CARD =
  "flex flex-col gap-3 rounded-card border border-simulated bg-surface p-4";
const ENTRIES_STEP = "lancamentos";
const NO_LINE_STEP = /^(tinha|ficou)-([0-9a-f-]{36})$/;
// Before "See all".
const FIRST = 8;

type Props = {
  companyId: string;
  countId: string;
  today: string;
  cost: FoodCost;
};

const open = (step: string) =>
  window.history.pushState(null, "", `?passo=${step}`);
const close = () =>
  window.history.replaceState(null, "", window.location.pathname);

export function CostScreen(props: Props) {
  const { companyId, countId, today, cost } = props;
  const wanted = useSearchParams().get("passo") ?? "";
  const back: Back = { label: "Back", onClick: close };
  const [, step, itemId] = NO_LINE_STEP.exec(wanted) ?? [];
  const asked = cost.items.find((one) => one.itemId === itemId);
  if (asked)
    return (
      <NoLine
        {...props}
        item={asked}
        side={step === NO_LINE.opening.step ? "opening" : "closing"}
        back={back}
      />
    );
  if (wanted === ENTRIES_STEP)
    return (
      <Frame
        title="What was added"
        back={back}
        screen="lancamentos"
        question={false}
      >
        {cost.outflows.length === 0 ? (
          <p className="text-muted">Nothing was added in this period.</p>
        ) : (
          <OutflowList
            companyId={companyId}
            outflows={cost.outflows}
            today={today}
            isClosed
          />
        )}
        <ButtonLink
          variant="secondary"
          href={`/empresa/${companyId}/custo/lancar?de=${countId}`}
        >
          Add
        </ButtonLink>
      </Frame>
    );
  return <Result {...props} />;
}

// ---------------------------------------------------------------------------
// The result
// ---------------------------------------------------------------------------

function Result({ companyId, countId, today, cost }: Props) {
  const storeCosts = useCosts(companyId);
  const [picked, setView] = useState<View>("total");
  const { period, groups } = cost;
  const [from, to] = [period.opening, period.closing].map((day) =>
    formatDay(day, today),
  );
  // With a single group and nothing outside of it, it is the total.
  const views = (["total", "food", "beverage"] as const).filter(
    (one) => one === "total" || groups[one],
  );
  const hasViews = views.length > 2 || (views.length > 1 && cost.noGroup);
  const view = hasViews && views.includes(picked) ? picked : "total";
  const one = view === "total" ? cost.total : groups[view]!;
  const base = `/empresa/${companyId}`;
  const outflows = cost.outflows.filter((other) => isOf(view, other));
  const items = cost.items.filter(
    (other) =>
      view === "total" || other.group === view || other.gap.kind === "no_group",
  );
  const missing = items.filter((other) => other.isMissing);
  const uncertain = items.filter((other) => !other.isMissing);
  const card = { label: "Cost of sales" };
  const notItems = notItemsPhrase(cost.notItems);

  return (
    <Frame
      title="Food cost"
      back={{ label: "Count", href: `${base}/estoque/${countId}` }}
      screen="custo"
      question={false}
    >
      <Suspense fallback={null} key={cost.costs.id}>
        <Notices
          costs={cost.costs}
          dayOf={(day) => formatDay(day, today)}
          listPath={`${base}/estoque`}
          onUpdate={() => storeCosts({ countId })}
        />
      </Suspense>
      <p>
        From {from} to {to} ·{" "}
        {daysCount(daysBetween(period.opening, period.closing))}
      </p>
      {hasViews && (
        <div className="flex">
          <Segmented
            label="Of what"
            name="view"
            options={views.map((value) => ({
              value,
              label: VIEWS[value].label,
            }))}
            value={view}
            onChange={(value) => setView(value as View)}
          />
        </div>
      )}
      <Sum {...{ cost: one, view, from, to }} />
      {one.sold === null || one.soldStatus === "missing" ? (
        <NumberCard
          {...card}
          status="missing"
          value={null}
          meaning={missingPhrase(one)}
        />
      ) : one.soldStatus === "simulated" ? (
        <NumberCard
          {...card}
          status="simulated"
          value={signedMoney(one.sold)}
          meaning={soldMeaning(view, from, to)}
          reason={soldReason(cost, view)}
        />
      ) : (
        <NumberCard
          {...card}
          status={one.soldStatus}
          value={signedMoney(one.sold)}
          meaning={soldMeaning(view, from, to)}
        />
      )}
      <PercentCard {...{ cost, view, one }} />
      <Rows label="Sales of the period">
        <Row href={`${base}/custo/${countId}/vendas`}>
          <RowTitle title="Sales of the period" line={salesLine(cost.sales)} />
        </Row>
      </Rows>
      <Gaps
        title="Missing for the numbers to add up"
        items={missing}
        {...{ base, countId, cost, today }}
      />
      {cost.crossings
        .filter((other) => other.isCertain)
        .map((other) => (
          <section key={`${other.itemId} ${other.kind}`} className={CARD}>
            <p>
              {crossingPhrase(other)}{" "}
              <strong>{amountQuestion(other.kind, other.name)}</strong>
            </p>
            <ButtonLink
              variant="secondary"
              href={`${base}/custo/lancar?de=${countId}&tipo=${other.kind}&como=item&insumo=${other.itemId}`}
            >
              Add {lowerFirst(other.name)}
            </ButtonLink>
          </section>
        ))}
      <PeriodQuestion {...{ companyId, countId, cost }} />
      {outflows.length > 0 && (
        <Rows label="Entries">
          <Row onClick={() => open(ENTRIES_STEP)}>
            <RowTitle
              title={
                isTooMuch(cost, view)
                  ? "Check the entries"
                  : "See what was added"
              }
              line={outflowsCount(cost.outflows.length)}
            />
          </Row>
        </Rows>
      )}
      <Gaps
        title="What is not certain"
        items={uncertain}
        {...{ base, countId, cost, today }}
      />
      <div className="flex flex-col gap-2 text-caption text-muted">
        {notItems && <p>{notItems}</p>}
        <p>{NOT_THE_LIST}</p>
      </div>
    </Frame>
  );
}

// The food cost as a percentage of the sales (issue 113), or what is missing for
// it.
function PercentCard({
  cost,
  view,
  one,
}: {
  cost: FoodCost;
  view: View;
  one: GroupCost;
}) {
  const gap = percentGap(one, cost.sales, view);
  if (gap !== null || one.percent === null || one.sales === null)
    return (
      <NumberCard
        label={CMV}
        status="missing"
        value={null}
        meaning={percentGapPhrase(
          gap ?? "no_sold",
          view,
          !!cost.groups.food && !!cost.groups.beverage,
        )}
      />
    );
  const card = {
    label: CMV,
    value: formatPercent(one.percent),
    meaning: salesMeaning(view, one.sales),
  };
  return one.percentStatus === "simulated" ? (
    <NumberCard {...card} status="simulated" reason={soldReason(cost, view)} />
  ) : one.percentStatus === "missing" ? (
    <NumberCard {...card} status="missing" value={null} />
  ) : (
    <NumberCard {...card} status={one.percentStatus} />
  );
}

// The same notice and the same tap as on the count.
function Notices({ costs, ...props }: CostProps & { costs: CostState }) {
  const total = use(costs.total);
  const changes = use(costs.changes);
  const before = use(costs.before);
  return (
    total && <CostNotices now={total} {...{ changes, before }} {...props} />
  );
}

// ---------------------------------------------------------------------------
// If everything was entered
// ---------------------------------------------------------------------------

function PeriodQuestion({
  companyId,
  countId,
  cost,
}: Pick<Props, "companyId" | "countId" | "cost">) {
  const { confirm, askAgain } = useEntries(companyId);
  const enter = `/empresa/${companyId}/custo/lancar?de=${countId}`;
  const hasEntries = cost.outflows.length > 0;
  if (cost.isConfirmed)
    return (
      <section className="flex flex-col rounded-card border border-border bg-surface px-4 py-3">
        <p>
          {hasEntries
            ? "Everything for this period is added."
            : "There were no staff meals, comps or transfers in this period."}
        </p>
        <div className="flex flex-wrap gap-x-4">
          <ButtonLink variant="link" href={enter}>
            {hasEntries ? "Add another" : "Add"}
          </ButtonLink>
          <Button
            variant="link"
            loadingLabel="Going back…"
            onClick={() => askAgain(countId)}
          >
            Change the answer
          </Button>
        </div>
      </section>
    );
  const maybe = cost.crossings.filter((one) => !one.isCertain);
  return (
    <section className={CARD}>
      <p>
        {hasEntries ? (
          <strong>Is everything for this period added?</strong>
        ) : (
          <>
            <strong>
              No staff meals, comps or transfers between kitchen and bar were
              added.
            </strong>{" "}
            If there were any, the cost is higher than it really was.
          </>
        )}
      </p>
      {maybe.map((one) => (
        <p key={`${one.itemId} ${one.kind}`} className="text-muted">
          {maybePhrase(one)}
        </p>
      ))}
      <ButtonLink variant="secondary" href={enter}>
        {hasEntries ? "Add another" : "Add"}
      </ButtonLink>
      <Button variant="secondary" onClick={() => confirm(countId)}>
        {hasEntries ? "That is all" : "There was nothing"}
      </Button>
    </section>
  );
}

// ---------------------------------------------------------------------------
// What is missing or uncertain
// ---------------------------------------------------------------------------

function Gaps({
  title,
  items,
  base,
  countId,
  cost,
  today,
}: {
  title: string;
  items: readonly CostItem[];
  base: string;
  countId: string;
  cost: FoodCost;
  today: string;
}) {
  const [isOpen, setOpen] = useState(false);
  if (items.length === 0) return null;
  const { period } = cost;
  const shown = isOpen ? items : items.slice(0, FIRST);
  const targetOf = ({ itemId, gap }: CostItem) => {
    const item = `${base}/insumos/${itemId}`;
    switch (gap.kind) {
      case "no_line":
        return {
          onClick: () => open(`${NO_LINE[gap.side].step}-${itemId}`),
        };
      case "count":
        return {
          href: countPath({ base, countId, cost, itemId, side: gap.side }),
        };
      case "no_group":
        return { href: `${item}?passo=grupo` };
      case "why":
        return {
          href:
            gap.why?.path ??
            (gap.why?.ofCount
              ? countPath({ base, countId, cost, itemId, side: "closing" })
              : item),
        };
    }
  };
  return (
    <section className="flex flex-col gap-2">
      <h2 className="font-semibold">{title}</h2>
      <Rows label={title}>
        {shown.map((one) => (
          <Row key={one.itemId} {...targetOf(one)}>
            <RowTitle title={one.name} line={gapPhrase(one, period, today)} />
          </Row>
        ))}
      </Rows>
      {shown.length < items.length && (
        <div>
          <Button variant="link" onClick={() => setOpen(true)}>
            See all ({items.length})
          </Button>
        </div>
      )}
    </section>
  );
}

// The answer of one item in one of the two counts, which comes back here.
const countPath = ({
  base,
  countId,
  cost,
  itemId,
  side,
}: {
  base: string;
  countId: string;
  cost: FoodCost;
  itemId: string;
  side: Side;
}) =>
  `${base}/estoque/${side === "opening" ? cost.period.openingId : countId}?passo=item-${itemId}&de=custo-${countId}`;

// ---------------------------------------------------------------------------
// "Was there any garlic on that day?"
// ---------------------------------------------------------------------------

function NoLine({
  companyId,
  countId,
  today,
  cost,
  item,
  side,
  back,
}: Props & { item: CostItem; side: Side; back: Back }) {
  const router = useRouter();
  const toast = useToast();
  const change = useChange();
  const [busy, setBusy] = useState(false);
  const text = NO_LINE[side];
  const day = formatDay(dayOfSide(cost.period, side), today);
  const base = `/empresa/${companyId}`;
  const asked = side === "opening" ? cost.period.openingId : countId;

  async function none() {
    if (busy) return;
    setBusy(true);
    const result = await answerNone({
      companyId,
      countId: asked,
      itemId: item.itemId,
    }).catch((): CorrectionResult => ({ status: "error", message: OFFLINE }));
    setBusy(false);
    if (result.status === "error")
      return toast({ tone: "danger", message: result.message });
    const { lineId, message } = result;
    toast({
      message,
      undo: () =>
        void change(() =>
          undoCorrection({ companyId, countId: asked, lineId }),
        ),
    });
    close();
  }

  return (
    <Frame
      title={text.ask(lowerFirst(item.name), day)}
      back={back}
      screen={`${text.step} ${item.itemId}`}
    >
      <p>
        {item.name} was not in the count of {day}: {text.why}.
      </p>
      <OptionButtons
        options={[
          { label: text.no, picked: false, pick: () => void none() },
          {
            label: text.yes,
            line: "You count how much on the next screen.",
            picked: false,
            pick: () =>
              router.push(
                countPath({ base, countId, cost, itemId: item.itemId, side }),
              ),
          },
        ]}
      />
      {busy && (
        <p role="status" className="text-muted">
          Saving…
        </p>
      )}
    </Frame>
  );
}
