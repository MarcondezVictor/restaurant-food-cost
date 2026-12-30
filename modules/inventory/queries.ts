// Reads for the inventory module. Server only: every query runs with the
// user's session and is filtered again by RLS. What an item is called and how
// it is packed come from the items module.
import type { DataStatus } from "@/lib/data-status";
import { createClient } from "@/lib/supabase/server";
import { getLinkedItems } from "@/modules/items/queries";
import type { ItemGroup } from "@/modules/items/types";
import { getOpenAnswers } from "@/modules/purchases/queries";
import { toFraction } from "../items/fraction.ts";
import { dayOf, plain } from "../purchases/rules.ts";
import { chainsOf } from "./counting.ts";
import type {
  AdjustmentReason,
  CostChanges,
  CostState,
  CountData,
  ItemValue,
  ListedCount,
  PendingCount,
  SavedLine,
  StockCount,
  StockPlace,
  StockTotal,
  StockUsage,
  StockValue,
  ValueReason,
  ValueWhy,
} from "./types.ts";
import { pathOf } from "./value.ts";

const PAGE = 30;
// What the API returns at most in one list (supabase/config.toml).
const MAX_ROWS = 1000;
const number = (value: number) => plain(toFraction(value)!);

function check(name: string, error: { message: string } | null) {
  if (error) throw new Error(`${name} query failed: ${error.message}`);
}

// ---------------------------------------------------------------------------
// Lists
// ---------------------------------------------------------------------------

type CountRow = {
  id: string;
  count_date: string;
  finished_at: string | null;
  cancelled_at: string | null;
};
const COUNT_COLUMNS = "id, count_date, finished_at, cancelled_at";

// Closed or cancelled counts, newest first. `more`: there is an older one.
export async function getCounts(
  companyId: string,
  { page = 1, cancelled = false }: { page?: number; cancelled?: boolean } = {},
): Promise<{ counts: ListedCount[]; more: boolean }> {
  const supabase = await createClient();
  const from = (page - 1) * PAGE;
  let query = supabase
    .from("stock_counts")
    .select(COUNT_COLUMNS)
    .eq("company_id", companyId)
    .filter("cancelled_at", cancelled ? "not.is" : "is", null);
  if (!cancelled) query = query.not("finished_at", "is", null);
  const { data, error } = await query
    .order("count_date", { ascending: false })
    .order("id")
    .range(from, from + PAGE)
    .returns<CountRow[]>();
  // PGRST103: a page after the last one.
  if (error?.code !== "PGRST103") check("counts", error);
  const rows = data ?? [];
  const summaries = await getSummaries(
    companyId,
    rows.slice(0, PAGE).map((one) => one.id),
  );
  return {
    more: rows.length > PAGE,
    counts: rows.slice(0, PAGE).map((row) => {
      const { items = 0, notCounted = 0 } = summaries.get(row.id) ?? {};
      return {
        id: row.id,
        date: row.count_date,
        counted: items - notCounted,
        notCounted,
      };
    }),
  };
}

async function getSummaries(companyId: string, countIds: readonly string[]) {
  const supabase = await createClient();
  if (countIds.length === 0)
    return new Map<string, { items: number; notCounted: number }>();
  const { data, error } = await supabase
    .from("stock_count_summaries")
    .select("count_id, items, not_counted")
    .eq("company_id", companyId)
    .in("count_id", countIds)
    .returns<{ count_id: string; items: number; not_counted: number }[]>();
  check("count summaries", error);
  return new Map(
    (data ?? []).map((one) => [
      one.count_id,
      { items: one.items, notCounted: one.not_counted },
    ]),
  );
}

// How many items have no answer in a count.
export async function countNotCounted(
  companyId: string,
  countId: string,
): Promise<number> {
  return (
    (await getSummaries(companyId, [countId])).get(countId)?.notCounted ?? 0
  );
}

// The open one. What is not counted has no line yet, so it is compared with
// the active items.
export async function getOpenCount(
  companyId: string,
): Promise<ListedCount | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("stock_counts")
    .select(COUNT_COLUMNS)
    .eq("company_id", companyId)
    .is("finished_at", null)
    .is("cancelled_at", null)
    .returns<CountRow[]>();
  check("open count", error);
  const open = data?.[0];
  if (!open) return null;
  const [summaries, active] = await Promise.all([
    getSummaries(companyId, [open.id]),
    supabase
      .from("items")
      .select("id", { count: "exact", head: true })
      .eq("company_id", companyId)
      .is("archived_at", null),
  ]);
  check("active items", active.error);
  const { items = 0, notCounted = 0 } = summaries.get(open.id) ?? {};
  const counted = items - notCounted;
  return {
    id: open.id,
    date: open.count_date,
    counted,
    notCounted: Math.max(0, (active.count ?? 0) - counted),
  };
}

