// What a closed count is worth, in kitchen language: the sentences of the
// total and of each item, and where each answer is given. The numbers come
// from the database (README, section 5). Pure: only relative imports, so
// `node --test` loads it.
import { compare, toFraction } from "../items/fraction.ts";
import { GROUPS } from "../items/summary.ts";
import { formatAmount, lowerFirst } from "../items/text.ts";
import type { BaseUnit, ItemGroup } from "../items/types.ts";
import { ZERO } from "../purchases/rules.ts";
import { costPhrase, formatMoney } from "../purchases/text.ts";
import { recipeGap } from "../recipes/text.ts";
import { itemsCount, NONE_LEFT } from "./text.ts";
import type {
  CostChanges,
  GroupValue,
  ItemChange,
  ItemValue,
  StockTotal,
  ValueReason,
  ValueWhy,
} from "./types.ts";

const isZero = (value: string) => compare(toFraction(value)!, ZERO) === 0;

// ---------------------------------------------------------------------------
// The total
// ---------------------------------------------------------------------------

// What is out of the total, with what the rest adds up to: one sentence, also
// when something was not counted and something else has no value.
export function partialPhrase({
  notCounted,
  noValue,
  known,
  estimated,
}: Pick<StockTotal, "notCounted" | "noValue" | "known" | "estimated">): string {
  const counted =
    notCounted > 0 &&
    `${itemsCount(notCounted)} ${notCounted === 1 ? "was not counted" : "were not counted"}`;
  const worth =
    noValue > 0 &&
    `${counted ? noValue : itemsCount(noValue)} ${noValue === 1 ? "has" : "have"} no value yet`;
  const out = [counted, worth].filter(Boolean).join(" and ");
  if (isZero(known)) return `${out}.`;
  const without = notCounted + noValue === 1 ? "Without it" : "Without them";
  return `${out}. ${without}, the stock adds up to ${formatMoney(known)}${estimated > 0 ? ", part of it estimated" : ""}.`;
}

// After "Estimated: ".
export const estimatedPhrase = (estimated: number) =>
  estimated === 1
    ? "the value of 1 ingredient is not certain. See the reason by ingredient."
    : `the value of ${estimated} ingredients is not certain. See the reason by ingredient.`;

const ORDER: readonly (ItemGroup | null)[] = [
  "food",
  "beverage",
  "other",
  null,
];

export const inOrder = (groups: readonly GroupValue[]) =>
  [...groups].sort((a, b) => ORDER.indexOf(a.group) - ORDER.indexOf(b.group));

export const groupName = (group: ItemGroup | null): string =>
  group === null
    ? "No group"
    : group === "other"
      ? "Other"
      : GROUPS[group].label;

// ---------------------------------------------------------------------------
// What changed after it closed
// ---------------------------------------------------------------------------

// `count`: "this count", "the count of 31 Oct".
export const changedPhrase = (changed: number, count = "this count") =>
  `The cost of ${itemsCount(changed)} changed after ${count} closed.`;

const sameMoney = (one: string, other: string) =>
  formatMoney(one) === formatMoney(other);

// After a correction or an update: what it was worth when it closed. null: the
// same as now.
export function closingPhrase({
  value,
  known,
  closing,
}: Pick<StockTotal, "value" | "known" | "closing">): string | null {
  if (!closing) return null;
  if (closing.value !== null)
    return value !== null && sameMoney(value, closing.value)
      ? null
      : `When it closed: ${formatMoney(closing.value)}.`;
  return value === null && sameMoney(known, closing.known)
    ? null
    : `When it closed, what could be added up was ${formatMoney(closing.known)}.`;
}

// What the update does to the total. With something out of it before or after,
// only what could be added up is compared, and it says so.
export function updatePhrase(
  now: Pick<StockTotal, "value" | "known">,
  next: CostChanges["total"],
): string {
  if (now.value !== null && next.value !== null)
    return sameMoney(now.value, next.value)
      ? `The stock stays at ${formatMoney(now.value)}.`
      : `The stock goes from ${formatMoney(now.value)} to ${formatMoney(next.value)}.`;
  if (sameMoney(now.known, next.known))
    return `What can be added up stays at ${formatMoney(now.known)}.`;
  return `What can be added up goes from ${formatMoney(now.known)} to ${formatMoney(next.known)}.`;
}

// What is stored after the update.
export function updatedMessage({
  value,
  known,
}: Pick<StockTotal, "value" | "known">): string {
  return value === null
    ? `Value updated. What can be added up is ${formatMoney(known)}.`
    : `Value updated. The stock is worth ${formatMoney(value)}.`;
}

const costOf = (cost: string, unit: BaseUnit) =>
  costPhrase(toFraction(cost)!, unit);

// One item in the list, next to the cost that is still stored.
export function changePhrase(
  { unitCost }: Pick<ItemValue, "unitCost">,
  next: Pick<ItemChange, "unitCost" | "status">,
  unit: BaseUnit,
): string {
  if (next.unitCost === null)
    return "Changed after it closed: today the cost is not known.";
  const cost = costOf(next.unitCost, unit);
  if (unitCost === null) return `The cost is known now: ${cost}.`;
  return cost === costOf(unitCost, unit)
    ? `Changed after it closed: the cost is now ${next.status === "simulated" ? "estimated" : "certain"}.`
    : `Changed after it closed: now ${cost}.`;
}

