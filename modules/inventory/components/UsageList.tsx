"use client";

// What left the stock since the count before, from the most expensive to the
// cheapest. What does not add up comes first. A tap opens the sum of the item,
// where each number is corrected. Every item is already on the phone, so the
// search and the file for Excel need no internet.
import { Suspense, use, useState } from "react";
import type { Back } from "@/components/ui/BackHeader";
import { Button } from "@/components/ui/Button";
import { Row, Rows, RowTitle } from "@/components/ui/Rows";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { StatusLine } from "@/components/ui/StatusLine";
import { Frame } from "@/modules/items/components/Frame";
import { SearchField } from "@/modules/items/components/SearchField";
import { searchKey } from "@/modules/items/text";
import { itemsCount } from "../text.ts";
import type { ItemUsage, StockUsage, StockValue } from "../types.ts";
import {
  comparePhrase,
  daysBetween,
  daysCount,
  isTooMuch,
  missingPhrase,
  type Period,
  signedMoney,
  splitUsage,
  TOP,
  usageFile,
  usageFileName,
  usedPhrase,
} from "../usage.ts";
import { CostNotices, type CostProps } from "./CostNotices.tsx";

export const NO_USAGE_NOW =
  "Could not calculate what was used now. Refresh the page to try again.";

type Props = CostProps & {
  value: StockValue;
  onOpen: (itemId: string) => void;
};

export function UsageList({ back, ...props }: Props & { back: Back }) {
  return (
    <Frame
      title="What was used from stock"
      back={back}
      screen="saiu"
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

export const periodOf = (
  { from, to, before }: StockUsage,
  dayOf: (date: string) => string,
): Period => ({
  days: daysBetween(from.date, to),
  daysBefore: before === null ? null : daysBetween(before, from.date),
  before: before && dayOf(before),
});

function save(usage: StockUsage) {
  const url = URL.createObjectURL(
    new Blob([usageFile(usage)], { type: "text/csv;charset=utf-8" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = usageFileName(usage);
  link.click();
  // After the browser took it.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

function List({ value, dayOf, listPath, onUpdate, onOpen }: Props) {
  const usage = use(value.usage);
  const total = use(value.total);
  const changes = use(value.changes);
  const before = use(value.before);
  const [search, setSearch] = useState("");
  const [isMissingOpen, setMissingOpen] = useState(false);
  if (!usage) return <StatusLine tone="danger">{NO_USAGE_NOW}</StatusLine>;
  if (usage === "none")
    return (
      <p>
        This is the first count. What was used shows from the next one, when the
        two can be compared.
      </p>
    );

  const period = periodOf(usage, dayOf);
  const { check, known, missing } = splitUsage(usage.items);
  const [from, to] = [dayOf(usage.from.date), dayOf(usage.to)];
  const wanted = searchKey(search);
  const found =
    wanted === ""
      ? null
      : [...check, ...known, ...missing].filter((one) =>
          searchKey(one.name).includes(wanted),
        );
  const more = known.length - TOP;
  const list = (label: string, items: readonly ItemUsage[]) =>
    items.length > 0 && (
      <Rows label={label}>
        {items.map((one) => (
          <UsageRow
            key={one.itemId}
            {...{ one, period, from, to }}
            onOpen={() => onOpen(one.itemId)}
          />
        ))}
      </Rows>
    );

  return (
    <>
      {total && (
        <CostNotices
          now={total}
          {...{ changes, before, dayOf, listPath, onUpdate }}
        />
      )}
      <p>
        From {from} to {to} · {daysCount(period.days)}
        <span className="block text-caption text-muted">
          {period.before
            ? `Compared with ${period.before} to ${from} · ${daysCount(period.daysBefore!)}`
            : "It is the first period. The next one can be compared."}
        </span>
      </p>
      <SearchField value={search} onChange={setSearch} />
      {found ? (
        found.length === 0 ? (
          <p role="status" className="text-muted">
            No ingredient with this name.
          </p>
        ) : (
          list("Found", found)
        )
      ) : (
        <>
          {check.length > 0 && (
            <section className="flex flex-col gap-2">
              <h2 className="font-semibold">Check</h2>
              <p className="text-simulated">
                {itemsCount(check.length)} {check.length === 1 ? "has" : "have"}{" "}
                more in stock than possible. An invoice is missing, or a count
                is wrong.
              </p>
              {list("Check", check)}
            </section>
          )}
          {known.length > 0 && (
            <section className="flex flex-col gap-2">
              <h2 className="font-semibold">What cost most</h2>
              {list("What was used", known.slice(0, TOP))}
              {more > 0 && (
                <p className="text-muted">
                  {itemsCount(more)} more. Search by name.
                </p>
              )}
            </section>
          )}
          {missing.length > 0 && (
            <section className="flex flex-col gap-2">
              <p className="text-muted">
                {itemsCount(missing.length)} with no number:{" "}
                {missing.length === 1 ? "it was" : "they were"} not counted both
                times, or a size or a cost is missing.
              </p>
              {isMissingOpen ? (
                list("No number", missing)
              ) : (
                <div>
                  <Button variant="link" onClick={() => setMissingOpen(true)}>
                    See what is missing
                  </Button>
                </div>
              )}
            </section>
          )}
          {usage.items.length > 0 && (
            <Button variant="secondary" onClick={() => save(usage)}>
              Download for Excel
            </Button>
          )}
        </>
      )}
    </>
  );
}

function UsageRow({
  one,
  period,
  from,
  to,
  onOpen,
}: {
  one: ItemUsage;
  period: Period;
  from: string;
  to: string;
  onOpen: () => void;
}) {
  const used = usedPhrase(one);
  const compared = comparePhrase(one, period, true);
  const isMissing = one.used === null || one.value === null;
  return (
    <Row
      onClick={onOpen}
      end={
        <span className="flex shrink-0 flex-col items-end gap-1">
          {one.value !== null && (
            <span className="font-semibold">{signedMoney(one.value)}</span>
          )}
          {one.status !== "real" && <StatusBadge status={one.status} />}
        </span>
      }
    >
      <RowTitle
        title={one.name}
        line={
          <>
            {used && (
              <span
                className={`block ${isTooMuch(one) ? "text-simulated" : "text-fg"}`}
              >
                {used}
              </span>
            )}
            {isMissing && (
              <span className="block text-simulated">
                {missingPhrase(one, { from, to })}
              </span>
            )}
            {compared && <span className="block">{compared}</span>}
          </>
        }
      />
    </Row>
  );
}