// The newest closed count, with no summary: the home asks only for this.
export async function getLastClosed(
  companyId: string,
): Promise<{ id: string; date: string } | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("stock_counts")
    .select("id, count_date")
    .eq("company_id", companyId)
    .not("finished_at", "is", null)
    .is("cancelled_at", null)
    .order("count_date", { ascending: false })
    .order("id")
    .limit(1)
    .returns<{ id: string; count_date: string }[]>();
  check("last closed count", error);
  const last = data?.[0];
  return last ? { id: last.id, date: last.count_date } : null;
}

// The count of a day, if there is one that is not cancelled.
export async function getCountOfDay(
  companyId: string,
  date: string,
): Promise<string | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("stock_counts")
    .select("id")
    .eq("company_id", companyId)
    .eq("count_date", date)
    .is("cancelled_at", null)
    .returns<{ id: string }[]>();
  check("count of the day", error);
  return data?.[0]?.id ?? null;
}

// ---------------------------------------------------------------------------
// Places
// ---------------------------------------------------------------------------

// In the order people walk.
export async function getPlaces(companyId: string): Promise<StockPlace[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("stock_places")
    .select("id, name, archived_at")
    .eq("company_id", companyId)
    .order("position")
    .order("id")
    .returns<{ id: string; name: string; archived_at: string | null }[]>();
  check("places", error);
  return (data ?? []).map((one) => ({
    id: one.id,
    name: one.name,
    archived: one.archived_at !== null,
  }));
}

// ---------------------------------------------------------------------------
// One count
// ---------------------------------------------------------------------------

type LineRow = {
  id: string;
  item_id: string;
  place_id: string | null;
  replaces_id: string | null;
  reason: AdjustmentReason | null;
  note: string | null;
  created_at: string;
  created_by: string | null;
  amounts: {
    package_id: string | null;
    quantity: number | null;
    base_quantity: number | null;
    base_quantity_status: DataStatus | null;
  }[];
};

export async function getCount(
  companyId: string,
  countId: string,
): Promise<StockCount | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("stock_counts")
    .select(COUNT_COLUMNS)
    .eq("company_id", companyId)
    .eq("id", countId)
    .returns<CountRow[]>();
  check("count", error);
  const row = data?.[0];
  return row
    ? {
        id: row.id,
        date: row.count_date,
        finished: row.finished_at !== null,
        finishedOn: row.finished_at && dayOf(new Date(row.finished_at)),
        cancelled: row.cancelled_at !== null,
      }
    : null;
}

// Each item in each place, as it is worth now, with its corrections.
export async function getLines(
  companyId: string,
  countId: string,
): Promise<SavedLine[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("stock_count_lines")
    .select(
      `id, item_id, place_id, replaces_id, reason, note, created_at, created_by,
       amounts:stock_count_amounts!stock_count_amounts_line_fkey(
         package_id, quantity, base_quantity, base_quantity_status
       )`,
    )
    .eq("company_id", companyId)
    .eq("count_id", countId)
    .is("removed_at", null)
    .order("created_at")
    .order("id")
    .returns<LineRow[]>();
  check("count lines", error);
  // Cut here, a line would be missing from the count.
  if ((data ?? []).length >= MAX_ROWS) throw new Error("too many count lines");
  return chainsOf(
    (data ?? []).map((line) => ({
      id: line.id,
      itemId: line.item_id,
      placeId: line.place_id,
      replacesId: line.replaces_id,
      reason: line.reason,
      note: line.note,
      on: dayOf(new Date(line.created_at)),
      by: line.created_by,
      amounts: line.amounts.flatMap((one) =>
        one.quantity === null
          ? []
          : [
              {
                packageId: one.package_id,
                quantity: number(one.quantity),
                base: {
                  value:
                    one.base_quantity === null
                      ? null
                      : number(one.base_quantity),
                  status: one.base_quantity_status ?? "missing",
                },
              },
            ],
      ),
    })),
  );
}

// The last closed count before a day.
async function getClosedBefore(
  companyId: string,
  before: string,
): Promise<CountRow | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("stock_counts")
    .select(COUNT_COLUMNS)
    .eq("company_id", companyId)
    .lt("count_date", before)
    .not("finished_at", "is", null)
    .is("cancelled_at", null)
    .order("count_date", { ascending: false })
    .limit(1)
    .returns<CountRow[]>();
  check("last count", error);
  return data?.[0] ?? null;
}

