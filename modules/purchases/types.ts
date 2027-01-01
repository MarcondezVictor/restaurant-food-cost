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
  // Last price per base unit, by item id, from any supplier. `from`: its
  // name, or null when it is the supplier of this invoice.
  readonly items: ReadonlyMap<
    string,
    { date: string; cost: Amount; from: string | null }
  >;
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
  // `expected` is the value that makes it match. far: `price` moved to the
  // side of the difference.
  readonly why: "extra" | "decimal" | "swapped" | "far";
  readonly expected: string | null;
  readonly price: PriceQuestion | null;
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

// ---------------------------------------------------------------------------
// Screens
// ---------------------------------------------------------------------------

// What a supplier sells, with what the invoice needs to know about it.
export type InvoiceProduct = {
  readonly id: string;
  readonly itemId: string;
  readonly itemName: string;
  // "Ovo, caixa"
  readonly title: string;
  // One of the two.
  readonly packageName: string | null;
  readonly looseUnit: BaseUnit | null;
  readonly baseUnit: BaseUnit;
  // One package, or one g, ml or un sold loose, in base units of the item.
  readonly size: Amount;
  // Why there is no size, and the question of the item that answers it.
  readonly missing: { sentence: string; step: string } | null;
  // "Insumo arquivado"
  readonly mark: string | null;
  // Out of the list of the supplier.
  readonly archived: boolean;
};

// An invoice being typed, on the phone and on the way to the server. Numbers
// are plain decimals, as the rules return them.
export type DraftLine = {
  readonly id: string;
  // One of the two.
  readonly productId: string | null;
  readonly description: string | null;
  readonly quantity: string | null;
  readonly value: string;
  readonly discount: string;
  readonly priceConfirmed: boolean;
  readonly quantityConfirmed: boolean;
};

export type Draft = {
  // Becomes the id of the invoice, so saving twice makes one.
  readonly id: string;
  // The one being corrected. null: a new invoice.
  readonly version: number | null;
  // null: not answered yet.
  readonly date: string | null;
  // The day the goods arrived. null: the same day as the invoice.
  readonly arrival: string | null;
  readonly total: string | null;
  readonly number: string | null;
  readonly freight: string;
  readonly charges: string;
  readonly discount: string;
  readonly repeatConfirmed: boolean;
  readonly lines: readonly DraftLine[];
};

export type ListedPurchase = {
  readonly id: string;
  readonly supplierId: string;
  readonly supplierName: string;
  readonly date: string;
  // null: the same day as the invoice.
  readonly arrival: string | null;
  readonly total: string;
  readonly state: PurchaseState;
};

export type SavedLine = DraftLine & {
  readonly inDoubt: boolean;
  // With its part of the freight, taxes and discount of the invoice. null: it
  // has none.
  readonly cost: string | null;
  // As it was stored, in base units.
  readonly base: Input;
};

export type SavedPurchase = {
  readonly draft: Draft & { readonly version: number };
  readonly supplierId: string;
  readonly state: PurchaseState;
  readonly cancelled: boolean;
  readonly lines: readonly SavedLine[];
};

export type ExtraKind = "freight" | "charges" | "discount";

// The last price of an item, and what the person should know about it.
export type LastPrice = {
  readonly cost: Amount;
  readonly date: string;
  // The invoices of that day.
  readonly purchases: readonly {
    readonly id: string;
    readonly supplierName: string;
    readonly state: PurchaseState;
    // What it has outside of the lines. It is in this price only when the
    // invoice adds up.
    readonly extras: readonly ExtraKind[];
    readonly addsUp: boolean;
  }[];
  // Saved with a package that has another size today.
  readonly outdated: boolean;
  // Why there is no price, when the quantity is not known.
  readonly missing: InvoiceProduct["missing"];
};

// A newer purchase that does not count yet.
// By item: the invoice with a question nobody answered, as an address inside
// Compras, and the size that a purchase still needs.
export type OpenAnswers = {
  readonly doubts: ReadonlyMap<string, string>;
  readonly sizes: ReadonlyMap<string, NonNullable<InvoiceProduct["missing"]>>;
};

export type WaitingPurchase = { readonly id: string; readonly date: string };

export type SaveResult =
  | { status: "ok"; message: string; id: string; version: number }
  // Not saved: the server knows something that the phone did not.
  | { status: "review"; message: string; history: History }
  // Not saved, and this draft has nothing more to do: `id` shows what is
  // stored.
  | { status: "stale"; message: string; id: string }
  | {
      status: "error";
      message: string;
      // The other invoice with this number.
      id?: string;
    };

export type PurchaseResult =
  { status: "ok"; message: string } | { status: "error"; message: string };

// How a product is bought, for baseQuantity().
export type Bought = { readonly quantity: string } & (
  | { readonly packageId: string; readonly looseUnit: null }
  | { readonly packageId: null; readonly looseUnit: BaseUnit }
);
