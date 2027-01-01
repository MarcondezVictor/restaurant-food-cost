// The food cost in kitchen language: the sentences of each number, of what is
// missing, and of what was entered. The numbers come from the database (README,
// section 4). Pure: only relative imports, so `node --test` loads it.
import { compare, toDecimal, toFraction } from "../items/fraction.ts";
import { formatAmount, lowerFirst } from "../items/text.ts";
import { itemsCount } from "../inventory/text.ts";
import { signedMoney } from "../inventory/usage.ts";
import { whyPhrase } from "../inventory/value.ts";
import { ZERO } from "../purchases/rules.ts";
import { formatDay, formatMoney, listOf } from "../purchases/text.ts";
import { isTransfer, sourceOf } from "./entry.ts";
import { beverageOf, dayAfter, type PercentGap } from "./rules.ts";
import type {
  CostGroup,
  CostItem,
  Crossing,
  FoodCost,
  GroupCost,
  NewOutflow,
  Outflow,
  OutflowKind,
  Period,
  Reasons,
  Sales,
  Side,
} from "./types.ts";

export type View = "total" | CostGroup;

const sign = (value: string) => compare(toFraction(value)!, ZERO);
export const isNone = (value: string) => sign(value) === 0;

// ---------------------------------------------------------------------------
// What is entered
// ---------------------------------------------------------------------------

export const KIND_TEXT: Record<OutflowKind, { label: string; line: string }> = {
  staff_meal: {
    label: "Staff meals",
    line: "What the team ate and drank: kitchen, floor, managers and musicians.",
  },
  courtesy: {
    label: "Comp",
    line: "What a guest ate or drank for free.",
  },
  to_bar: {
    label: "Kitchen to bar",
    line: "Food that went into drinks, like lime in a juice.",
  },
  to_kitchen: {
    label: "Bar to kitchen",
    line: "Drinks that went into food, like wine in a sauce.",
  },
};

export const OUTFLOWS = "Staff meals, comps and transfers";
export const NOT_WASTE = "What went bad does not go here.";
export const AT_COST = "What it cost the house, not the menu price.";

const WHERE: Partial<Record<OutflowKind, string>> = {
  to_bar: "went to the bar",
  to_kitchen: "went to the kitchen",
};

export const amountQuestion = (kind: OutflowKind, name: string) =>
  `How much ${lowerFirst(name)} ${WHERE[kind] ?? "left the stock"}?`;

export const costQuestion = (kind: OutflowKind, group: CostGroup | null) =>
  isTransfer(kind)
    ? `How much did the ${kind === "to_bar" ? "food" : "beverage"} that ${WHERE[kind]} cost?`
    : `How much did the ${group === "beverage" ? "beverage" : "food"} cost?`;

// "12 units of egg", "Beverage", "Value only".
export function outflowLine({ item, from, kind }: Outflow): string {
  if (item)
    return `${formatAmount(toFraction(item.quantity)!, item.unit)} of ${lowerFirst(item.name)}`;
  if (isTransfer(kind)) return "Value only";
  return from === "beverage" ? "Beverage" : "Food";
}

// After saving. `name`: of the ingredient.
export function enteredMessage(one: NewOutflow, name: string | null): string {
  const what =
    "value" in one
      ? formatMoney(one.value)
      : `${formatAmount(toFraction(one.quantity)!, one.unit)} of ${lowerFirst(name!)}`;
  return `Added: ${lowerFirst(KIND_TEXT[one.kind].label)}, ${what}.`;
}

export const outflowsCount = (count: number) =>
  count === 1 ? "1 entry" : `${count} entries`;

// With the period answered, a hole there would not be noticed.
export const takenOutMessage = (isConfirmed: boolean) =>
  isConfirmed
    ? "Entry removed. This period still says “That is all”."
    : "Entry removed.";

// ---------------------------------------------------------------------------
// The number
// ---------------------------------------------------------------------------

export const VIEWS: Record<View, { label: string; what: string }> = {
  total: { label: "Total", what: "the food and beverage" },
  food: { label: "Food", what: "the food" },
  beverage: { label: "Beverage", what: "the beverage" },
};

export const soldMeaning = (view: View, from: string, to: string) =>
  `The cost of ${VIEWS[view].what} that went to sales, from ${from} to ${to}. What went bad or was lost is still in it.`;

// "Missing: the value of 2 ingredients. Without them, what was used from stock
// adds up to R$ 807.34."
export function missingPhrase({
  consumed,
  known,
  noValue,
}: Pick<GroupCost, "consumed" | "known" | "noValue">): string {
  if (consumed !== null || noValue === 0)
    return "Missing: the cost of an ingredient you added.";
  const said = `Missing: the value of ${itemsCount(noValue)}.`;
  return isNone(known)
    ? said
    : `${said} Without ${noValue === 1 ? "it" : "them"}, what was used from stock adds up to ${signedMoney(known)}.`;
}

