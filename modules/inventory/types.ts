import type { Input } from "../items/types.ts";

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
