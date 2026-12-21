// Reads for the food cost. Server only: every query runs with the user's
// session and is filtered again by RLS. The stock, the names and the costs come
// from their own modules.
import type { DataStatus } from "@/lib/data-status";
import { createClient } from "@/lib/supabase/server";
import {
  askCostState,
  explain,
  getCounts,
  getTotals,
} from "@/modules/inventory/queries";
import type { StockCount, ValueReason } from "@/modules/inventory/types";
import { getLinkedItems } from "@/modules/items/queries";
import type { BaseUnit, ItemGroup, LinkedItem } from "@/modules/items/types";
import { sourceOf } from "./entry.ts";
import type {
  Choice,
  CostGroup,
  CostItem,
  Crossing,
  FoodCost,
  Gap,
  GroupCost,
  Outflow,
  OutflowKind,
  Period,
  Side,
} from "./types.ts";

// What the API returns at most in one list (supabase/config.toml).
const MAX_ROWS = 1000;
const RECENT = 100;

function check(name: string, error: { message: string } | null) {
  if (error) throw new Error(`${name} query failed: ${error.message}`);
}

const toGroup = (group: ItemGroup | null): CostGroup | null =>
  group === "food" || group === "beverage" ? group : null;

// ---------------------------------------------------------------------------
// The period that ends in a count
// ---------------------------------------------------------------------------

// null: the first count, an open one or a cancelled one.
export async function getPeriod(
  companyId: string,
  countId: string,
): Promise<Period | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .rpc("food_cost_days", { company_id: companyId, count_id: countId })
    .select("opening_id, opening_date, closing_date")
    .returns<
      { opening_id: string; opening_date: string; closing_date: string }[]
    >();
  check("food cost days", error);
  const [one] =
    (data as
      | { opening_id: string; opening_date: string; closing_date: string }[]
      | null) ?? [];
  return one
    ? {
        openingId: one.opening_id,
        opening: one.opening_date,
        closing: one.closing_date,
      }
    : null;
}

type PeriodRow = {
  is_total: boolean;
  item_group: ItemGroup | null;
  opening_value: string | null;
  bought_value: string | null;
  closing_value: string | null;
  consumed_value: string | null;
  consumed_status: DataStatus;
  known_value: string;
  no_value: number;
  estimated: number;
  staff_value: string | null;
  courtesy_value: string | null;
  transfer_value: string | null;
  sold_value: string | null;
  sold_status: DataStatus;
  is_confirmed: boolean;
  not_items_value: string;
};

type ItemCostRow = {
  item_id: string;
  item_group: ItemGroup | null;
  in_opening: boolean;
  in_closing: boolean;
  consumed_value: string | null;
  opening_value: string | null;
  status: DataStatus;
  reason: ValueReason | null;
  reason_item_id: string | null;
};

type OutflowRow = {
  id: string;
  kind: OutflowKind;
  outflow_date: string;
  item_id: string | null;
  quantity: string | null;
  value: string | null;
  status: DataStatus;
  from_group: ItemGroup | null;
  is_too_much: boolean;
};

type CrossingRow = {
  item_id: string;
  into_item_id: string;
  kind: Crossing["kind"];
  is_certain: boolean;
  is_entered: boolean;
};

const toCost = (row: PeriodRow): GroupCost => ({
  opening: row.opening_value,
  bought: row.bought_value,
  closing: row.closing_value,
  consumed: row.consumed_value,
  consumedStatus: row.consumed_status,
  known: row.known_value,
  noValue: row.no_value,
  estimated: row.estimated,
  staff: row.staff_value,
  courtesy: row.courtesy_value,
  transfer: row.transfer_value,
  sold: row.sold_value,
  soldStatus: row.sold_status,
});

