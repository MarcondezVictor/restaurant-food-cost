// What does not add up in an invoice, before it is saved. Pure, and the same
// for an invoice typed by hand and for one read from a file (R44). The phone
// runs it to show, and the server runs it again to decide what is stored.
import {
  add,
  compare,
  divide,
  multiply,
  toDecimal,
  toFraction,
} from "../items/fraction.ts";
import type { Fraction } from "../items/fraction.ts";
import { minus, netTotal, ZERO } from "./rules.ts";
import type {
  History,
  Invoice,
  Line,
  Pointed,
  PriceQuestion,
  QuantityQuestion,
  Review,
} from "./types.ts";

// 15% exactly is fine.
const PRICE_JUMP = toFraction("0.15")!;
// The usual quantity needs some history, and forgets the old one.
const ENOUGH_INVOICES = 4;
const LAST_INVOICES = 8;
// More than 3 times, or less than a third.
const FAR_QUANTITY = toFraction("3")!;

const HUNDRED = toFraction("100")!;
const SLIPS = ["10", "100", "0.1", "0.01"].map((one) => toFraction(one)!);

const isZero = (value: Fraction) => compare(value, ZERO) === 0;
const size = (value: Fraction) =>
  compare(value, ZERO) < 0 ? minus(ZERO, value) : value;

export function reviewInvoice(invoice: Invoice, history: History): Review {
  const { lines } = invoice;
  const sum = minus(
    [
      ...lines.map(netTotal),
      toFraction(invoice.freight)!,
      toFraction(invoice.charges)!,
    ].reduce(add, ZERO),
    toFraction(invoice.discount)!,
  );
  const difference = minus(sum, toFraction(invoice.total)!);

  const jumps = lines.flatMap((line) => {
    const jump = line.priceConfirmed ? null : priceJump(line, history);
    return jump ? [jump] : [];
  });
  const quantities = farQuantities(lines, history);
  const pointed = isZero(difference) ? [] : pointAt(lines, difference, jumps);
  // With no number on one of the two, only the day and the total can tell.
  const other = history.sameDayAndTotal;
  const maybeSame =
    other &&
    !invoice.repeatConfirmed &&
    (invoice.number === null || other.number === null)
      ? other
      : null;

  const inDoubt = new Set([
    ...pointed.map((one) => one.lineId),
    ...jumps.map((one) => one.lineId),
    ...quantities.flatMap((one) => one.lineIds),
  ]);
  const isChecked =
    isZero(difference) &&
    inDoubt.size === 0 &&
    !maybeSame &&
    !history.sameNumber;

  return {
    sum,
    difference,
    pointed,
    // One thing at a time: the value of that line may change.
    prices: jumps.filter(
      (one) => !pointed.some(({ lineId }) => lineId === one.lineId),
    ),
    quantities,
    sameNumber: history.sameNumber,
    maybeSame,
    noBaseQuantity: lines
      .filter((one) => one.product && one.base.value === null)
      .map((one) => one.id),
    state: isChecked ? "checked" : "to_check",
    inDoubt: lines.map((one) => one.id).filter((id) => inDoubt.has(id)),
  };
}

// ---------------------------------------------------------------------------
// The sum
// ---------------------------------------------------------------------------

// The first rule that explains the difference exactly, with every line it
// explains it for. None of them: the line furthest from its last price, among
// the ones that went up when money is left over, or down when it is missing. A
// price on the other side does not explain it: correcting it makes it worse.
function pointAt(
  lines: readonly Line[],
  difference: Fraction,
  jumps: readonly PriceQuestion[],
): Pointed[] {
  const extra = lines.filter(
    (line) => compare(netTotal(line), difference) === 0,
  );
  if (extra.length > 0)
    return extra.map(({ id }) => ({
      lineId: id,
      why: "extra",
      expected: null,
      price: null,
    }));

  for (const [why, candidates] of [
    ["decimal", slipped],
    ["swapped", swapped],
  ] as const) {
    const found = lines.flatMap((line): Pointed[] => {
      const expected = candidates(line.value).find(
        (value) =>
          compare(
            minus(toFraction(line.value)!, toFraction(value)!),
            difference,
          ) === 0 &&
          compare(toFraction(value)!, toFraction(line.discount)!) >= 0,
      );
      return expected ? [{ lineId: line.id, why, expected, price: null }] : [];
    });
    if (found.length > 0) return found;
  }

  const sameSide = jumps.filter(
    ({ change }) => compare(change, ZERO) === compare(difference, ZERO),
  );
  const furthest = sameSide.reduce(
    (most, { change }) =>
      compare(size(change), most) > 0 ? size(change) : most,
    ZERO,
  );
  return sameSide
    .filter(({ change }) => compare(size(change), furthest) === 0)
    .map((price) => ({
      lineId: price.lineId,
      why: "far",
      expected: null,
      price,
    }));
}

