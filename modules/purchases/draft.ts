// The invoice while it is typed: what each answer changes, and reading it back
// from the phone or from a request. Pure: only relative imports.
import { compare, toDecimal, toFraction } from "../items/fraction.ts";
import { multiplyAmounts } from "../items/rules.ts";
import type { Input } from "../items/types.ts";
import {
  checkArrivalDate,
  checkDescription,
  checkExtra,
  checkInvoiceDate,
  checkInvoiceNumber,
  checkLineDiscount,
  checkLineValue,
  checkTotal,
  isQuantity,
} from "./rules.ts";
import type {
  Draft,
  DraftLine,
  Invoice,
  InvoiceProduct,
  SavedPurchase,
} from "./types.ts";

export const MAX_LINES = 200;

export function newDraft(id: string): Draft {
  return {
    id,
    version: null,
    date: null,
    arrival: null,
    total: null,
    number: null,
    freight: "0.00",
    charges: "0.00",
    discount: "0.00",
    repeatConfirmed: false,
    lines: [],
  };
}

export const isStarted = (draft: Draft) =>
  draft.total !== null || draft.lines.length > 0;

// ---------------------------------------------------------------------------
// Answers. "Looks right" is about the numbers that were on the screen: when one
// of them changes, it is asked again.
// ---------------------------------------------------------------------------

// The arrival is not on the paper: it changes no answer about it.
export function putPaper(
  draft: Draft,
  paper: {
    date: string;
    arrival: string | null;
    total: string;
    number: string | null;
  },
): Draft {
  const { date, total, number } = paper;
  const isSame =
    draft.date === date && draft.total === total && draft.number === number;
  return {
    ...draft,
    ...paper,
    arrival: paper.arrival === date ? null : paper.arrival,
    repeatConfirmed: isSame && draft.repeatConfirmed,
    // Another date is compared with other purchases.
    lines:
      draft.date === date
        ? draft.lines
        : draft.lines.map((one) => ({
            ...one,
            priceConfirmed: false,
            quantityConfirmed: false,
          })),
  };
}

export type TypedLine = Omit<DraftLine, "priceConfirmed" | "quantityConfirmed">;

export function putLine(draft: Draft, typed: TypedLine): Draft {
  const before = draft.lines.find(({ id }) => id === typed.id);
  const sameQuantity = before?.quantity === typed.quantity;
  const samePrice =
    sameQuantity &&
    before.value === typed.value &&
    before.discount === typed.discount;
  const line: DraftLine = {
    ...typed,
    priceConfirmed: samePrice && before.priceConfirmed,
    quantityConfirmed: sameQuantity && before.quantityConfirmed,
  };
  const lines = before
    ? draft.lines.map((one) => (one.id === line.id ? line : one))
    : [...draft.lines, line];
  return {
    ...draft,
    lines: sameQuantity ? lines : askQuantityAgain(lines, line.productId),
  };
}

export function removeLine(draft: Draft, lineId: string): Draft {
  const gone = draft.lines.find(({ id }) => id === lineId);
  return {
    ...draft,
    lines: askQuantityAgain(
      draft.lines.filter((one) => one !== gone),
      gone?.productId ?? null,
    ),
  };
}

// The lines of one product count together.
function askQuantityAgain(
  lines: readonly DraftLine[],
  productId: string | null,
): DraftLine[] {
  return lines.map((one) =>
    productId !== null && one.productId === productId
      ? { ...one, quantityConfirmed: false }
      : one,
  );
}

export function confirmLines(
  draft: Draft,
  what: "priceConfirmed" | "quantityConfirmed",
  ids: readonly string[],
): Draft {
  return {
    ...draft,
    lines: draft.lines.map((one) =>
      ids.includes(one.id) ? { ...one, [what]: true } : one,
    ),
  };
}

// ---------------------------------------------------------------------------
// For the checks
// ---------------------------------------------------------------------------

// `products`: everything the supplier sells or sold. The date and the total
// are answered before any line.
export function toInvoice(
  draft: Draft,
  products: readonly InvoiceProduct[],
): Invoice {
  return {
    date: draft.date ?? "",
    number: draft.number,
    total: draft.total ?? "0.00",
    freight: draft.freight,
    charges: draft.charges,
    discount: draft.discount,
    repeatConfirmed: draft.repeatConfirmed,
    lines: draft.lines.map((line) => {
      const product = products.find(({ id }) => id === line.productId);
      return {
        id: line.id,
        product: product ? { id: product.id, itemId: product.itemId } : null,
        quantity: line.quantity,
        value: line.value,
        discount: line.discount,
        base: product ? baseOf(line, product) : NO_BASE,
        priceConfirmed: line.priceConfirmed,
        quantityConfirmed: line.quantityConfirmed,
      };
    }),
  };
}

const NO_BASE: Input = { value: null, status: "missing" };

// With the packages of now.
export function baseOf(
  line: Pick<DraftLine, "quantity">,
  product: Pick<InvoiceProduct, "size">,
) {
  return multiplyAmounts(
    { value: line.quantity, status: "real" },
    product.size,
  );
}