async function getLast(
  companyId: string,
  before: string,
): Promise<CountData["last"]> {
  const last = await getClosedBefore(companyId, before);
  return last
    ? { date: last.count_date, lines: await getLines(companyId, last.id) }
    : null;
}

// Each item in all of its places.
export async function getTotals(
  companyId: string,
  countId: string,
): Promise<CountData["totals"]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("stock_count_item_totals")
    .select("item_id, base_quantity, base_quantity_status")
    .eq("company_id", companyId)
    .eq("count_id", countId)
    .returns<
      {
        item_id: string;
        base_quantity: number | null;
        base_quantity_status: DataStatus;
      }[]
    >();
  check("count totals", error);
  return (data ?? []).map((one) => ({
    itemId: one.item_id,
    value: one.base_quantity === null ? null : number(one.base_quantity),
    status: one.base_quantity_status,
  }));
}

export async function getPlaceItems(
  companyId: string,
): Promise<CountData["placeItems"]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("stock_place_items")
    .select(
      "place_id, item_id, place:stock_places!stock_place_items_place_fkey!inner(archived_at)",
    )
    .eq("company_id", companyId)
    .is("removed_at", null)
    .is("place.archived_at", null)
    .order("created_at")
    .order("id")
    .returns<{ place_id: string; item_id: string }[]>();
  check("place items", error);
  return (data ?? []).map((one) => ({
    placeId: one.place_id,
    itemId: one.item_id,
  }));
}

export async function getCountData(
  companyId: string,
  count: StockCount,
): Promise<CountData> {
  const countId = count.id;
  const [lines, places, placeItems, items, last, totals] = await Promise.all([
    getLines(companyId, countId),
    getPlaces(companyId),
    getPlaceItems(companyId),
    getLinkedItems(companyId),
    getLast(companyId, count.date),
    count.finished ? getTotals(companyId, countId) : [],
  ]);
  // In a closed one, also what the count before had and was archived since: if
  // there was some left, only here it can be said.
  const counted = new Set(
    [...lines, ...(count.finished && last ? last.lines : [])].map(
      (one) => one.itemId,
    ),
  );
  return {
    count,
    lines,
    places: places.filter(
      (one) => !one.archived || lines.some((line) => line.placeId === one.id),
    ),
    placeItems,
    items: items
      .filter((one) => !one.archived || counted.has(one.id))
      .sort((a, b) => a.name.localeCompare(b.name, "pt-BR")),
    last,
    totals,
  };
}

// It was typed in a count, so its recipe unit stays.
export async function isCounted(
  companyId: string,
  itemId: string,
): Promise<boolean> {
  const supabase = await createClient();
  const { count, error } = await supabase
    .from("stock_count_amounts")
    .select("id", { count: "exact", head: true })
    .eq("company_id", companyId)
    .eq("item_id", itemId);
  check("counted item", error);
  return (count ?? 0) > 0;
}

// ---------------------------------------------------------------------------
// What a closed count is worth (README, section 5)
// ---------------------------------------------------------------------------

// Nothing waits for it: not the count, and none of them for the other. What is
// stored is read at once; what would be different today is calculated. null: it
// has no value, because it is open or cancelled.
export function askStockValue(
  companyId: string,
  count: StockCount,
): StockValue | null {
  if (!count.finished || count.cancelled) return null;
  return {
    ...askCostState(companyId, count),
    items: orNull(getItemValues(companyId, count)),
    usage: orNull(getUsage(companyId, count)),
  };
}

const orNull = <T>(call: Promise<T>) =>
  call.catch((error: unknown) => {
    console.error(error);
    return null;
  });

// What the notice of a changed cost needs (CostNotices).
export const askCostState = (
  companyId: string,
  count: StockCount,
): CostState => ({
  id: crypto.randomUUID(),
  total: orNull(getStockTotal(companyId, count.id)),
  changes: orNull(getCostChanges(companyId, count)),
  before: orNull(getPendingBefore(companyId, count.date)),
});

type TotalRow = {
  is_total: boolean;
  item_group: ItemGroup | null;
  value: string | null;
  value_status: DataStatus;
  known_value: string;
  not_counted: number;
  no_value: number;
  estimated: number;
};

