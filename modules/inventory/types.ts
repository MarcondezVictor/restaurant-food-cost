import type { DataStatus } from "../../lib/data-status.ts";
import type { BaseUnit, Input, LinkedItem } from "../items/types.ts";

// What was typed for one item in one place, as save_count_lines() takes it:
// package id → closed packages, and LOOSE → what is open or loose, in the base
// unit of the item. Plain decimals. {loose: "0"} is "Acabou"; with nothing in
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

// One item in one place of a count. `placeId` null: in no place. With no
// amounts it was not counted.
export type SavedLine = {
  readonly itemId: string;
  readonly placeId: string | null;
  readonly amounts: readonly StoredAmount[];
};

export type StockCount = {
  readonly id: string;
  readonly date: string;
  readonly finished: boolean;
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
  readonly why: "changed" | "placed" | "unit";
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
