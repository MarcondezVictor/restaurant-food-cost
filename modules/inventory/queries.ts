// Reads for the inventory module. Server only: every query runs with the
// user's session and is filtered again by RLS. What an item is called and how
// it is packed come from the items module.
import type { DataStatus } from "@/lib/data-status";
import { createClient } from "@/lib/supabase/server";
import { getLinkedItems } from "@/modules/items/queries";
import { toFraction } from "../items/fraction.ts";
import { plain } from "../purchases/rules.ts";
import type {
  CountData,
  ListedCount,
  SavedLine,
  StockCount,
  StockPlace,
} from "./types.ts";

const PAGE = 30;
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
  item_id: string;
  place_id: string | null;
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
        cancelled: row.cancelled_at !== null,
      }
    : null;
}

export async function getLines(
  companyId: string,
  countId: string,
): Promise<SavedLine[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("stock_count_lines")
    .select(
      `item_id, place_id,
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
  return (data ?? []).map((line) => ({
    itemId: line.item_id,
    placeId: line.place_id,
    amounts: line.amounts.flatMap((one) =>
      one.quantity === null
        ? []
        : [
            {
              packageId: one.package_id,
              quantity: number(one.quantity),
              base: {
                value:
                  one.base_quantity === null ? null : number(one.base_quantity),
                status: one.base_quantity_status ?? "missing",
              },
            },
          ],
    ),
  }));
}

async function getLast(
  companyId: string,
  before: string,
): Promise<CountData["last"]> {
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
  const last = data?.[0];
  return last
    ? { date: last.count_date, lines: await getLines(companyId, last.id) }
    : null;
}

async function getTotals(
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

async function getPlaceItems(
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
  countId: string,
): Promise<CountData | null> {
  const count = await getCount(companyId, countId);
  if (!count) return null;
  const [lines, places, placeItems, items, last, totals] = await Promise.all([
    getLines(companyId, countId),
    getPlaces(companyId),
    getPlaceItems(companyId),
    getLinkedItems(companyId),
    getLast(companyId, count.date),
    count.finished ? getTotals(companyId, countId) : [],
  ]);
  const counted = new Set(lines.map((one) => one.itemId));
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
