// The sales of a period and the food cost as a percentage of them (issue 113): what
// is typed, and what is missing when there is no percentage. The percentage
// itself comes from the database (food_cost_result). Pure: only relative
// imports, so `node --test` loads it.
import {
  compare,
  divide,
  multiply,
  toDecimal,
  toFraction,
} from "../items/fraction.ts";
import type { Checked } from "../items/wizard.ts";
import { parseTyped } from "../items/text.ts";
import { minus, ZERO } from "../purchases/rules.ts";
import type { CostGroup, GroupCost, Sales } from "./types.ts";

const ok = <T>(value: T) => ({ ok: true, value }) as const;
const fail = (message: string) => ({ ok: false, message }) as const;

// The same limit as the database (food_cost_sales.total).
const MAX_SALES = toFraction("100000000")!;
const HUNDRED = toFraction(100)!;

// "110.000,00" → "110000.00". Never rounds: the third decimal is a typing
// mistake.
function readSales(text: string, empty: string): Checked<string> {
  if (text.trim() === "") return fail(empty);
  const decimal = parseTyped(text);
  const value = decimal === null ? null : toFraction(decimal);
  if (!value)
    return fail(
      "Escreva só o valor, com vírgula nos centavos, como 110.000,00.",
    );
  if ((decimal!.split(".")[1]?.replace(/0+$/, "").length ?? 0) > 2)
    return fail("O valor tem no máximo 2 casas depois da vírgula.");
  if (compare(value, MAX_SALES) > 0)
    return fail("Esse valor é grande demais. Confira os números.");
  return ok(toDecimal(value, 2));
}

// The total of the period: above zero.
export function checkSales(text: string): Checked<string> {
  const sales = readSales(text, "Escreva quanto a casa vendeu.");
  return sales.ok && compare(toFraction(sales.value)!, ZERO) === 0
    ? fail("As vendas precisam ser maiores que zero.")
    : sales;
}

// Of the total, what was food: from zero to the total.
export function checkFood(text: string, total: string): Checked<string> {
  const food = readSales(
    text,
    "Escreva quanto foi de comida. Se não teve, escreva 0.",
  );
  return food.ok && compare(toFraction(food.value)!, toFraction(total)!) > 0
    ? fail("A comida deu mais que o total. Confira os dois.")
    : food;
}

// Beverage is the rest, so the two always add up to the total.
export const beverageOf = (total: string, food: string) =>
  toDecimal(minus(toFraction(total)!, toFraction(food)!), 2);

// A day as the database writes it: "2026-12-20", and one that exists.
export function isDay(day: unknown): day is string {
  if (typeof day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const date = new Date(`${day}T00:00:00Z`);
  return (
    !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === day
  );
}

const UNREADABLE =
  "Não deu para ler as vendas. Atualize a tela e tente de novo.";

// What the server reads: { total, food, opening, closing }. The numbers as
// typed or as decimals, food null when only the total was typed, and the two
// days of the period the screen asked about: the database refuses them when
// the period has other days now.
export function readSalesInput(input: {
  total?: unknown;
  food?: unknown;
  opening?: unknown;
  closing?: unknown;
}): Checked<Omit<Sales, "id"> & { opening: string; closing: string }> {
  const { opening, closing } = input;
  if (typeof input.total !== "string" || !isDay(opening) || !isDay(closing))
    return fail(UNREADABLE);
  const total = checkSales(input.total);
  if (!total.ok) return total;
  const days = { opening, closing };
  if (input.food === null || input.food === undefined)
    return ok({ total: total.value, food: null, ...days });
  if (typeof input.food !== "string") return fail(UNREADABLE);
  const food = checkFood(input.food, total.value);
  return food.ok ? ok({ total: total.value, food: food.value, ...days }) : food;
}

// sold × 100 ÷ sales. Only for the check before saving: what is shown comes
// from the database.
export function percentOf(sold: string, sales: string): string {
  return toDecimal(
    divide(multiply(toFraction(sold)!, HUNDRED), toFraction(sales)!),
    6,
  );
}

// The cost is above the sales: typed wrong, almost always.
export const isAboveSales = (sold: string | null, total: string) =>
  sold !== null && compare(toFraction(sold)!, toFraction(total)!) > 0;

// The first day of the sales to add up: the day after the opening count, as
// the invoices (an invoice on the day of a count came before it).
export function dayAfter(day: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

// Why a group, or the total, has no percentage. null: it has one.
export type PercentGap =
  // Nothing was typed for the period.
  | "no_sales"
  // Only the total was typed.
  | "not_split"
  // This group sold nothing.
  | "no_sales_here"
  // The sold has no value.
  | "no_sold";

export function percentGap(
  cost: Pick<GroupCost, "percent" | "sales" | "sold" | "soldStatus">,
  sales: Pick<Sales, "food"> | null,
  group: CostGroup | "total",
): PercentGap | null {
  if (cost.percent !== null) return null;
  if (sales === null) return "no_sales";
  if (group !== "total" && sales.food === null) return "not_split";
  if (cost.sales !== null && compare(toFraction(cost.sales)!, ZERO) === 0)
    return "no_sales_here";
  return "no_sold";
}
