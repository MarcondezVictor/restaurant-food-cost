import type { DataStatus } from "../../lib/data-status.ts";
import type { Fraction } from "./fraction.ts";

export type ItemKind = "purchased" | "prepared";
// What its cost is part of. "other" (cleaning, disposables) is never food cost.
export type ItemGroup = "food" | "beverage" | "other";
export type BaseUnit = "g" | "ml" | "un";
// What a person may type; kg and L are turned into g and ml.
export type MeasureUnit = BaseUnit | "kg" | "L";

// A number as it arrives (database, screen or another rule), with its status.
export type Input = {
  readonly value: number | string | Fraction | null;
  readonly status: DataStatus;
};

// A number as a rule returns it: there is a value, or it is missing. Never
// zero in place of unknown.
export type Amount =
  | {
      readonly value: Fraction;
      readonly status: Exclude<DataStatus, "missing">;
    }
  | { readonly value: null; readonly status: "missing" };

export type Item = {
  readonly id: string;
  readonly name: string;
  readonly kind: ItemKind;
  readonly baseUnit: BaseUnit;
  // Weight or volume of one unit. Only for items in "un".
  readonly unitSize: (Input & { readonly unit: "g" | "ml" | null }) | null;
  // Percent thrown away before use, 0 to 90.
  readonly loss: Input;
};

export type ItemPackage = {
  readonly id: string;
  readonly quantity: Input;
  // The package inside, or null for the base unit.
  readonly ofPackageId: string | null;
};

export type Purchase = {
  // Day of the purchase, YYYY-MM-DD.
  readonly date: string;
  // What the line cost (its net value and its part of the freight, taxes and
  // discount of the invoice), not a price per package: R$ 10.00 for 3 packages
  // stays exact.
  readonly netTotal: Input;
  // In base units, as stored on the line when it was saved (ADR 0012, rule 7).
  readonly quantity: Input;
};

export type Recipe = {
  // In base units of the preparation. From portions: multiplyAmounts().
  readonly yield: Input;
  readonly lines: readonly {
    readonly itemId: string;
    // In base units of the input.
    readonly quantity: Input;
    // false: already clean, so the loss of the input applies. true: what is
    // thrown away is already in the yield, and counting it twice is a mistake.
    readonly beforeCleaning: boolean;
  }[];
};

// Everything a cost may need, by item id.
export type CostData = {
  readonly items: ReadonlyMap<string, Item>;
  readonly purchases: ReadonlyMap<string, readonly Purchase[]>;
  readonly recipes: ReadonlyMap<string, Recipe>;
};

// last: the last purchase, for recipes. average: the weighted average, for stock.
export type CostBasis = "last" | "average";

// ---------------------------------------------------------------------------
// Screens
// ---------------------------------------------------------------------------

// An item in the list, with its sentences ready to show.
export type ListedItem = {
  readonly id: string;
  readonly name: string;
  // "Comprado · conta em bandeja"
  readonly line: string;
  readonly kind: ItemKind;
  // "a perda", with the question that answers it: one of the screen of the
  // item, or a screen under it ("/receita").
  readonly missing: readonly ((
    { readonly target: string } | { readonly path: string }
  ) & { readonly label: string })[];
};

// An item as the modules that point to it need it: active or archived, with
// every package it has or had.
export type LinkedItem = {
  readonly id: string;
  readonly name: string;
  readonly kind: ItemKind;
  readonly archived: boolean;
  readonly baseUnit: BaseUnit;
  readonly loss: Input;
  // How the size of one unit was given; null when it is not known.
  readonly unitSizeUnit: "g" | "ml" | null;
  readonly unitSize: Item["unitSize"];
  // The package it is counted in; null: in the base unit.
  readonly countPackageId: string | null;
  readonly packages: readonly (ItemPackage & {
    readonly name: string;
    readonly archived: boolean;
  })[];
};

export type ItemActionResult =
  { status: "ok"; message: string } | { status: "error"; message: string };

export type SaveItemResult =
  | ItemActionResult
  // This draft was saved before, with other answers: `saved` says which.
  | { status: "already-saved"; message: string; saved: string[] }
  // The draft cannot be saved at all: the person has to start again.
  | { status: "unusable"; message: string };

// What the undo of a change sends back: column → value, as in changes.ts.
export type Undo = {
  readonly target: string;
  readonly seen: Record<string, string | null>;
  readonly back: Record<string, string | null>;
};

export type ChangeResult =
  // Without `undo` the answer was already that one.
  | { status: "ok"; message: string; undo?: Undo }
  // Someone else changed it first. Nothing was written.
  | { status: "conflict"; message: string }
  | { status: "error"; message: string };

// Packages taken out or brought back. The undo takes the same `packageIds`.
export type ChangePackagesResult =
  | { status: "ok"; message: string; packageIds: string[] }
  | { status: "error"; message: string };

export type AddPackageResult =
  | { status: "ok"; message: string; packageId: string }
  | { status: "conflict"; message: string }
  | { status: "error"; message: string };
