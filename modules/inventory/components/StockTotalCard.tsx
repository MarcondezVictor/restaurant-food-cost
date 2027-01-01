"use client";

// What a closed count is worth, above what was counted, with what changed after
// it closed. It comes after the count is already on the screen, all at once, in
// a space of about its own size.
import { Suspense, use } from "react";
import { Button } from "@/components/ui/Button";
import { NumberCard } from "@/components/ui/NumberCard";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { StatusLine } from "@/components/ui/StatusLine";
import { formatMoney } from "@/modules/purchases/text";
import type { StockValue } from "../types.ts";
import {
  closingPhrase,
  estimatedPhrase,
  groupName,
  inOrder,
  partialPhrase,
} from "../value.ts";
import { CostNotices, type CostProps } from "./CostNotices.tsx";

export const NO_VALUE_NOW =
  "Could not work out the stock value now. Refresh the page to try again.";

type Props = CostProps & {
  value: StockValue;
  // "30 Nov"
  day: string;
  // What each item is worth.
  onOpen: () => void;
};

export function StockTotalCard(props: Props) {
  return (
    <Suspense
      key={props.value.id}
      fallback={
        <section className="flex min-h-80 flex-col gap-2 rounded-card border border-border bg-surface p-4">
          <h2 className="font-semibold">Stock value</h2>
          <p role="status" className="text-muted">
            Calculating…
          </p>
        </section>
      }
    >
      <Card {...props} />
    </Suspense>
  );
}

function Card({ value, day, onOpen, ...costs }: Props) {
  const total = use(value.total);
  const changes = use(value.changes);
  const before = use(value.before);
  if (!total) return <StatusLine tone="danger">{NO_VALUE_NOW}</StatusLine>;
  const card = {
    label: "Stock value",
    meaning: `The cost of what was in the house at the end of ${day}.`,
  };
  const { status } = total;
  const closing = closingPhrase(total);
  return (
    <div className="flex flex-col gap-2">
      <CostNotices now={total} changes={changes} before={before} {...costs} />
      {total.value === null || status === "missing" ? (
        <NumberCard
          {...card}
          status="missing"
          value={null}
          meaning={partialPhrase(total)}
        />
      ) : status === "simulated" ? (
        <NumberCard
          {...card}
          status={status}
          value={formatMoney(total.value)}
          reason={estimatedPhrase(total.estimated)}
        />
      ) : (
        <NumberCard
          {...card}
          status={status}
          value={formatMoney(total.value)}
        />
      )}
      {closing && <p className="text-muted">{closing}</p>}
      <ul
        aria-label="Value by group"
        className="flex flex-col divide-y divide-border rounded-card border border-border bg-surface"
      >
        {inOrder(total.groups).map((one) => (
          <li
            key={one.group}
            className="flex min-h-tap flex-wrap items-center justify-between gap-x-3 px-4 py-1.5"
          >
            <span>{groupName(one.group)}</span>
            <span className="flex items-center gap-2">
              {(one.status === "simulated" || one.status === "missing") && (
                <StatusBadge status={one.status} />
              )}
              {one.value !== null && formatMoney(one.value)}
            </span>
          </li>
        ))}
      </ul>
      <Button variant="secondary" onClick={onOpen}>
        See by ingredient
      </Button>
    </div>
  );
}
