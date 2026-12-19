import type { Fraction } from "../items/fraction.ts";
import type { Amount, BaseUnit, Input } from "../items/types.ts";

// checked: it adds up and every question was answered. to_check: "Para
// conferir".
export type PurchaseState = "checked" | "to_check";

// A line of an invoice, typed by hand or read from a file (R44). Numbers are
// plain decimals ("576.00"), as the rules below return them.
export type Line = {
  readonly id: string;
  // null: not an item, only a description and a value.
  readonly product: {
    readonly id: string;
    readonly itemId: string;
  } | null;
  // Packages, or g, ml or un of a product sold loose. null without a product.
  readonly quantity: string | null;
  readonly value: string;
  readonly discount: string;
  // baseQuantity() of the line.
  readonly base: Input;
  // "Está certo", in the check.
  readonly priceConfirmed: boolean;
  readonly quantityConfirmed: boolean;
};

export type Invoice = {
  // YYYY-MM-DD
  readonly date: string;
  readonly number: string | null;
  readonly total: string;
  readonly freight: string;
  readonly charges: string;
  readonly discount: string;
  readonly repeatConfirmed: boolean;
  readonly lines: readonly Line[];
};

// What was bought before, without this invoice and only up to its date: one
// row of product_history().
export type ProductHistory = {
  // Of the last invoices, newest first.
  readonly quantities: readonly string[];
  // The last day it was paid for, all its lines together.
  readonly paid: {
    readonly date: string;
    readonly total: string;
    readonly quantity: string;
  } | null;
};

export type OtherInvoice = {
  readonly id: string;
  readonly number: string | null;
  readonly date: string;
  readonly total: string;
};

export type History = {
  // By product id.
  readonly products: ReadonlyMap<string, ProductHistory>;
  // Last price per base unit, by item id, from any supplier.
  readonly items: ReadonlyMap<string, { date: string; cost: Amount }>;
  // Others of the same supplier, not cancelled.
  readonly sameNumber: OtherInvoice | null;
  readonly sameDayAndTotal: OtherInvoice | null;
};

// ---------------------------------------------------------------------------
// What the check found. No sentences here: the screens write them.
// ---------------------------------------------------------------------------

export type Pointed = {
  readonly lineId: string;
  // extra: worth exactly what is left over. decimal, swapped: typed wrong, and
  // `expected` is the value that makes it match. far: far from the last price.
  readonly why: "extra" | "decimal" | "swapped" | "far";
  readonly expected: string | null;
};

export type PriceQuestion = {
  readonly lineId: string;
  // product: per package (or g, ml, un) of the same product. item: per base
  // unit, from another product or supplier.
  readonly per: "product" | "item";
  readonly date: string;
  readonly before: Fraction;
  readonly now: Fraction;
  // 0.2 is 20% more; below zero is cheaper.
  readonly change: Fraction;
};

export type QuantityQuestion = {
  readonly productId: string;
  readonly lineIds: readonly string[];
  readonly usual: Fraction;
  readonly now: Fraction;
};

export type Review = {
  // The lines with freight and the rest, and how much it is above the total
  // (below zero: money is missing).
  readonly sum: Fraction;
  readonly difference: Fraction;
  readonly pointed: readonly Pointed[];
  // Only the questions with no answer yet.
  readonly prices: readonly PriceQuestion[];
  readonly quantities: readonly QuantityQuestion[];
  // Cannot be saved: it is already there.
  readonly sameNumber: OtherInvoice | null;
  // Maybe the same paper.
  readonly maybeSame: OtherInvoice | null;
  // Saved all the same, and the item has no price until someone answers.
  readonly noBaseQuantity: readonly string[];
  readonly state: PurchaseState;
  // Lines that do not count as a price while this stays open (in_doubt).
  readonly inDoubt: readonly string[];
};

// How a product is bought, for baseQuantity().
export type Bought = { readonly quantity: string } & (
  | { readonly packageId: string; readonly looseUnit: null }
  | { readonly packageId: null; readonly looseUnit: BaseUnit }
);
