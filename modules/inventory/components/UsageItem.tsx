"use client";

// The sum of one item: what there was, what came in, what is left and what
// went out. Each number opens the place where it is corrected.
import { Suspense, use } from "react";
import type { Back } from "@/components/ui/BackHeader";
import { NumberCard } from "@/components/ui/NumberCard";
import { Row, Rows, RowAnswer, RowTitle } from "@/components/ui/Rows";
import { StatusLine } from "@/components/ui/StatusLine";
import { Frame } from "@/modules/items/components/Frame";
import { toFraction } from "@/modules/items/fraction";
import { formatAmount } from "@/modules/items/text";
import { costPhrase } from "@/modules/purchases/text";
import type { ItemUsage, StockUsage, StockValue } from "../types.ts";
import {
  comparePhrase,
  isTooMuch,
  missingPhrase,
  signedMoney,
  usedPhrase,
} from "../usage.ts";
import { whyPhrase } from "../value.ts";
import { NO_USAGE_NOW, periodOf } from "./UsageList.tsx";

type Props = {
  value: StockValue;
  itemId: string;
  // "/empresa/…"
  base: string;
  dayOf: (date: string) => string;
  back: Back;
  // Corrects the count that ends the period. null: the item is not in it.
  onCount: (() => void) | null;
  // Where the costs are updated.
  onUpdate: () => void;
};

export function UsageItem(props: Props) {
  return (
    <Suspense
      key={props.value.id}
      fallback={
        <Frame title="What was used" back={props.back} screen="saiu insumo">
          <p role="status" className="text-muted">
            Calculating…
          </p>
        </Frame>
      }
    >
      <Sum {...props} />
    </Suspense>
  );
}

function Sum({ value, itemId, back, ...props }: Props) {
  const usage = use(value.usage);
  const one =
    usage && usage !== "none"
      ? usage.items.find((other) => other.itemId === itemId)
      : undefined;
  return (
    <Frame
      title={one?.name ?? "What was used"}
      back={back}
      screen={`saiu ${itemId}`}
      question={false}
    >
      {usage && usage !== "none" && one ? (
        <Numbers {...props} usage={usage} one={one} />
      ) : (
        <StatusLine tone="danger">{NO_USAGE_NOW}</StatusLine>
      )}
    </Frame>
  );
}

function Numbers({
  usage,
  one,
  base,
  dayOf,
  onCount,
  onUpdate,
}: Omit<Props, "value" | "itemId" | "back"> & {
  usage: StockUsage;
  one: ItemUsage;
}) {
  const [from, to] = [dayOf(usage.from.date), dayOf(usage.to)];
  const { why, unit } = one;
  const isMade = one.kind === "prepared";
  const itemPath = `${base}/insumos/${one.itemId}`;
  const isOwn = why?.item.id === one.itemId;
  const isOfCount =
    why?.reason === "not_counted" || why?.reason === "count_size";
  const amount = (quantity: string | null) =>
    quantity === null ? null : formatAmount(toFraction(quantity)!, unit);
  const uncounted =
    why?.reason === "count_size"
      ? "Missing: the quantity. Tap to see."
      : "Not counted. Tap to count.";
  const compared = comparePhrase(one, periodOf(usage, dayOf));

  return (
    <>
      <Result one={one} from={from} to={to} />
      {compared && <p>{compared}</p>}
      {isMade && (
        <p className="text-muted">
          What is made in-house is not written down, so this number is only how
          much the stock changed. What went into it is already in the
          ingredients.
        </p>
      )}
      <Rows label="The numbers">
        <Row href={`${base}/estoque/${usage.from.id}?passo=item-${one.itemId}`}>
          <RowAnswer
            label={`Stock on ${from}`}
            answer={amount(one.opening) ?? uncounted}
          />
        </Row>
        {!isMade && (
          <Row
            href={
              one.bought === null && isOwn && why?.path
                ? why.path
                : one.bought === null
                  ? itemPath
                  : `${base}/compras/lancar`
            }
          >
            <RowTitle
              title={`Purchases: ${amount(one.bought) ?? "not known"}`}
              line={
                one.bought === null
                  ? isOwn && why
                    ? whyPhrase({ itemId: one.itemId, status: "missing" }, why)
                    : "Missing: the size of a purchase."
                  : "Is an invoice missing? Tap to add."
              }
            />
          </Row>
        )}
        <Row {...(onCount ? { onClick: onCount } : { href: itemPath })}>
          <RowAnswer
            label={`Stock on ${to}`}
            answer={
              amount(one.closing) ??
              (onCount ? uncounted : "Not in this count.")
            }
          />
        </Row>
      </Rows>
      {why && !isOfCount && why.reason !== "purchase_size" && (
        <Reason {...{ one, why, isOwn, itemPath, onUpdate }} />
      )}
    </>
  );
}

function Result({
  one,
  from,
  to,
}: {
  one: ItemUsage;
  from: string;
  to: string;
}) {
  const label = isTooMuch(one)
    ? "The numbers do not add up"
    : one.kind === "prepared"
      ? "How much the stock changed"
      : "Used";
  const used = usedPhrase(one);
  if (used === null)
    return (
      <NumberCard
        label={label}
        status="missing"
        value={null}
        meaning={missingPhrase(one, { from, to })}
      />
    );
  const { status } = one;
  const cost =
    one.unitCost === null || one.value === null
      ? "Missing: the cost, so its value is not known."
      : `Worth ${signedMoney(one.value)}, at ${costPhrase(toFraction(one.unitCost)!, one.unit)}.`;
  const meaning = `From ${from} to ${to}. ${cost}`;
  // The quantity is there, and only the money is not.
  if (status === "missing")
    return (
      <NumberCard
        label={label}
        status="simulated"
        value={used}
        meaning={`From ${from} to ${to}.`}
        reason="the cost is missing, so its value is not known."
      />
    );
  return status === "simulated" ? (
    <NumberCard
      {...{ label, status, meaning }}
      value={used}
      reason={
        isTooMuch(one)
          ? "an invoice is missing, or a count is wrong. Check the three numbers."
          : "one of the numbers is not certain. See the reason below."
      }
    />
  ) : (
    <NumberCard {...{ label, status, meaning }} value={used} />
  );
}

function Reason({
  one,
  why,
  isOwn,
  itemPath,
  onUpdate,
}: {
  one: ItemUsage;
  why: NonNullable<ItemUsage["why"]>;
  isOwn: boolean;
  itemPath: string;
  onUpdate: () => void;
}) {
  // Already said in the card.
  if (isOwn && why.reason === "more_than_bought" && isTooMuch(one)) return null;
  // It was too much when the cost was stored, and the numbers add up now.
  const isOld = isOwn && why.reason === "more_than_bought";
  const line = isOld
    ? "The cost is from before an invoice or a correction went in. Tap to see the notice and update."
    : isOwn && why.reason === "guess"
      ? "One of the quantities, or the cost, uses a guess. Tap to see."
      : // The title already says that it is an estimate.
        whyPhrase({ itemId: one.itemId, status: "missing" }, why);
  return (
    <Rows label="The reason">
      <Row
        {...(isOld ? { onClick: onUpdate } : { href: why.path ?? itemPath })}
      >
        <RowTitle
          title={
            one.status === "missing"
              ? "Missing: the cost"
              : "Why it is estimated"
          }
          line={line}
        />
      </Row>
    </Rows>
  );
}