export async function getStockTotal(
  companyId: string,
  countId: string,
): Promise<StockTotal | null> {
  const supabase = await createClient();
  const args = { company_id: companyId, count_id: countId };
  const [{ data, error }, closing] = await Promise.all([
    supabase
      .rpc("stock_count_value_totals", args)
      .select(
        "is_total, item_group, value::text, value_status, known_value::text, not_counted, no_value, estimated",
      )
      .returns<TotalRow[]>(),
    supabase
      .rpc("stock_count_closing_value", args)
      .select("value::text, known_value::text")
      .returns<{ value: string | null; known_value: string }[]>(),
  ]);
  check("stock value", error);
  // Without it, the count still has its value.
  if (closing.error) console.error(closing.error);
  const [closed] =
    (closing.data as { value: string | null; known_value: string }[] | null) ??
    [];
  const rows = (data as TotalRow[] | null) ?? [];
  const total = rows.find((one) => one.is_total);
  return total
    ? {
        value: total.value,
        status: total.value_status,
        known: total.known_value,
        notCounted: total.not_counted,
        noValue: total.no_value,
        estimated: total.estimated,
        groups: rows
          .filter((one) => !one.is_total)
          .map((one) => ({
            group: one.item_group,
            value: one.value,
            status: one.value_status,
          })),
        closing: closed
          ? { value: closed.value, known: closed.known_value }
          : null,
      }
    : null;
}

type ValueRow = {
  item_id: string;
  item_group: ItemGroup | null;
  base_quantity: string | null;
  unit_cost: string | null;
  unit_cost_status: DataStatus;
  value: string | null;
  value_status: DataStatus;
  reason: ValueReason | null;
  reason_item_id: string | null;
};

async function getItemValues(
  companyId: string,
  count: StockCount,
): Promise<ItemValue[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .rpc("stock_count_values", { company_id: companyId, count_id: count.id })
    .select(
      "item_id, item_group, base_quantity::text, unit_cost::text, unit_cost_status, value::text, value_status, reason, reason_item_id",
    )
    .returns<ValueRow[]>();
  check("stock values", error);
  const rows = (data as ValueRow[] | null) ?? [];
  // Cut here, an item would disappear from the list.
  if (rows.length >= MAX_ROWS) throw new Error("too many stock values");

  const whyOf = await explain(companyId, count, rows);
  return rows.map((row) => ({
    itemId: row.item_id,
    group: row.item_group,
    quantity: row.base_quantity,
    unitCost: row.unit_cost,
    value: row.value,
    status: row.value_status,
    why: whyOf(
      row,
      row.reason === "not_counted" ||
        row.reason === "count_size" ||
        // With a guess in the cost, the cost is itself an estimate.
        (row.reason === "guess" && row.unit_cost_status !== "simulated"),
    ),
  }));
}

type Reasoned = { reason: ValueReason | null; reason_item_id: string | null };

// Who has the answer, and where it is given.
export async function explain(
  companyId: string,
  count: StockCount,
  rows: readonly Reasoned[],
): Promise<(row: Reasoned, ofCount: boolean) => ValueWhy | null> {
  const asksInvoices = rows.some(
    ({ reason }) => reason === "purchase_size" || reason === "in_doubt",
  );
  const [items, open] = await Promise.all([
    getLinkedItems(companyId, [
      ...new Set(rows.flatMap((one) => one.reason_item_id ?? [])),
    ]),
    asksInvoices ? getOpenAnswers(companyId, count.date) : null,
  ]);
  const byId = new Map(items.map((one) => [one.id, one]));
  return ({ reason, reason_item_id: reasonId }, ofCount) => {
    const item = reasonId === null ? undefined : byId.get(reasonId);
    if (!reason || !item) return null;
    const size =
      (reason === "purchase_size" && open?.sizes.get(item.id)) || null;
    return {
      reason,
      ofCount,
      item: { id: item.id, name: item.name, kind: item.kind },
      size: size?.sentence ?? null,
      path: ofCount
        ? null
        : pathOf(`/empresa/${companyId}`, reason, item.id, {
            step: size?.step ?? null,
            invoice: open?.doubts.get(item.id) ?? null,
          }),
    };
  };
}

// ---------------------------------------------------------------------------
// What left the stock since the count before
// ---------------------------------------------------------------------------

type UsageRow = Reasoned & {
  item_id: string;
  item_group: ItemGroup | null;
  opening_quantity: string | null;
  bought_quantity: string | null;
  closing_quantity: string | null;
  used_quantity: string | null;
  unit_cost: string | null;
  value: string | null;
  value_status: DataStatus;
  previous_opening_date: string | null;
  previous_used_quantity: string | null;
  previous_value: string | null;
  // Empty: the item was not in that period.
  previous_value_status: DataStatus | null;
  previous_reason: ValueReason | null;
};

