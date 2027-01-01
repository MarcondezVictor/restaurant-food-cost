import type { DataStatus } from "../../lib/data-status.ts";
import type { CostState, ValueWhy } from "../inventory/types.ts";
import type { BaseUnit } from "../items/types.ts";

// public.stock_outflow_kind
export type OutflowKind = "staff_meal" | "courtesy" | "to_bar" | "to_kitchen";

// "Outra coisa" is not in the food cost.
export type CostGroup = "food" | "beverage";

// Money is a decimal text. null: something in it has no value.
export type GroupCost = {
  readonly opening: string | null;
  readonly bought: string | null;
  readonly closing: string | null;
  // opening + bought - closing
  readonly consumed: string | null;
  readonly consumedStatus: DataStatus;
  // What could be added up. Shown only with what is out of it.
  readonly known: string;
  readonly noValue: number;
  readonly estimated: number;
  readonly staff: string | null;
  readonly courtesy: string | null;
  // What came from the other group, less what went to it.
  readonly transfer: string | null;
  // consumed - staff - courtesy + transfer
  readonly sold: string | null;
  readonly soldStatus: DataStatus;
  // Of this group (issue 113). null: nothing typed, or not typed apart.
  readonly sales: string | null;
  // sold × 100 ÷ sales, in full. null: no percentage (rules.ts, percentGap).
  readonly percent: string | null;
  // At best `informed`: the sales are typed by hand.
  readonly percentStatus: DataStatus;
};

// The sales typed for a period, with no service charge and no cover charge.
// Beverage is total − food.
export type Sales = {
  readonly id: string;
  readonly total: string;
  // null: only the total was typed.
  readonly food: string | null;
};

// One entry. A value at cost, or an ingredient and how much of it.
export type Outflow = {
  readonly id: string;
  readonly kind: OutflowKind;
  readonly date: string;
  // The group it leaves. null: the ingredient lost its group since.
  readonly from: CostGroup | null;
  readonly item: {
    readonly name: string;
    readonly unit: BaseUnit;
    readonly quantity: string;
  } | null;
  // null: the ingredient has no cost, or no count closed the period yet.
  readonly value: string | null;
  readonly status: DataStatus;
  // More of this ingredient was entered than what left the stock.
  readonly isTooMuch: boolean;
};

export type Side = "opening" | "closing";

// What is missing or uncertain in one item, and where it is answered.
export type Gap =
  // It has no line in that count: there was none, or nobody said.
  | { readonly kind: "no_line"; readonly side: Side }
  // It has a line, not counted or in a package of unknown size.
  | {
      readonly kind: "count";
      readonly side: Side;
      readonly isSize: boolean;
    }
  | { readonly kind: "no_group" }
  | { readonly kind: "why"; readonly why: ValueWhy | null };

export type CostItem = {
  readonly itemId: string;
  readonly name: string;
  readonly group: CostGroup | null;
  // Not missing: it is an estimate, or has no group.
  readonly isMissing: boolean;
  readonly gap: Gap;
};

// An ingredient of one group that goes in a preparation of the other, with no
// transfer entered.
export type Crossing = {
  readonly itemId: string;
  readonly name: string;
  readonly kind: Extract<OutflowKind, "to_bar" | "to_kitchen">;
  readonly into: readonly string[];
  // Some of the preparation was made in the period. Not this, it was only in
  // the stock, and nobody knows.
  readonly isCertain: boolean;
};

// The count that starts a period, and the two days.
export type Period = {
  readonly openingId: string;
  readonly opening: string;
  readonly closing: string;
};

export type FoodCost = {
  readonly period: Period;
  readonly total: GroupCost;
  // Only the ones with something in them.
  readonly groups: Readonly<Partial<Record<CostGroup, GroupCost>>>;
  // What nobody said if it is food or beverage. null: there is nothing.
  readonly noGroup: GroupCost | null;
  // A person said that every entry of the period is there.
  readonly isConfirmed: boolean;
  // Bought with only a description, so out of everything.
  readonly notItems: string;
  // null: nothing typed for these days.
  readonly sales: Sales | null;
  // Only what is missing or uncertain, by name.
  readonly items: readonly CostItem[];
  // Newest first.
  readonly outflows: readonly Outflow[];
  readonly crossings: readonly Crossing[];
  readonly costs: CostState;
};

// What says why a sold is an estimate (soldReason): of FoodCost, or of the
// home, where `items` are only the ones with no group.
export type Reasons = Pick<
  FoodCost,
  "total" | "groups" | "isConfirmed" | "outflows" | "crossings"
> & { readonly items: readonly Pick<CostItem, "gap">[] };

// One of the ingredients that weighed most in a period.
export type TopItem = {
  readonly itemId: string;
  readonly name: string;
  readonly group: CostGroup | null;
  // What left the stock, in money: more than zero.
  readonly consumed: string;
  readonly status: DataStatus;
};

// The food cost on the home: the period of the last closed count.
export type HomeCost =
  // No period yet. `hasClosed`: one count is closed, the next one opens it.
  | { readonly kind: "none"; readonly hasClosed: boolean }
  | {
      readonly kind: "period";
      // The count that ends it.
      readonly countId: string;
      readonly cost: Reasons & Pick<FoodCost, "period" | "noGroup" | "sales">;
      // Most first, at most 5. An item with no value is not here: the total
      // says how many there are (`noValue`).
      readonly top: readonly TopItem[];
    };

// What a person enters. "food" and "beverage": a value of that group, and for
// a transfer the value has no group to say.
export type NewOutflow = {
  readonly id: string;
  readonly kind: OutflowKind;
  readonly date: string;
} & (
  | { readonly group: CostGroup | null; readonly value: string }
  | {
      readonly itemId: string;
      readonly unit: BaseUnit;
      readonly quantity: string;
    }
);

// An ingredient that can be entered.
export type Choice = {
  readonly id: string;
  readonly name: string;
  readonly unit: BaseUnit;
  readonly isMade: boolean;
  // null: it is answered first.
  readonly group: CostGroup | null;
};

// What the sales screen needs (queries.ts, getSalesForm).
export type SalesForm = {
  readonly period: Period;
  readonly sales: Sales | null;
  // The sold of the total. null: it has no value.
  readonly sold: string | null;
  // Food and beverage both have something: the split is asked.
  readonly canSplit: boolean;
};

export type CmvResult =
  { status: "ok"; message: string } | { status: "error"; message: string };

export type SalesResult =
  | { status: "ok"; id: string; message: string }
  | { status: "error"; message: string };
