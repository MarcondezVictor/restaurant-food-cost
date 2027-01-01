import type { BaseUnit, SaveItemResult } from "../items/types.ts";

// How a supplier sells an item: in one of its packages, or loose, by weight
// (g), volume (ml) or unit (un).
export type Way =
  | { readonly packageId: string; readonly looseUnit: null }
  | { readonly packageId: null; readonly looseUnit: BaseUnit };

export type SupplierItemRow = {
  id: string;
  supplier_id: string;
  item_id: string;
  package_id: string | null;
  loose_unit: BaseUnit | null;
  invoice_name: string | null;
  archived_at: string | null;
};

// ---------------------------------------------------------------------------
// Screens
// ---------------------------------------------------------------------------

export type Supplier = {
  readonly id: string;
  readonly name: string;
  readonly archived: boolean;
};

export type ListedSupplier = {
  readonly id: string;
  readonly name: string;
  // "3 products"
  readonly line: string;
};

// What one supplier sells: an item, in one way.
export type Product = {
  readonly id: string;
  readonly itemId: string;
  readonly itemName: string;
  readonly way: Way;
  // "Box", "Loose, by the kilo"
  readonly wayLabel: string;
  readonly invoiceName: string | null;
  // "Ingredient archived"
  readonly mark: string | null;
  // "Missing the weight of 1 unit": without it there is no cost.
  readonly missing: string | null;
  readonly archived: boolean;
};

// Who sells an item, on the screen of the item.
export type Seller = {
  readonly productId: string;
  // null: sold loose.
  readonly packageId: string | null;
  readonly supplierId: string;
  readonly supplierName: string;
  readonly wayLabel: string;
};

export type SupplierResult =
  { status: "ok"; message: string } | { status: "error"; message: string };

export type AddProductResult =
  | { status: "ok"; message: string; productId: string }
  | { status: "error"; message: string };

// A new item, registered from the supplier.
export type NewProductResult =
  // The item is saved and in the list.
  | { status: "added"; message: string; productId: string }
  // The item is saved, and the person still has to say how it arrives.
  // `reason`: the product did not go in by itself.
  | { status: "ask"; message: string; reason?: string }
  // The item was not saved now.
  | Exclude<SaveItemResult, { status: "ok" }>;

// A form with one name. `typed` is what was sent, so that nothing typed gets
// lost when the form is sent before the page is ready.
export type NameResult =
  | { status: "idle" }
  // `id` is the row, and `name` how it was stored.
  | { status: "ok"; message: string; id: string; name: string }
  | {
      status: "error";
      message: string;
      typed: string;
      link?: { label: string; href: string };
    };