// What crossed is of both groups.
export const isOf = (
  view: View,
  { kind, from }: Pick<Outflow, "kind" | "from">,
) => view === "total" || isTransfer(kind) || from === view;

// More went out without a sale than what left the stock.
export const isTooMuch = (
  cost: Pick<FoodCost, "total" | "groups" | "outflows">,
  view: View,
): boolean => {
  const one = view === "total" ? cost.total : cost.groups[view];
  return (
    (one?.sold != null && sign(one.sold) < 0) ||
    cost.outflows.some((other) => other.isTooMuch && isOf(view, other))
  );
};

// After "Estimated: ". What a person can do now comes first. On the food cost
// screen each one is asked below the number; elsewhere (`isBelow` false) the
// sentence ends without pointing there.
export function soldReason(cost: Reasons, view: View, isBelow = true): string {
  const below = (where: string) => (isBelow ? ` ${where}` : "");
  if (isTooMuch(cost, view))
    return "more left without a sale than the stock lost. Check the entries.";
  if (view !== "total" && cost.crossings.some((one) => one.isCertain))
    return `a transfer between kitchen and bar is not added.${below("See below.")}`;
  if (!cost.isConfirmed) return `is everything added?${below("Answer below.")}`;
  const open = cost.items.filter(({ gap }) => gap.kind === "no_group").length;
  if (open > 0)
    return `say if ${itemsCount(open)} ${open === 1 ? "is" : "are"} food or beverage.${below("See below.")}`;
  const one = view === "total" ? cost.total : cost.groups[view];
  return one && one.estimated > 0
    ? `the value of ${itemsCount(one.estimated)} is not certain.${below("See the reason below.")}`
    : "the cost of an added ingredient is not certain.";
}

// ---------------------------------------------------------------------------
// The home
// ---------------------------------------------------------------------------

// With no period, what is missing and what to do.
export const noPeriodPhrase = (hasClosed: boolean) =>
  hasClosed
    ? "Finish the next count to see the cost. It shows between two finished counts."
    : "Count the stock to start. The cost shows between two finished counts.";

export const GROUP_LABEL: Record<CostGroup | "none", string> = {
  food: "Food",
  beverage: "Beverage",
  none: "No group",
};

// The lines of the card, by the group of what was sold. null: the total is
// the only one, so the card already says it. What has no group shows only
// when something of it was sold: an item with none left is not news.
export function groupLines(
  cost: Pick<FoodCost, "groups" | "noGroup">,
): { key: string; label: string; cost: GroupCost }[] | null {
  const { noGroup } = cost;
  const lines = [
    ...(["food", "beverage"] as const).flatMap((group) => {
      const one = cost.groups[group];
      return one ? { key: group, label: GROUP_LABEL[group], cost: one } : [];
    }),
    ...(noGroup && !(noGroup.sold !== null && isNone(noGroup.sold))
      ? [{ key: "none", label: GROUP_LABEL.none, cost: noGroup }]
      : []),
  ];
  return lines.length > 1 ? lines : null;
}

export const topMeaning = (from: string, to: string) =>
  `What was used from stock from ${from} to ${to}, in money: the ingredients that weighed most. Staff meals and comps are still in it.`;

// Under the table: what has no value could be the biggest one.
export const noValueLine = (count: number) =>
  count === 1
    ? "1 ingredient with no value was left out. Tap to see."
    : `${count} ingredients with no value were left out. Tap to see.`;

// What moved between the two groups, in one of them. null: nothing.
export function transferLine(
  view: View,
  transfer: string | null,
): { label: string; isIn: boolean; value: string | null } | null {
  if (view === "total" || (transfer !== null && isNone(transfer))) return null;
  if (transfer === null)
    return {
      label: "Transfers between kitchen and bar",
      isIn: true,
      value: null,
    };
  const isIn = sign(transfer) > 0;
  const other = view === "food" ? "bar" : "kitchen";
  return {
    label: isIn ? `From the ${other}` : `To the ${other}`,
    isIn,
    value: isIn ? transfer : transfer.replace("-", ""),
  };
}

export const notItemsPhrase = (value: string): string | null =>
  sign(value) > 0
    ? `${formatMoney(value)} of purchases that are not ingredients was left out.`
    : null;

export const NOT_THE_LIST =
  "It may not match the sum of “What was used from stock”: this also counts the money of what the house made and still keeps, and an invoice added after the count.";

// ---------------------------------------------------------------------------
// What is missing or uncertain
// ---------------------------------------------------------------------------

export const dayOfSide = (period: Period, side: Side) =>
  side === "opening" ? period.opening : period.closing;

// "Was there any" on the first day, "was any left" on the last one. `step`
// is the id in the address.
export const NO_LINE: Record<
  Side,
  {
    step: string;
    ask: (name: string, day: string) => string;
    yes: string;
    no: string;
    why: string;
  }