// null: no period ends in this count.
export async function getFoodCost(
  companyId: string,
  count: StockCount,
): Promise<FoodCost | null> {
  const period = await getPeriod(companyId, count.id);
  if (!period) return null;
  const supabase = await createClient();
  const args = { company_id: companyId, count_id: count.id };
  const [sums, items, outflows, crossings] = await Promise.all([
    supabase
      .rpc("food_cost_period", args)
      .select(
        "is_total, item_group, opening_value::text, bought_value::text, closing_value::text, consumed_value::text, consumed_status, known_value::text, no_value, estimated, staff_value::text, courtesy_value::text, transfer_value::text, sold_value::text, sold_status, is_confirmed, not_items_value::text",
      )
      .returns<PeriodRow[]>(),
    supabase
      .rpc("food_cost_items", args)
      .select(
        "item_id, item_group, in_opening, in_closing, consumed_value::text, opening_value::text, status, reason, reason_item_id",
      )
      .returns<ItemCostRow[]>(),
    supabase
      .rpc("food_cost_outflows", args)
      .select(
        "id, kind, outflow_date, item_id, quantity::text, value::text, status, from_group, is_too_much",
      )
      .order("outflow_date", { ascending: false })
      .order("id")
      .returns<OutflowRow[]>(),
    supabase.rpc("food_cost_crossings", args).returns<CrossingRow[]>(),
  ]);
  check("food cost", sums.error);
  check("food cost items", items.error);
  check("food cost entries", outflows.error);
  check("food cost crossings", crossings.error);
  const itemRows = ((items.data as ItemCostRow[] | null) ?? []).filter(
    (one) => one.item_group !== "other",
  );
  const outflowRows = (outflows.data as OutflowRow[] | null) ?? [];
  const crossingRows = ((crossings.data as CrossingRow[] | null) ?? []).filter(
    (one) => !one.is_entered,
  );
  // Cut here, something would be missing from the lists.
  for (const { data } of [items, outflows])
    if ((data as unknown[] | null)?.length === MAX_ROWS)
      throw new Error("too many rows in the food cost");

  const rows = (sums.data as PeriodRow[] | null) ?? [];
  const total = rows.find((one) => one.is_total);
  // Closed or cancelled by someone since the first query.
  if (!total) return null;

  const open = itemRows.filter(
    (one) =>
      one.status === "missing" || one.status === "simulated" || hasNoGroup(one),
  );
  const names = await getNames(companyId, [
    ...open.map((one) => one.item_id),
    ...outflowRows.flatMap((one) => one.item_id ?? []),
    ...crossingRows.flatMap((one) => [one.item_id, one.into_item_id]),
  ]);
  // A house with no beverage has no beverage to show.
  const groups: Partial<Record<CostGroup, GroupCost>> = {};
  for (const group of ["food", "beverage"] as const) {
    const row = rows.find((one) => one.item_group === group);
    const isUsed =
      itemRows.some((one) => one.item_group === group) ||
      outflowRows.some(
        (one) => one.from_group === group || sourceOf(one.kind) !== null,
      );
    if (row && isUsed) groups[group] = toCost(row);
  }
  const noGroup = rows.find((one) => !one.is_total && one.item_group === null);

  return {
    period,
    total: toCost(total),
    groups,
    noGroup: noGroup ? toCost(noGroup) : null,
    isConfirmed: total.is_confirmed,
    notItems: total.not_items_value,
    items: await toItems(companyId, count, period, open, names),
    outflows: outflowRows.map((row) => toOutflow(row, names)),
    crossings: toCrossings(crossingRows, names),
    costs: askCostState(companyId, count),
  };
}

const hasNoGroup = (one: ItemCostRow) =>
  one.item_group === null && Number(one.consumed_value ?? 1) !== 0;

const getNames = async (companyId: string, ids: readonly string[]) =>
  new Map(
    (await getLinkedItems(companyId, [...new Set(ids)])).map((one) => [
      one.id,
      one,
    ]),
  );

type Names = ReadonlyMap<string, LinkedItem>;

const toOutflow = (row: OutflowRow, names: Names): Outflow => {
  const item = row.item_id === null ? undefined : names.get(row.item_id);
  return {
    id: row.id,
    kind: row.kind,
    date: row.outflow_date,
    from: toGroup(row.from_group),
    item:
      item && row.quantity !== null
        ? { name: item.name, unit: item.baseUnit, quantity: row.quantity }
        : null,
    value: row.value,
    status: row.status,
    isTooMuch: row.is_too_much,
  };
};

// One for each ingredient and direction, with everything it goes in. What was
// made for sure is not mixed with what nobody knows.
function toCrossings(rows: readonly CrossingRow[], names: Names): Crossing[] {
  const found = new Map<string, Crossing & { into: string[] }>();
  for (const isCertain of [true, false])
    for (const row of rows.filter((one) => one.is_certain === isCertain)) {
      const key = `${row.item_id} ${row.kind}`;
      const into = names.get(row.into_item_id)?.name;
      const name = names.get(row.item_id)?.name;
      if (!into || !name) continue;
      const one = found.get(key);
      if (!one)
        found.set(key, {
          itemId: row.item_id,
          name,
          kind: row.kind,
          into: [into],
          isCertain,
        });
      else if (one.isCertain === isCertain) one.into.push(into);
    }
  return [...found.values()];
}