// A preparation whose recipe is another one now.
export function recipePhrase(
  { unitCost }: Pick<ItemValue, "unitCost">,
  today: NonNullable<ItemChange["today"]>,
  unit: BaseUnit,
): string {
  const cost = costOf(today.unitCost, unit);
  return unitCost !== null && cost === costOf(unitCost, unit)
    ? `Today it would be the same, ${cost}, ${today.status === "simulated" ? "but estimated" : "and not estimated"}.`
    : `Today it would be ${cost}.`;
}

// ---------------------------------------------------------------------------
// By item
// ---------------------------------------------------------------------------

export const ranOut = ({ quantity }: Pick<ItemValue, "quantity">) =>
  quantity !== null && isZero(quantity);

// Worth something, or nobody knows, and in no group: food and beverage are
// uncertain because of it.
export const needsGroup = ({ group, value }: ItemValue) =>
  group === null && (value === null || !isZero(value));

// With no value first, then the estimates, then the rest. In each one, from
// the most expensive to the cheapest.
export function byWeight<T extends ItemValue>(values: readonly T[]): T[] {
  const level = (one: T) =>
    one.value === null
      ? 0
      : one.status === "simulated" || needsGroup(one)
        ? 1
        : 2;
  return [...values].sort(
    (a, b) =>
      level(a) - level(b) ||
      compare(toFraction(b.value ?? "0")!, toFraction(a.value ?? "0")!),
  );
}

// "42 kg × R$ 62.00 per kilo", "None left". null: not counted, or in a package
// of unknown size.
export function valueLine(
  { quantity, unitCost }: Pick<ItemValue, "quantity" | "unitCost">,
  unit: BaseUnit,
): string | null {
  if (quantity === null) return null;
  if (isZero(quantity)) return NONE_LEFT;
  const amount = formatAmount(toFraction(quantity)!, unit);
  return unitCost === null
    ? amount
    : `${amount} × ${costPhrase(toFraction(unitCost)!, unit)}`;
}

// Why it has no value or is an estimate, and what a tap does about it. A
// guessed size never says "answer": the quantity was stored with it, so a
// new answer does not change it. Counting again does.
export function whyPhrase(
  { itemId, status }: Pick<ItemValue, "itemId" | "status">,
  why: ValueWhy,
): string {
  const { reason, ofCount, item, size } = why;
  const isOther = item.id !== itemId;
  const of = isOther ? ` of “${item.name}”` : "";
  const answer = "Tap to answer.";
  const say = (): [sentence: string, tap: string] => {
    switch (reason) {
      case "not_counted":
        return ["Not counted.", "Tap to count."];
      case "count_size":
        return ["Missing: the size of the package counted.", answer];
      case "purchase_size":
        return [
          size
            ? `${size.replace(/\.$/, "")}${of}.`
            : `Missing: the size of a purchase${of}.`,
          answer,
        ];
      case "in_doubt":
        return [`A purchase${of} has a question with no answer.`, answer];
      case "no_purchase":
        return [`Missing: an invoice${of}.`, "Tap to add."];
      case "no_recipe":
        return [`Missing: the recipe${of}.`, answer];
      case "no_yield":
        return [`Missing: how much the recipe${of} makes.`, answer];
      case "yield_size":
        return [
          `Missing: the size of the package the recipe${of} is measured in.`,
          "Tap to see.",
        ];
      case "recipe_quantity":
        return [
          `Missing: how much of an ingredient goes in the recipe${of}.`,
          "Tap to see.",
        ];
      case "loss":
        return [`Missing: how much${of} is thrown away.`, answer];
      case "more_than_bought":
        return [
          `There is more${of} than came in. Is an invoice missing?`,
          "Tap to add.",
        ];
      case "later_price":
        return [
          `Missing: an older invoice${of}. The price of the first purchase after it was used.`,
          "Tap to add.",
        ];
      case "guess":
        return ofCount
          ? ["The counted quantity is a guess.", "Tap to correct the count."]
          : [
              item.kind === "prepared"
                ? `The recipe${of} uses a guess.`
                : `The cost${of} uses a guess.`,
              "Tap to see.",
            ];
    }
  };
  const [sentence, tap] = say();
  const estimated = sentence.startsWith("Missing:")
    ? `Estimated. ${sentence}`
    : `Estimated: ${lowerFirst(sentence)}`;
  return `${status === "simulated" ? estimated : sentence} ${tap}`;
}

// Where the answer is given. `step`: the question of the item about a purchase
// with no size. `invoice`: the one in doubt, inside Purchases.
export function pathOf(
  base: string,
  reason: ValueReason,
  itemId: string,
  { step, invoice }: { step: string | null; invoice: string | null },
): string {
  const item = `${base}/insumos/${itemId}`;
  switch (reason) {
    case "purchase_size":
      return step ? `${item}?passo=${step}` : item;
    case "in_doubt":
      return invoice ? `${base}/compras/${invoice}` : item;
    case "no_purchase":
    case "more_than_bought":
    case "later_price":
      return `${base}/compras/lancar`;
    case "no_recipe":
      return item + recipeGap(null)!.path;
    case "no_yield":
      return item + recipeGap({ hasYield: false })!.path;
    case "loss":
      return `${item}?passo=perda`;
    default:
      // The screen of the item says what is missing, or what is a guess.
      return item;
  }
}