async function getUsage(
  companyId: string,
  count: StockCount,
): Promise<StockUsage | "none"> {
  const from = await getClosedBefore(companyId, count.date);
  if (!from) return "none";
  const supabase = await createClient();
  const { data, error } = await supabase
    .rpc("stock_count_usage", { company_id: companyId, count_id: count.id })
    .select(
      "item_id, item_group, opening_quantity::text, bought_quantity::text, closing_quantity::text, used_quantity::text, unit_cost::text, value::text, value_status, reason, reason_item_id, previous_opening_date, previous_used_quantity::text, previous_value::text, previous_value_status, previous_reason",
    )
    .returns<UsageRow[]>();
  check("stock usage", error);
  const rows = (data as UsageRow[] | null) ?? [];
  // Cut here, an item would disappear from the list and from the file.
  if (rows.length >= MAX_ROWS) throw new Error("too many items used");

  // Also the ones archived since, which the count no longer has.
  const [items, whyOf] = await Promise.all([
    getLinkedItems(
      companyId,
      rows.map((one) => one.item_id),
    ),
    explain(companyId, count, rows),
  ]);
  const byId = new Map(items.map((one) => [one.id, one]));
  const before = rows[0]?.previous_opening_date ?? null;
  return {
    from: { id: from.id, date: from.count_date },
    to: count.date,
    before,
    items: rows.flatMap((row) => {
      const item = byId.get(row.item_id);
      if (!item) return [];
      return {
        itemId: item.id,
        name: item.name,
        unit: item.baseUnit,
        kind: item.kind,
        group: row.item_group,
        opening: row.opening_quantity,
        bought: row.bought_quantity,
        closing: row.closing_quantity,
        used: row.used_quantity,
        unitCost: row.unit_cost,
        value: row.value,
        status: row.value_status,
        why: whyOf(
          row,
          row.reason === "not_counted" || row.reason === "count_size",
        ),
        before: before
          ? {
              used: row.previous_used_quantity,
              value: row.previous_value,
              status: row.previous_value_status ?? "missing",
              reason: row.previous_reason,
            }
          : null,
      };
    }),
  };
}

// ---------------------------------------------------------------------------
// What is different today from what a closed count has stored
// ---------------------------------------------------------------------------

type ChangeRow = Reasoned & {
  is_total: boolean;
  item_id: string | null;
  is_changed: boolean | null;
  changed: number | null;
  unit_cost: string | null;
  unit_cost_status: DataStatus | null;
  value: string | null;
  known_value: string | null;
  today_unit_cost: string | null;
  today_status: DataStatus | null;
};

async function getCostChanges(
  companyId: string,
  count: StockCount,
): Promise<CostChanges> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .rpc("stock_count_cost_changes", {
      company_id: companyId,
      count_id: count.id,
    })
    .select(
      "is_total, item_id, is_changed, changed, unit_cost::text, unit_cost_status, value::text, known_value::text, reason, reason_item_id, today_unit_cost::text, today_status",
    )
    .returns<ChangeRow[]>();
  check("cost changes", error);
  const rows = (data as ChangeRow[] | null) ?? [];
  // Cut here, a change would not be told.
  if (rows.length >= MAX_ROWS) throw new Error("too many cost changes");
  const total = rows.find((one) => one.is_total);
  const items = rows.filter((one) => !one.is_total);
  const whyOf = await explain(companyId, count, items);
  return {
    changed: total?.changed ?? 0,
    total: { value: total?.value ?? null, known: total?.known_value ?? "0" },
    items: items.map((row) => ({
      itemId: row.item_id!,
      isChanged: row.is_changed === true,
      unitCost: row.unit_cost,
      status: row.unit_cost_status ?? "missing",
      why: whyOf(row, false),
      // With no cost today, there is nothing better to store.
      today:
        row.today_unit_cost === null
          ? null
          : {
              unitCost: row.today_unit_cost,
              status: row.today_status ?? "missing",
            },
    })),
  };
}

// The count a day starts from, when the costs it has stored are not the ones
// of today. Only the one right before is looked at.
export async function getPendingBefore(
  companyId: string,
  date: string,
): Promise<PendingCount | "none"> {
  const last = await getClosedBefore(companyId, date);
  if (!last) return "none";
  const supabase = await createClient();
  const { data, error } = await supabase
    .rpc("stock_count_cost_changes", {
      company_id: companyId,
      count_id: last.id,
    })
    .select("changed")
    .eq("is_total", true)
    .returns<{ changed: number }[]>();
  check("cost changes of the count before", error);
  const [total] = (data as { changed: number }[] | null) ?? [];
  return total && total.changed > 0
    ? { id: last.id, date: last.count_date, changed: total.changed }
    : "none";
}