> = {
  opening: {
    step: "tinha",
    ask: (name, day) => `Was there any ${name} on ${day}?`,
    yes: "There was some",
    no: "There was none",
    why: "it was added after it, or it was not on the list",
  },
  closing: {
    step: "ficou",
    ask: (name, day) => `Was any ${name} left on ${day}?`,
    yes: "Some was left",
    no: "None was left",
    why: "it left the list before it",
  },
};

export function gapPhrase(
  { itemId, isMissing, gap }: CostItem,
  period: Period,
  today: string,
): string {
  switch (gap.kind) {
    case "no_line": {
      const day = formatDay(dayOfSide(period, gap.side), today);
      return `Not in the count of ${day}. Tap to say if ${gap.side === "opening" ? "there was any" : "any was left"}.`;
    }
    case "count": {
      const day = formatDay(dayOfSide(period, gap.side), today);
      return gap.isSize
        ? `Missing: the size of the package counted on ${day}. Tap to answer.`
        : `Not counted on ${day}. Tap to count.`;
    }
    case "no_group":
      return "Missing: food or beverage. Tap to answer.";
    case "why":
      return gap.why
        ? whyPhrase(
            { itemId, status: isMissing ? "missing" : "simulated" },
            gap.why,
          )
        : "Missing: the cost. Tap to see.";
  }
}

// ---------------------------------------------------------------------------
// A transfer that was not entered
// ---------------------------------------------------------------------------

const IS: Record<CostGroup, string> = { food: "food", beverage: "beverage" };

// "Lime juice is beverage and uses Lime, which is food."
export function crossingPhrase({ name, into, kind }: Crossing): string {
  const from = sourceOf(kind)!;
  const to = from === "food" ? "beverage" : "food";
  const many = into.length > 1;
  return `${listOf(into)} ${many ? "are" : "is"} ${IS[to]} and ${many ? "use" : "uses"} ${name}, which is ${IS[from]}.`;
}

// Nobody knows if some was made in the period.
export const maybePhrase = (one: Crossing) =>
  `${crossingPhrase(one)} If some was made in this period, add what ${WHERE[one.kind]}.`;

// ---------------------------------------------------------------------------
// The sales, and the food cost as a percentage of them (issue 113)
// ---------------------------------------------------------------------------

export const CMV = "Food cost";

// "28.4%": one decimal, stored in full.
export const formatPercent = (percent: string, decimals = 1) =>
  `${toDecimal(toFraction(percent)!, decimals)}%`;

// The days to add up in the POS: from the day after the opening count to the
// day of the closing count.
export const salesDays = (period: Period, today: string) =>
  `${formatDay(dayAfter(period.opening), today)} to ${formatDay(period.closing, today)}`;

export const salesQuestion = (period: Period, today: string) =>
  `How much did the house sell from ${salesDays(period, today)}?`;
export const SALES_OUT = "Without the service charge and the cover charge.";
export const SPLIT_QUESTION = "Split food and beverage?";
export const FOOD_QUESTION = "How much was food?";

export const restLine = (beverage: string) =>
  `Beverage: ${formatMoney(beverage)}, the rest.`;

export const aboveSalesPhrase = (percent: string) =>
  `The cost is more than the sales (${formatPercent(percent, 0)}). Check the total you typed.`;

const SALES_OF: Record<View, string> = {
  total: "Sales",
  food: "Food sales",
  beverage: "Beverage sales",
};

// Under the percentage: what it was divided by.
export const salesMeaning = (view: View, sales: string) =>
  `${SALES_OF[view]}: ${formatMoney(sales)}.`;

// Where there is no percentage, what is missing. `canSplit` false: the period
// has one group and items with no group, and the sales screen does not ask to
// split until those items have one.
export function percentGapPhrase(
  gap: PercentGap,
  view: View,
  canSplit = true,
): string {
  switch (gap) {
    case "no_sales":
      return "Missing: the sales.";
    case "not_split":
      return canSplit
        ? "Split the sales to see it."
        : "Say first which ingredients are food or beverage. Then the sales can be split.";
    case "no_sales_here":
      return `No ${view === "beverage" ? "beverage" : "food"} sales in the period.`;
    case "no_sold":
      return "Missing: the cost of the period.";
  }
}

// The row of the period that opens the sales.
export function salesLine(sales: Sales | null): string {
  if (sales === null) return "Not typed yet. Tap to type.";
  if (sales.food === null)
    return `${formatMoney(sales.total)}, food and beverage not split.`;
  return `${formatMoney(sales.total)}: food ${formatMoney(sales.food)} and beverage ${formatMoney(beverageOf(sales.total, sales.food))}.`;
}

// The period changed while the sales were typed: they are asked again.
export const daysChangedMessage = (period: Period, today: string) =>
  `The days changed while you were typing: now from ${salesDays(period, today)}. Check the sales of these days.`;

export const SALES_SAVED = "Sales saved.";
export const SALES_UNDONE = "Sales undone.";
