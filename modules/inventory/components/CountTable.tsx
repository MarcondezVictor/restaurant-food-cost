"use client";

// What a count has of each item, one row per item in all of its places
// (issue 105): a table on the computer, the list of the phone below 1024 px,
// from one markup. Closed, it also says what each item is worth, at the
// average cost the count stored when it closed (#70), which is a line under
// the value: with the list beside it, a column of its own did not fit at
// 1280 px. Open or cancelled it has no value (askStockValue), so it has no
// money column.
import { Suspense, use } from "react";
import { DataTable, RowTarget, type Column } from "@/components/ui/DataTable";
import { weakestStatus } from "@/lib/data-status";
import { toFraction } from "@/modules/items/fraction";
import { formatAmount } from "@/modules/items/text";
import { costPer, formatMoney } from "@/modules/purchases/text";
import type { CountedItem } from "../counting.ts";
import { answerText } from "../text.ts";
import type { CountData, ItemValue, StockValue } from "../types.ts";

type Key = "item" | "counted" | "value";

type Props = {
  rows: readonly CountedItem[];
  hasPlaces: boolean;
  nameOf: (placeId: string | null) => string;
  // Of a closed count, from the database: they win over what the screen adds.
  totals?: CountData["totals"];
  // What each item is worth. null: open or cancelled.
  value: StockValue | null;
  meaning: string;
  // What else the name of an item says, under it.
  noteOf?: (row: CountedItem) => React.ReactNode;
  // A tap on a row. None: the rows open nothing.
  onOpen?: (row: CountedItem) => void;
};

// undefined: still calculating. null: it could not be calculated now.
type Values = readonly ItemValue[] | null | undefined;

export function CountTable(props: Props) {
  if (!props.value) return <Table {...props} money={false} />;
  return (
    <Suspense
      key={props.value.id}
      fallback={<Table {...props} money values={undefined} />}
    >
      <Priced {...props} items={props.value.items} />
    </Suspense>
  );
}

function Priced({
  items,
  ...props
}: Props & { items: Promise<readonly ItemValue[] | null> }) {
  return <Table {...props} money values={use(items)} />;
}

function Table({
  rows,
  hasPlaces,
  nameOf,
  totals,
  meaning,
  noteOf,
  onOpen,
  money,
  values,
}: Props & { money: boolean; values?: Values }) {
  const columns: Column<Key>[] = [
    { key: "item", label: "Ingredient" },
    { key: "counted", label: "Counted", numeric: true },
    ...(money
      ? [{ key: "value" as const, label: "Value", numeric: true }]
      : []),
  ];
  const valueOf = new Map(values?.map((one) => [one.itemId, one]));

  return (
    <DataTable
      label="Ingredients in the count"
      meaning={meaning}
      columns={columns}
      main={money ? "value" : "counted"}
      empty="No ingredient counted."
      rows={rows.map((row) => {
        const { item, entries } = row;
        const total = totals?.find((one) => one.itemId === item.id);
        const counted = total
          ? {
              value: total.value === null ? null : toFraction(total.value),
              status: total.status,
            }
          : row.counted;
        const priced = valueOf.get(item.id);
        // What was typed, one line per place when it is in more than one.
        const typed = entries.flatMap(({ answer, placeId }) =>
          answer
            ? [
                `${entries.length > 1 ? `${nameOf(placeId)}: ` : ""}${answerText(answer, item)}`,
              ]
            : [],
        );
        // Unknown when a size is, or a place was not counted: never the part
        // that is known in its place.
        const amount = counted.value
          ? formatAmount(counted.value, item.baseUnit)
          : "Missing";
        // The places under the name, not a column of their own: with the
        // list beside it, one more column did not fit at 1280 px.
        const name = (
          <span className="flex flex-col lg:min-w-40">
            <span className="break-words">{item.name}</span>
            {hasPlaces && (
              <span className="text-caption font-normal break-words text-muted">
                {entries.map((one) => nameOf(one.placeId)).join(", ")}
              </span>
            )}
            {noteOf?.(row)}
          </span>
        );
        return {
          id: item.id,
          status: weakestStatus([
            counted.status,
            ...(money && values !== undefined
              ? [priced?.status ?? "missing"]
              : []),
          ]),
          cells: {
            item: onOpen ? (
              <RowTarget onClick={() => onOpen(row)}>{name}</RowTarget>
            ) : (
              name
            ),
            counted: (
              <>
                {amount}
                {typed
                  .filter((one) => one !== amount)
                  .map((one, at) => (
                    <span
                      key={at}
                      className="block text-caption text-muted lg:min-w-32"
                    >
                      {" "}
                      {one}
                    </span>
                  ))}
              </>
            ),
            // Not a number while it is calculated, and never one that is
            // not known.
            value:
              values === undefined ? (
                <span className="text-muted">Calculando…</span>
              ) : (
                <>
                  {priced?.value ? formatMoney(priced.value) : "Missing"}
                  {priced?.unitCost && (
                    <span className="block text-caption whitespace-nowrap text-muted">
                      {" "}
                      {costPer(toFraction(priced.unitCost)!, item.baseUnit)}
                    </span>
                  )}
                </>
              ),
          },
        };
      })}
    />
  );
}