// What is stored is not what it would be today. A line with no quantity gets
// one when the answer arrives, so it is not old.
export function currentBase(
  line: Pick<SavedPurchase["lines"][number], "quantity" | "base">,
  product: Pick<InvoiceProduct, "size">,
): string | null {
  const now = baseOf(line, product).value;
  const stored = line.base.value;
  if (!now || stored === null || typeof stored === "object") return null;
  const today = toDecimal(now, 6);
  return compare(toFraction(today)!, toFraction(stored)!) === 0 ? null : today;
}

// ---------------------------------------------------------------------------
// Reading a draft from outside (the phone, a server action)
// ---------------------------------------------------------------------------

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const MONEY = /^\d{1,7}\.\d{2}$/;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isId = (value: unknown): value is string =>
  typeof value === "string" && UUID.test(value);
const isMoney = (value: unknown): value is string =>
  typeof value === "string" && MONEY.test(value);
const isShort = (value: unknown): value is string =>
  typeof value === "string" && value.length <= 200;

// Only the shape. null: written by another version of the app, or by hand.
export function readDraft(value: unknown): Draft | null {
  if (!isObject(value) || !Array.isArray(value.lines)) return null;
  const { id, version, date, total, number, repeatConfirmed } = value;
  // Saved on the phone before the arrival existed: the same day.
  const arrival = value.arrival ?? null;
  const { freight, charges, discount } = value;
  if (
    !isId(id) ||
    !(version === null || (Number.isInteger(version) && Number(version) > 0)) ||
    !(date === null || isShort(date)) ||
    !(arrival === null || isShort(arrival)) ||
    !(total === null || isMoney(total)) ||
    !(number === null || isShort(number)) ||
    !isMoney(freight) ||
    !isMoney(charges) ||
    !isMoney(discount) ||
    typeof repeatConfirmed !== "boolean" ||
    value.lines.length > MAX_LINES
  )
    return null;
  const lines = value.lines.map(readLine);
  if (lines.some((one) => one === null)) return null;
  return {
    id,
    version: version as number | null,
    date,
    arrival,
    total,
    number,
    freight,
    charges,
    discount,
    repeatConfirmed,
    lines: lines as DraftLine[],
  };
}

function readLine(value: unknown): DraftLine | null {
  if (!isObject(value)) return null;
  const { id, productId, description, quantity, value: money } = value;
  const { discount, priceConfirmed, quantityConfirmed } = value;
  const isProduct =
    isId(productId) &&
    description === null &&
    typeof quantity === "string" &&
    isQuantity(quantity);
  const isOther =
    productId === null && isShort(description) && quantity === null;
  if (
    !isId(id) ||
    !(isProduct || isOther) ||
    !isMoney(money) ||
    !isMoney(discount) ||
    typeof priceConfirmed !== "boolean" ||
    typeof quantityConfirmed !== "boolean"
  )
    return null;
  return {
    id,
    productId: productId as string | null,
    description: description as string | null,
    quantity: quantity as string | null,
    value: money,
    discount,
    priceConfirmed,
    quantityConfirmed,
  };
}

// Every answer again, as if it had just been typed. The message of the first
// one that is wrong, or null.
export function whatIsWrong(
  draft: Draft,
  productIds: readonly string[],
  today: string,
): string | null {
  const answers = [
    checkInvoiceDate(draft.date, today),
    ...(draft.date === null
      ? []
      : [checkArrivalDate(draft.arrival, draft.date, today)]),
    checkTotal(draft.total ?? ""),
    checkInvoiceNumber(draft.number ?? ""),
    checkExtra(draft.freight),
    checkExtra(draft.charges),
    checkExtra(draft.discount),
    ...draft.lines.flatMap((line) => [
      checkLineValue(line.value),
      checkLineDiscount(line.discount, line.value),
      ...(line.description === null
        ? []
        : [checkDescription(line.description)]),
    ]),
  ];
  const wrong = answers.find((one) => !one.ok);
  if (wrong && !wrong.ok) return wrong.message;
  if (draft.lines.length === 0) return NO_LINES;
  return draft.lines.every(
    ({ productId }) => productId === null || productIds.includes(productId),
  )
    ? null
    : "A product on this invoice is not from this supplier. Remove that line and add it again.";
}

export const NO_LINES = "Add at least one product that came on the invoice.";

// The same answers, whatever the version.
export function isSameContent(a: Draft, b: Draft): boolean {
  const content = ({ id, date, total, number, ...rest }: Draft) => [
    id,
    date,
    rest.arrival,
    total,
    number,
    rest.freight,
    rest.charges,
    rest.discount,
    rest.repeatConfirmed,
    rest.lines.map((one) => [
      one.id,
      one.productId,
      one.description,
      one.quantity,
      one.value,
      one.discount,
      one.priceConfirmed,
      one.quantityConfirmed,
    ]),
  ];
  return JSON.stringify(content(a)) === JSON.stringify(content(b));
}

// Puts back a line that was taken out, where it was.
export function restoreLine(draft: Draft, line: DraftLine, at: number): Draft {
  if (draft.lines.some(({ id }) => id === line.id)) return draft;
  const lines = [...draft.lines];
  lines.splice(at, 0, line);
  return { ...draft, lines: askQuantityAgain(lines, line.productId) };
}
