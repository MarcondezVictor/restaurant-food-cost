// What a person types in an invoice, and what is calculated from it. Pure:
// only relative imports, so `node --test` loads it.
import {
  add,
  compare,
  multiply,
  toDecimal,
  toFraction,
} from "../items/fraction.ts";
import type { Fraction } from "../items/fraction.ts";
import {
  lastCost,
  MEASURES,
  measureInBase,
  multiplyAmounts,
  packageSize,
} from "../items/rules.ts";
import { cleanName, parseTyped } from "../items/text.ts";
import type {
  Amount,
  BaseUnit,
  Input,
  Item,
  ItemPackage,
  MeasureUnit,
  Purchase,
} from "../items/types.ts";
import type { Bought, Line, PurchaseState } from "./types.ts";

type Checked<T> = { ok: true; value: T } | { ok: false; message: string };
const ok = <T>(value: T) => ({ ok: true, value }) as const;
const fail = (message: string) => ({ ok: false, message }) as const;

export const ZERO: Fraction = { top: BigInt(0), bottom: BigInt(1) };

export function minus(a: Fraction, b: Fraction): Fraction {
  return add(a, { top: -b.top, bottom: b.bottom });
}

// ---------------------------------------------------------------------------
// Money
// ---------------------------------------------------------------------------

const MAX_MONEY = toFraction("9999999.99")!;

// "1.038,00" → "1038.00". Never rounds: the third decimal is a typing mistake.
export function readMoney(text: string): Checked<string> {
  const decimal = parseTyped(text);
  const value = decimal === null ? null : toFraction(decimal);
  if (!value)
    return fail("Escreva só o valor, com vírgula nos centavos, como 576,00.");
  if ((decimal!.split(".")[1]?.replace(/0+$/, "").length ?? 0) > 2)
    return fail("O valor tem no máximo 2 casas depois da vírgula.");
  if (compare(value, MAX_MONEY) > 0)
    return fail("Esse valor é grande demais. Confira os números.");
  return ok(toDecimal(value, 2));
}

// The total of the invoice.
export function checkTotal(text: string): Checked<string> {
  if (text.trim() === "") return fail("Escreva o total da nota.");
  const total = readMoney(text);
  if (total.ok && compare(toFraction(total.value)!, ZERO) === 0)
    return fail("O total da nota precisa ser maior que zero.");
  return total;
}

// What a line cost: free goods are 0.
export function checkLineValue(text: string): Checked<string> {
  return text.trim() === ""
    ? fail("Escreva o valor da linha. Se veio de graça, escreva 0.")
    : readMoney(text);
}

// Freight, charges and discounts: empty is none.
export function checkExtra(text: string): Checked<string> {
  return text.trim() === "" ? ok("0.00") : readMoney(text);
}

export function checkLineDiscount(
  text: string,
  value: string,
): Checked<string> {
  const discount = checkExtra(text);
  if (!discount.ok) return discount;
  return compare(toFraction(discount.value)!, toFraction(value)!) > 0
    ? fail("O desconto é maior que o valor da linha. Confira os dois.")
    : discount;
}

// Always net: the value of the line minus its discount. The database generates
// the same (purchase_lines.net_total).
export function netTotal(line: Pick<Line, "value" | "discount">): Fraction {
  return minus(toFraction(line.value)!, toFraction(line.discount)!);
}

// ---------------------------------------------------------------------------
// The paper
// ---------------------------------------------------------------------------

// Up to 9 digits: a phone, CPF, CNPJ or access key does not fit. Dots and the
// zeros on the left are not part of it, so "001.234" is 1234.
export function checkInvoiceNumber(text: string): Checked<string | null> {
  const typed = text.replace(/[\s.]/g, "");
  if (typed === "") return ok(null);
  if (!/^\d+$/.test(typed))
    return fail("Escreva só os algarismos do número da nota.");
  const number = typed.replace(/^0+/, "");
  if (number === "") return ok(null);
  return number.length > 9
    ? fail("O número da nota tem até 9 algarismos. Esse parece outro código.")
    : ok(number);
}

// Where the restaurant is, not the server: at 22:00 in São Paulo it is
// already tomorrow in UTC. One for every company, for now.
export const TIME_ZONE = "America/Sao_Paulo";

// YYYY-MM-DD of a moment, there.
export function dayOf(now: Date, timeZone = TIME_ZONE): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const part = (type: string) => parts.find((one) => one.type === type)!.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

// By the calendar, so a day with 23 hours changes nothing.
export function dayBefore(day: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

const FIRST_DAY = "2000-01-01";

export function checkInvoiceDate(day: unknown, today: string): Checked<string> {
  const date =
    typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day)
      ? new Date(`${day}T00:00:00Z`)
      : null;
  // 31/02 turns into another day, or into none.
  if (
    !date ||
    Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== day ||
    day < FIRST_DAY
  )
    return fail("Confira a data da nota.");
  return day > today
    ? fail("Essa data ainda não chegou. Confira o dia na nota.")
    : ok(day);
}

// The goods may arrive before or after the invoice date, never more than this
// far: the same limit as the database (purchases_arrival_date_check).
export const ARRIVAL_DAYS = 31;

const LAST_DAY = "9999-12-31";

const daysBetween = (from: string, to: string) =>
  Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) /
      86_400_000,
  );

