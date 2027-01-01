"use client";

// What was entered, newest first. An entry is never corrected: it is taken
// out, with undo, and entered again.
import { Button } from "@/components/ui/Button";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatDay, formatMoney } from "@/modules/purchases/text";
import { KIND_TEXT, outflowLine } from "../text.ts";
import type { Outflow } from "../types.ts";
import { useEntries } from "./useEntries.ts";

export function OutflowList({
  companyId,
  outflows,
  today,
  isClosed,
}: {
  companyId: string;
  outflows: readonly Outflow[];
  today: string;
  // A count closed the period, so every ingredient should have a cost.
  isClosed: boolean;
}) {
  const { takeOut } = useEntries(companyId);
  return (
    <ul
      aria-label="Entries"
      className="flex flex-col divide-y divide-border rounded-card border border-border bg-surface"
    >
      {outflows.map((one) => (
        <li
          key={one.id}
          className="flex items-center justify-between gap-3 px-4 py-2"
        >
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="font-semibold break-words">
              {KIND_TEXT[one.kind].label}
            </span>
            <span className="text-caption break-words text-muted">
              {formatDay(one.date, today)} · {outflowLine(one)}
            </span>
            {one.isTooMuch && (
              <span className="text-caption text-simulated">
                It is more than what was used from stock. Check it.
              </span>
            )}
            {isClosed && one.value === null && (
              <span className="text-caption text-simulated">
                Missing: the cost of this ingredient.
              </span>
            )}
          </div>
          <div className="flex shrink-0 flex-col items-end">
            {one.value !== null && (
              <span className="font-semibold">{formatMoney(one.value)}</span>
            )}
            {isClosed &&
              (one.status === "simulated" || one.status === "missing") && (
                <StatusBadge status={one.status} />
              )}
            <Button
              variant="dangerLink"
              loadingLabel="Removing…"
              onClick={() => takeOut(one.id)}
            >
              Remove
            </Button>
          </div>
        </li>
      ))}
    </ul>
  );
}