// The decimal point in the wrong place. Only whole cents.
function slipped(value: string): string[] {
  return SLIPS.map((times) => multiply(toFraction(value)!, times))
    .filter((one) => multiply(one, HUNDRED).bottom === BigInt(1))
    .map((one) => toDecimal(one, 2));
}

// Two digits side by side in the wrong order: 54.00 and 45.00.
function swapped(value: string): string[] {
  const digits = value.replace(".", "");
  return [...digits].slice(1).flatMap((_, at) => {
    const other =
      digits.slice(0, at) + digits[at + 1] + digits[at] + digits.slice(at + 2);
    return other === digits || other.startsWith("0")
      ? []
      : [`${other.slice(0, -2)}.${other.slice(-2)}`];
  });
}

// ---------------------------------------------------------------------------
// The price
// ---------------------------------------------------------------------------

// Compared with the last purchase of the same product, in the package it comes
// in: that works even when nobody knows how much fits in it. With none, with
// the last price of the item from anyone, per base unit.
function priceJump(line: Line, history: History): PriceQuestion | null {
  const net = netTotal(line);
  // Free goods are no price.
  if (!line.product || line.quantity === null || isZero(net)) return null;

  const question = (
    per: PriceQuestion["per"],
    date: string,
    before: Fraction,
    now: Fraction,
  ): PriceQuestion | null => {
    const change = divide(minus(now, before), before);
    return compare(size(change), PRICE_JUMP) > 0
      ? { lineId: line.id, per, date, before, now, change }
      : null;
  };

  const paid = history.products.get(line.product.id)?.paid;
  if (paid)
    return question(
      "product",
      paid.date,
      divide(toFraction(paid.total)!, toFraction(paid.quantity)!),
      divide(net, toFraction(line.quantity)!),
    );

  const last = history.items.get(line.product.itemId);
  const { value } = line.base;
  const base = typeof value === "object" ? value : toFraction(value);
  if (!last?.cost.value || !base || isZero(last.cost.value)) return null;
  return question("item", last.date, last.cost.value, divide(net, base));
}

// ---------------------------------------------------------------------------
// The quantity
// ---------------------------------------------------------------------------

// A product may be in two lines (part of it free): they count together.
function farQuantities(
  lines: readonly Line[],
  history: History,
): QuantityQuestion[] {
  const byProduct = new Map<string, Line[]>();
  for (const line of lines) {
    if (!line.product) continue;
    const { id } = line.product;
    byProduct.set(id, [...(byProduct.get(id) ?? []), line]);
  }
  return [...byProduct].flatMap(([productId, bought]) => {
    const usual = usualQuantity(history.products.get(productId)?.quantities);
    const now = bought
      .map((line) => toFraction(line.quantity!)!)
      .reduce(add, ZERO);
    const isFar =
      usual !== null &&
      (compare(now, multiply(usual, FAR_QUANTITY)) > 0 ||
        compare(multiply(now, FAR_QUANTITY), usual) < 0);
    return isFar && bought.some((line) => !line.quantityConfirmed)
      ? [{ productId, lineIds: bought.map((line) => line.id), usual, now }]
      : [];
  });
}

// The median, so one big purchase before a holiday does not move it.
export function usualQuantity(
  quantities: readonly string[] = [],
): Fraction | null {
  if (quantities.length < ENOUGH_INVOICES) return null;
  const sorted = quantities
    .slice(0, LAST_INVOICES)
    .map((one) => toFraction(one)!)
    .sort(compare);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[middle]
    : divide(add(sorted[middle - 1], sorted[middle]), toFraction("2")!);
}