// What is missing or uncertain, with the place where each one is answered.
async function toItems(
  companyId: string,
  count: StockCount,
  period: Period,
  rows: readonly ItemCostRow[],
  names: Names,
): Promise<CostItem[]> {
  const isOfCount = ({ reason }: ItemCostRow) =>
    reason === "not_counted" || reason === "count_size";
  // Both counts have a line, so the one with no quantity is the one to open.
  const asksCounts = rows.some(
    (one) => isOfCount(one) && one.in_opening && one.in_closing,
  );
  const [whyOf, totals] = await Promise.all([
    explain(companyId, count, rows),
    asksCounts ? getTotals(companyId, period.openingId) : [],
  ]);
  const unknown = new Set(
    totals.flatMap((one) => (one.value === null ? one.itemId : [])),
  );
  const gapOf = (row: ItemCostRow): Gap => {
    if (row.status !== "missing" && hasNoGroup(row))
      return { kind: "no_group" };
    if (row.status === "missing" && !row.in_opening)
      return { kind: "no_line", side: "opening" };
    if (row.status === "missing" && !row.in_closing)
      return { kind: "no_line", side: "closing" };
    if (isOfCount(row)) {
      const side: Side = unknown.has(row.item_id) ? "opening" : "closing";
      return { kind: "count", side, isSize: row.reason === "count_size" };
    }
    return { kind: "why", why: whyOf(row, false) };
  };
  return rows
    .flatMap((row) => {
      const item = names.get(row.item_id);
      return item
        ? {
            itemId: item.id,
            name: item.name,
            group: toGroup(row.item_group),
            isMissing: row.status === "missing",
            gap: gapOf(row),
          }
        : [];
    })
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}

// ---------------------------------------------------------------------------
// Entering
// ---------------------------------------------------------------------------

// What can leave the food cost: "Outra coisa" is not in it.
export async function getChoices(companyId: string): Promise<Choice[]> {
  return (await getLinkedItems(companyId))
    .filter((one) => !one.archived && one.group !== "other")
    .map((one) => ({
      id: one.id,
      name: one.name,
      unit: one.baseUnit,
      isMade: one.kind === "prepared",
      group: toGroup(one.group),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}

// What was entered after the last closed count, newest first. No count closed
// this period yet, so an ingredient has no money there. `last`: that count, and
// if the food cost up to it can be seen. `more`: there are older ones.
export async function getRecentOutflows(companyId: string): Promise<{
  last: { id: string; date: string; hasCost: boolean } | null;
  outflows: Outflow[];
  more: boolean;
}> {
  const { counts, more: hasOlder } = await getCounts(companyId);
  const last = counts.at(0);
  const supabase = await createClient();
  let query = supabase
    .from("stock_outflows")
    .select(
      "id, kind, outflow_date, item_id, item_group, quantity::text, value::text, base_unit",
    )
    .eq("company_id", companyId)
    .is("removed_at", null);
  if (last) query = query.gt("outflow_date", last.date);
  const { data, error } = await query
    .order("outflow_date", { ascending: false })
    .order("created_at", { ascending: false })
    .order("id")
    .limit(RECENT + 1)
    .returns<
      (Pick<
        OutflowRow,
        "id" | "kind" | "outflow_date" | "item_id" | "quantity" | "value"
      > & { item_group: ItemGroup | null; base_unit: BaseUnit | null })[]
    >();
  check("entries", error);
  const rows = data ?? [];
  const names = await getNames(
    companyId,
    rows.flatMap((one) => one.item_id ?? []),
  );
  return {
    last: last
      ? {
          id: last.id,
          date: last.date,
          hasCost: counts.length > 1 || hasOlder,
        }
      : null,
    outflows: rows.slice(0, RECENT).map((row) =>
      toOutflow(
        {
          ...row,
          status: row.item_id === null ? "informed" : "missing",
          from_group:
            sourceOf(row.kind) ??
            row.item_group ??
            names.get(row.item_id ?? "")?.group ??
            null,
          is_too_much: false,
        },
        names,
      ),
    ),
    more: rows.length > RECENT,
  };
}
