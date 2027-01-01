"use client";

// What each item of a closed count is worth. What has no value or is an
// estimate comes first and says why, and a tap goes to where that is solved:
// in the count, or on the screen of the item, the recipe or the invoice.
import { Suspense, use } from "react";
import type { Back } from "@/components/ui/BackHeader";
import { Row, Rows, RowTitle } from "@/components/ui/Rows";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { StatusLine } from "@/components/ui/StatusLine";
import { Frame } from "@/modules/items/components/Frame";
import type { LinkedItem } from "@/modules/items/types";
import { formatMoney, listOf } from "@/modules/purchases/text";
import type { Entry, Group } from "../counting.ts";
import { unknownIn, unknownSize } from "../text.ts";
import type { ItemChange, ItemValue, StockValue } from "../types.ts";
import {
  byWeight,
  changePhrase,
  needsGroup,
  ranOut,
  recipePhrase,
  valueLine,
  whyPhrase,
} from "../value.ts";
import { CostNotices, type CostProps } from "./CostNotices.tsx";
import { NO_VALUE_NOW } from "./StockTotalCard.tsx";

type Props = CostProps & {
  value: StockValue;
  items: readonly LinkedItem[];
  groups: readonly Group[];
  nameOf: (placeId: string | null) => string;
  itemsPath: string;
  onCount: (entry: Entry) => void;
  // It is in more than one place: which one to correct.
  onItem: (itemId: string) => void;
  // Its recipe changed after the count closed.
  onRecipe: (itemId: string) => void;
};

export function StockValues({ back, ...props }: Props & { back: Back }) {
  return (
    <Frame
      title="Value by ingredient"
      back={back}
      screen="valor"
      question={false}
    >
      <Suspense
        key={props.value.id}
        fallback={
          <p role="status" className="text-muted">
            Calculating…
          </p>
        }
      >
        <List {...props} />
      </Suspense>
    </Frame>
  );
}

function List({ value, items, dayOf, listPath, onUpdate, ...row }: Props) {
  const values = use(value.items);
  const total = use(value.total);
  const changes = use(value.changes);
  const before = use(value.before);
  if (!values || !total)
    return <StatusLine tone="danger">{NO_VALUE_NOW}</StatusLine>;
  const byId = new Map(items.map((one) => [one.id, one]));
  const changeOf = new Map(changes?.items.map((one) => [one.itemId, one]));
  return (
    <>
      <CostNotices
        now={total}
        {...{ changes, before, dayOf, listPath, onUpdate }}
      />
      <p className="text-muted">
        First what has no value or is estimated. Then from the most expensive to
        the cheapest.
      </p>
      <Rows label="Value by ingredient">
        {byWeight(values).map((one) => {
          const item = byId.get(one.itemId);
          return (
            item && (
              <ValueRow
                key={item.id}
                {...row}
                one={one}
                item={item}
                change={changeOf.get(item.id)}
              />
            )
          );
        })}
      </Rows>
    </>
  );
}

function ValueRow({
  one,
  item,
  change,
  groups,
  nameOf,
  itemsPath,
  onCount,
  onItem,
  onRecipe,
}: Omit<Props, "value" | "items" | keyof CostProps> & {
  one: ItemValue;
  item: LinkedItem;
  change: ItemChange | undefined;
}) {
  const isInCount = Boolean(one.why?.ofCount);
  // Nothing about its cost matters before it is counted.
  const isUncounted = isInCount && one.value === null;
  const isChanged = Boolean(change?.isChanged) && !isUncounted;
  const recipe =
    isChanged || isUncounted || ranOut(one) ? null : (change?.today ?? null);
  // The reason of a cost is the one of today: an invoice that arrived is not
  // asked for again.
  const why =
    change && !ranOut(one) && (isChanged || !isInCount) ? change.why : one.why;
  const path = `${itemsPath}/${item.id}`;
  const entries = groups.flatMap((group) =>
    group.entries.filter((entry) => entry.item.id === item.id),
  );
  const missing = entries.filter((entry) => !entry.answer);

  // In the count: what was not counted, or the line to correct.
  const inCount = () => {
    const wanted = why?.reason === "not_counted" ? missing : entries;
    if (wanted.length === 1) onCount(wanted[0]);
    else onItem(item.id);
  };
  const unknown =
    why?.reason === "count_size"
      ? entries
          .map(
            (entry) => entry.answer && unknownIn(entry.answer, item.packages),
          )
          .find(Boolean)
      : null;
  const target = recipe
    ? { onClick: () => onRecipe(item.id) }
    : !why
      ? { href: needsGroup(one) ? `${path}?passo=grupo` : path }
      : why.path
        ? { href: why.path }
        : unknown
          ? { href: `${path}?passo=quanto-${unknown.id}` }
          : { onClick: inCount };

  const places =
    why?.reason === "not_counted" && missing.length < entries.length
      ? `Not counted in ${listOf(missing.map((entry) => nameOf(entry.placeId)))}. Tap to count.`
      : null;
  const reason = why
    ? (places ??
      (unknown
        ? `${unknownSize(unknown.name)} Tap to answer.`
        : whyPhrase(
            // "Changed…" already says when it is an estimate.
            isChanged ? { ...one, status: "missing" } : one,
            why,
          )))
    : needsGroup(one)
      ? "Missing: food or beverage. Tap to answer."
      : null;
  const line = valueLine(one, item.baseUnit);
  return (
    <Row
      {...target}
      end={
        one.value === null ? (
          <StatusBadge status="missing" />
        ) : (
          <span className="shrink-0 font-semibold">
            {formatMoney(one.value)}
          </span>
        )
      }
    >
      <RowTitle
        title={item.name}
        line={
          <>
            {line}
            {isChanged && (
              <span className="block text-simulated">
                {changePhrase(one, change!, item.baseUnit)}
              </span>
            )}
            {recipe ? (
              <span className="block text-simulated">
                The recipe changed after it closed.{" "}
                {recipePhrase(one, recipe, item.baseUnit)} Tap to see.
              </span>
            ) : (
              reason && <span className="block text-simulated">{reason}</span>
            )}
          </>
        }
      />
    </Row>
  );
}
