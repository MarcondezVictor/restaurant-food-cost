import type { BaseUnit } from "../items/types.ts";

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
  // "3 produtos"
  readonly line: string;
};

// What one supplier sells: an item, in one way.
export type Product = {
  readonly id: string;
  readonly itemId: string;
  readonly itemName: string;
  readonly way: Way;
  // "Caixa", "Solto, por quilo"
  readonly wayLabel: string;
  readonly invoiceName: string | null;
  // "Insumo arquivado"
  readonly mark: string | null;
  // "Falta o peso de 1 unidade": without it there is no cost.
  readonly missing: string | null;
  readonly archived: boolean;
};

// Who sells an item, on the screen of the item.
export type Seller = {
  readonly productId: string;
  readonly supplierId: string;
  readonly supplierName: string;
  readonly wayLabel: string;
};

export type SupplierResult =
  { status: "ok"; message: string } | { status: "error"; message: string };

export type AddProductResult =
  | { status: "ok"; message: string; productId: string }
  | { status: "error"; message: string };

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
