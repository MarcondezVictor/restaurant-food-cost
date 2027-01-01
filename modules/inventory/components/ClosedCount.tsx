"use client";

// A closed count, as a desktop page (issue 105): what it is worth, what is
// missing, and one row per item with what there was of it in all of its
// places and what it is worth; a tap on an item corrects it. Also one that
// was cancelled, with no value.
import { Button } from "@/components/ui/Button";
import { Page } from "@/components/ui/Page";
import { Row, Rows, RowTitle } from "@/components/ui/Rows";
import { formatDay } from "@/modules/purchases/text";
import type { Entry, Group } from "../counting.ts";
import { countedItems, missingIn } from "../counting.ts";
import { outdatedPackages } from "../rules.ts";
import {
  correctionPhrase,
  resultLine,
  unknownIn,
  unknownSize,
} from "../text.ts";
import type { CountData, StockValue } from "../types.ts";
import { CountTable } from "./CountTable.tsx";

export function ClosedCount({
  data: { count, totals },
  groups,
  value,
  today,
  userId,
  listPath,
  nameOf,
  onCount,
  onItem,
  onChangeDay,
  onCancel,
  onRestore,
  children,
}: {
  data: CountData;
  groups: readonly Group[];
  // null: cancelled, it has no value.
  value: StockValue | null;
  today: string;
  userId: string;
  listPath: string;
  nameOf: (placeId: string | null) => string;
  onCount: (entry: Entry) => void;
  // It is in more than one place: which one to correct.
  onItem: (itemId: string) => void;
  onChangeDay: () => void;
  onCancel: () => Promise<unknown>;
  onRestore: () => Promise<unknown>;
  children?: React.ReactNode;
}) {
  const missing = missingIn(groups);
  const missingItems = new Set(missing.map((one) => one.item.id)).size;
  const counted = countedItems(groups);
  const hasPlaces = groups.some((one) => one.placeId !== null);
  // What changed in each place after it closed.
  const historyOf = (entries: readonly Entry[]) =>
    entries.flatMap((one) => {
      const said =
        one.line && correctionPhrase(one.line, one.item, { today, userId });
      return said
        ? [
            <span
              key={one.placeId}
              className="block text-caption font-normal text-muted"
            >
              {hasPlaces ? `${nameOf(one.placeId)}: ${said}` : said}
            </span>,
          ]
        : [];
    });

  return (
    <Page
      tag={
        count.cancelled
          ? "Cancelled"
          : count.finishedOn
            ? `Closed on ${formatDay(count.finishedOn, today)}`
            : "Closed"
      }
      title={`Count of ${formatDay(count.date, today)}`}
      meaning={
        count.cancelled
          ? "This count is cancelled. It does not count for the food cost."
          : `${resultLine({ notCounted: missingItems })}. It is the stock at the end of that day.`
      }
      back={{ label: "Stock", href: listPath }}
      screen="contagem"
      actions={
        count.cancelled && (
          <Button loadingLabel="Bringing back…" onClick={onRestore}>
            Bring back
          </Button>
        )
      }
    >
      {children}
      {missing.length > 0 && (
        <Rows label="Not counted">
          {missing.map((one) => (
            <Row
              key={`${one.item.id} ${one.placeId}`}
              onClick={() => onCount(one)}
            >
              <RowTitle
                title={one.item.name}
                line={
                  <>
                    {`Not counted${hasPlaces ? ` · ${nameOf(one.placeId)}` : ""}`}
                    {historyOf([one])}
                  </>
                }
              />
            </Row>
          ))}
        </Rows>
      )}
      {counted.length > 0 && (
        <CountTable
          rows={counted}
          hasPlaces={hasPlaces}
          nameOf={nameOf}
          totals={totals}
          value={count.cancelled ? null : value}
          meaning={
            value && !count.cancelled
              ? "The value of each ingredient is what was counted times the average cost of the purchases up to that day; under the value, the average cost per kg, l or unit. Tap an ingredient to correct what was counted."
              : "What was counted of each ingredient, adding up the places."
          }
          noteOf={({ item, entries }) => {
            const answered = entries.filter((one) => one.answer);
            const unknown = answered
              .map((one) => unknownIn(one.answer!, item.packages))
              .find(Boolean);
            const isOutdated = answered.some(
              (one) =>
                one.line &&
                outdatedPackages(one.line.amounts, item.packages).length > 0,
            );
            return (
              <>
                {historyOf(entries)}
                {unknown && (
                  <span className="block text-caption font-normal text-simulated">
                    {unknownSize(unknown.name)} Tap to answer.
                  </span>
                )}
                {isOutdated && (
                  <span className="block text-caption font-normal text-simulated">
                    The package changed later. Tap to see.
                  </span>
                )}
              </>
            );
          }}
          onOpen={({ item, entries }) =>
            entries.length === 1 ? onCount(entries[0]) : onItem(item.id)
          }
        />
      )}
      {!count.cancelled && (
        <div className="flex flex-wrap justify-between gap-x-4">
          <Button variant="link" onClick={onChangeDay}>
            Change the day
          </Button>
          <Button
            variant="dangerLink"
            loadingLabel="Cancelling…"
            onClick={onCancel}
          >
            Cancel count
          </Button>
        </div>
      )}
    </Page>
  );
}
