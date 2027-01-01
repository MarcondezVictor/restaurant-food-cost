import type { DataStatus } from "../../lib/data-status.ts";
import type {
  BaseUnit,
  Input,
  ItemGroup,
  ItemKind,
  LinkedItem,
} from "../items/types.ts";

// What was typed for one item in one place, as save_count_lines() takes it:
// package id → closed packages, and LOOSE → what is open or loose, in the base
// unit of the item. Plain decimals. {loose: "0"} is "None left"; with nothing in
// it, the item was not counted.
export type CountAnswer = Readonly<Record<string, string>>;

// One amount as it was stored (stock_count_amounts).
export type StoredAmount = {
  // null: open or loose.
  readonly packageId: string | null;
  readonly quantity: string;
  // With the packages of the day it was saved.
  readonly base: Input;
};

// A package that had another size when it was counted. Both sizes are of one
// package, in base units.
export type OutdatedPackage = {
  readonly packageId: string;
  readonly then: string;
  readonly now: string;
};

// ---------------------------------------------------------------------------
// Screens
// ---------------------------------------------------------------------------

export type StockPlace = {
  readonly id: string;
  readonly name: string;
  readonly archived: boolean;
};

// public.stock_adjustment_reason: why a closed count was corrected. "late":
// there was no answer, and no reason is asked. "package": the size of a
// package was wrong on that day.
export type AdjustmentReason =
  "counted_wrong" | "typed_wrong" | "other" | "late" | "package";

// What a person picks when correcting.
export type FixReason = {
  readonly reason: AdjustmentReason;
  readonly note: string | null;
};

// One change of a line after its count closed, as it is worth now.
export type Correction = FixReason & {
  // What the line became. null: not counted.
  readonly answer: CountAnswer | null;
  // The day it was made.
  readonly on: string;
  // Who made it. null: before #70, or the demo.
  readonly by: string | null;
};

// One item in one place of a count. `placeId` null: in no place. With no
// amounts it was not counted. In a closed count, the end of its chain: what
// is worth now (README, section 4).
export type SavedLine = {
  // The newest line: what the undo of a correction takes out.
  readonly id: string;
  readonly itemId: string;
  readonly placeId: string | null;
  readonly amounts: readonly StoredAmount[];
  // What it had when the count closed. null: not counted.
  readonly closing: CountAnswer | null;
  // Oldest first. Empty: as it closed.
  readonly corrections: readonly Correction[];
};

export type StockCount = {
  readonly id: string;
  readonly date: string;
  readonly finished: boolean;
  // The day it was closed.
  readonly finishedOn: string | null;
  readonly cancelled: boolean;
};

// Everything a count needs, so walking between places needs no internet.
export type CountData = {
  readonly count: StockCount;
  // In the order people walk, the archived ones that have lines here included.
  readonly places: readonly StockPlace[];
  // What is kept in each active place, in order.
  readonly placeItems: readonly { placeId: string; itemId: string }[];
  // By name: the active ones, and the archived ones that have lines here.
  readonly items: readonly LinkedItem[];
  readonly lines: readonly SavedLine[];
  // The last closed count before this one, only to show.
  readonly last: { date: string; lines: readonly SavedLine[] } | null;
  // Each item in all of its places. Only of a closed count.
  readonly totals: readonly {
    itemId: string;
    value: string | null;
    status: DataStatus;
  }[];
};

// An answer that is on the phone and may not be saved yet.
export type DraftAnswer = {
  readonly itemId: string;
  readonly placeId: string | null;
  readonly unit: BaseUnit;
  // null: taken back, not counted.
  readonly answer: CountAnswer | null;
  // What was stored when the person answered.
  readonly seen: CountAnswer | null;
  // Over an answer of a closed count: why it changed.
  readonly fix?: FixReason | null;
};

export type CountDraft = {
  readonly answers: readonly DraftAnswer[];
  // The day the person said to go on with a count that was left open.
  readonly goOn: string | null;
};

// An answer that was not saved, and why (save_count_lines).
export type CountConflict = {
  readonly itemId: string;
  readonly placeId: string | null;
  // reason: a closed count, and an answer there: it needs a reason.
  readonly why: "changed" | "placed" | "unit" | "reason";
  readonly stored: CountAnswer | null;
  readonly places: readonly { placeId: string; answer: CountAnswer | null }[];
};

export type ListedCount = {
  readonly id: string;
  readonly date: string;
  readonly counted: number;
  readonly notCounted: number;
};

export type InventoryResult =
  { status: "ok"; message: string } | { status: "error"; message: string };

// `before`: not closed yet, the one it starts from has an update to make.
export type FinishResult =
  InventoryResult | { status: "before"; before: PendingCount };

// `lineId`: the correction that "Desfazer" takes out. null: nothing to undo.
export type CorrectionResult =
  | { status: "ok"; message: string; lineId: string | null }
  | { status: "error"; message: string };

// `id`: what "Desfazer" takes back. null: there was nothing to update.
export type UpdateCostsResult =
  | { status: "ok"; message: string; id: string | null }
  | { status: "error"; message: string };