// The day the goods arrived. null: the same day as the invoice, also when it
// is typed as that day, so a later change of the invoice date takes it along.
// `invoiceDate` was already checked.
export function checkArrivalDate(
  day: unknown,
  invoiceDate: string,
  today: string,
): Checked<string | null> {
  if (day === null || day === invoiceDate) return ok(null);
  // A real day first, and only then one that has not come yet.
  const date = checkInvoiceDate(day, LAST_DAY);
  if (!date.ok) return fail("Confira o dia em que a mercadoria chegou.");
  if (date.value > today)
    return fail(
      "Esse dia ainda não chegou. Confira quando a mercadoria chegou.",
    );
  return Math.abs(daysBetween(invoiceDate, date.value)) > ARRIVAL_DAYS
    ? fail(
        `A mercadoria chegou mais de ${ARRIVAL_DAYS} dias longe da data da nota? Confira os dois dias.`,
      )
    : ok(date.value);
}

const MAX_DESCRIPTION = 120;

// What is not an item. Eight digits or more look like a document or a phone,
// as in the name of a supplier.
export function checkDescription(text: string): Checked<string> {
  const description = cleanName(text);
  if (description === "")
    return fail("Escreva o que é, como “Produto de limpeza”.");
  if (description.length > MAX_DESCRIPTION)
    return fail(
      `A descrição pode ter até ${MAX_DESCRIPTION} letras. Use uma menor.`,
    );
  return description.replace(/\D/g, "").length >= 8
    ? fail("Isso parece telefone, CPF ou CNPJ. Escreva só o que foi comprado.")
    : ok(description);
}

// ---------------------------------------------------------------------------
// Quantity and price
// ---------------------------------------------------------------------------

// Quantity of a line in base units, with the packages of now. The database
// calculates the one that is stored (purchase_lines_base_quantity); this one
// is for the screen and the checks. `packages`: archived ones included.
export function baseQuantity(
  bought: Bought,
  item: Pick<Item, "baseUnit" | "unitSize">,
  packages: readonly ItemPackage[],
): Amount {
  const quantity: Input = { value: bought.quantity, status: "real" };
  return bought.packageId === null
    ? measureInBase(quantity, bought.looseUnit, item)
    : multiplyAmounts(quantity, packageSize(bought.packageId, packages));
}

// A row of last_purchases(). `total`: what it cost, with its part of the
// freight, taxes and discount of the invoice; or, for the checks, its net
// value, because they compare paper with paper.
export type PaidLine = {
  readonly invoiceDate: string;
  readonly state: PurchaseState;
  readonly total: string;
  readonly baseQuantity: string | null;
  readonly baseQuantityStatus: Input["status"];
};

// For the cost rules of items. The total of an invoice "para conferir" proved
// nothing yet, so its prices are informed, not real.
export function toPurchase(line: PaidLine): Purchase {
  return {
    date: line.invoiceDate,
    netTotal: {
      value: line.total,
      status: line.state === "checked" ? "real" : "informed",
    },
    quantity: { value: line.baseQuantity, status: line.baseQuantityStatus },
  };
}

export function lastPrice(lines: readonly PaidLine[]): Amount {
  return lastCost(lines.map(toPurchase));
}

// ---------------------------------------------------------------------------
// The quantity of a line, as it is typed and as it is stored
// ---------------------------------------------------------------------------

// The same limits as purchase_lines.quantity.
const MAX_QUANTITY = toFraction("10000000")!;

// A plain decimal, with no zeros at the end: "1500", "0.35".
export function plain(value: Fraction): string {
  return toDecimal(value, 6).replace(/\.?0+$/, "");
}

export function isQuantity(decimal: string): boolean {
  if (!/^\d{1,8}(\.\d{1,6})?$/.test(decimal)) return false;
  const value = toFraction(decimal)!;
  return compare(value, ZERO) > 0 && compare(value, MAX_QUANTITY) <= 0;
}

// `unit`: what was typed, or null for packages. The result is in packages, or
// in g, ml or un.
export function checkLineQuantity(
  text: string,
  unit: MeasureUnit | null,
): Checked<string> {
  if (text.trim() === "")
    return fail("Escreva quanto veio. Se não veio, toque em Voltar.");
  const decimal = parseTyped(text);
  const typed = decimal === null ? null : toFraction(decimal);
  if (!typed)
    return fail("Escreva só o número, com vírgula se precisar, como 1,5.");
  if (compare(typed, ZERO) === 0)
    return fail("Escreva quanto veio. Se não veio, toque em Voltar.");
  const value = multiply(typed, MEASURES[unit ?? "un"].factor);
  const quantity = plain(value);
  if (compare(toFraction(quantity)!, value) !== 0)
    return fail("Esse número tem casas demais depois da vírgula.");
  return isQuantity(quantity)
    ? ok(quantity)
    : fail("Essa quantidade é grande demais. Confira os números.");
}

// One g, ml or un of a product sold loose, in base units of the item.
export function measureOne(
  looseUnit: BaseUnit,
  item: Pick<Item, "baseUnit" | "unitSize">,
): Amount {
  return measureInBase({ value: "1", status: "real" }, looseUnit, item);
}

// A value of the database, with its cents: 576 → "576.00".
export const toMoney = (value: number) => toDecimal(toFraction(value)!, 2);