export type StartResult =
  | { status: "ok"; message: string | null; id: string }
  // `id`: the count that already has this day.
  | { status: "error"; message: string; id?: string };

export type SaveCountResult =
  | {
      status: "ok";
      finished: boolean;
      conflicts: CountConflict[];
      // The whole count, with what the others saved.
      lines: SavedLine[];
    }
  | { status: "error"; message: string };

// ---------------------------------------------------------------------------
// What a closed count is worth
// ---------------------------------------------------------------------------

// public.stock_value_reason
export type ValueReason =
  | "not_counted"
  | "count_size"
  | "purchase_size"
  | "in_doubt"
  | "no_purchase"
  | "no_recipe"
  | "no_yield"
  | "yield_size"
  | "recipe_quantity"
  | "loss"
  | "more_than_bought"
  | "later_price"
  | "guess";

// null: the items with no group.
export type GroupValue = {
  readonly group: ItemGroup | null;
  // null: something in it has no value.
  readonly value: string | null;
  readonly status: DataStatus;
};

export type StockTotal = {
  readonly value: string | null;
  readonly status: DataStatus;
  // What could be added up. Shown only with what is out of it.
  readonly known: string;
  readonly notCounted: number;
  readonly noValue: number;
  readonly estimated: number;
  readonly groups: readonly GroupValue[];
  // What it was worth when it closed, before any correction or update. null:
  // it could not be read.
  readonly closing: Pick<StockTotal, "value" | "known"> | null;
};

// Why a value is an estimate or is not there, and who has the answer.
export type ValueWhy = {
  readonly reason: ValueReason;
  // It is the count line, not the cost: it is answered in the count.
  readonly ofCount: boolean;
  // For a sauce, it may be the milk inside of it.
  readonly item: { id: string; name: string; kind: ItemKind };
  // "Falta saber quanto vem em 1 garrafa."
  readonly size: string | null;
  // Where it is answered. null: in the count.
  readonly path: string | null;
};

export type ItemValue = {
  readonly itemId: string;
  readonly group: ItemGroup | null;
  readonly quantity: string | null;
  // Of one base unit.
  readonly unitCost: string | null;
  readonly value: string | null;
  readonly status: DataStatus;
  readonly why: ValueWhy | null;
};

type UnitCost = { readonly unitCost: string; readonly status: DataStatus };

// What is different today from the cost that is stored.
export type ItemChange = {
  readonly itemId: string;
  // Another cost, or another status. Not this, it is only another reason, or
  // the recipe of `today`.
  readonly isChanged: boolean;
  readonly unitCost: string | null;
  readonly status: DataStatus;
  readonly why: ValueWhy | null;
  // Of a preparation whose recipe is another one now: what it would cost with
  // that one.
  readonly today: UnitCost | null;
};

export type CostChanges = {
  // How many items have another cost or another status.
  readonly changed: number;
  // With all of them stored.
  readonly total: Pick<StockTotal, "value" | "known">;
  readonly items: readonly ItemChange[];
};

// The closed count right before another one, which starts from its costs.
export type PendingCount = {
  readonly id: string;
  readonly date: string;
  readonly changed: number;
};

// What left the stock of one item between two counts, in base units.
export type ItemUsage = {
  readonly itemId: string;
  readonly name: string;
  readonly unit: BaseUnit;
  readonly kind: ItemKind;
  readonly group: ItemGroup | null;
  // null: not counted, or in a package of unknown size.
  readonly opening: string | null;
  readonly closing: string | null;
  // null: a purchase of unknown size, never a smaller number.
  readonly bought: string | null;
  // opening + bought - closing. null: one of them is not known.
  readonly used: string | null;
  readonly unitCost: string | null;
  readonly value: string | null;
  readonly status: DataStatus;
  readonly why: ValueWhy | null;
  // The same in the period before. null: there was none.
  readonly before: {
    readonly used: string | null;
    readonly value: string | null;
    readonly status: DataStatus;
    readonly reason: ValueReason | null;
  } | null;
};

export type StockUsage = {
  // The count that starts the period, and the day of the one that ends it.
  readonly from: { readonly id: string; readonly date: string };
  readonly to: string;
  // The day the period before started. null: there was none.
  readonly before: string | null;
  readonly items: readonly ItemUsage[];
};

// All are asked for at the same time, and none waits for the other. null: it
// could not be calculated now.
export type StockValue = CostState & {
  readonly items: Promise<readonly ItemValue[] | null>;
  // "none": it is the first count, so no period ends in it.
  readonly usage: Promise<StockUsage | "none" | null>;
};

// If the costs a closed count has stored are still the ones of today.
export type CostState = {
  // Another one at each reading, so an old value never stays on the screen.
  readonly id: string;
  readonly total: Promise<StockTotal | null>;
  readonly changes: Promise<CostChanges | null>;
  // "none": there is nothing to update in the one before.
  readonly before: Promise<PendingCount | "none" | null>;
};
