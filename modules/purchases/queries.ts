// Reads for the purchases module. Server only: every query runs with the
// user's session and is filtered again by RLS. Each one asks only for what is
// shown: the API cuts a list at 1,000 rows without saying so.
import { createClient } from "@/lib/supabase/server";
import { getLinkedItems } from "@/modules/items/queries";
import type { LinkedItem, Purchase } from "@/modules/items/types";
import {
  getProducts,
  getProductsOfItem,
  getSupplierNames,
} from "@/modules/suppliers/queries";
import { toProduct } from "@/modules/suppliers/rules";
import type { SupplierItemRow } from "@/modules/suppliers/types";
import { currentBase } from "./draft.ts";
import {
  lastPrice,
  plain,
  toMoney,
  toPurchase,
  type PaidLine,
} from "./rules.ts";
import { toFraction } from "../items/fraction.ts";
import { extrasOf, toInvoiceProduct } from "./text.ts";
import type {
  History,
  InvoiceProduct,
  LastPrice,
  ListedPurchase,
  OpenAnswers,
  OtherInvoice,
  ProductHistory,
  PurchaseState,
  SavedPurchase,
  WaitingPurchase,
} from "./types.ts";

type Status = PaidLine["baseQuantityStatus"];

const number = (value: number) => plain(toFraction(value)!);

// What the API returns at most in one list (supabase/config.toml).
const MAX_ROWS = 1000;

// ---------------------------------------------------------------------------
// Lists
// ---------------------------------------------------------------------------

const PAGE = 30;

type ListRow = {
  id: string;
  supplier_id: string;
  invoice_date: string;
  arrival_date: string | null;
  total: number;
  state: PurchaseState;
};

// One page, newest first. `more`: there is an older one.
export async function getPurchases(
  companyId: string,
  {
    page = 1,
    onlyToCheck = false,
    cancelled = false,
  }: { page?: number; onlyToCheck?: boolean; cancelled?: boolean } = {},
): Promise<{ purchases: ListedPurchase[]; more: boolean }> {
  const supabase = await createClient();
  let query = supabase
    .from("purchases")
    .select("id, supplier_id, invoice_date, arrival_date, total, state")
    .eq("company_id", companyId)
    .filter("cancelled_at", cancelled ? "not.is" : "is", null);
  if (onlyToCheck) query = query.eq("state", "to_check");
  const from = (page - 1) * PAGE;
  const { data, error } = await query
    .order("invoice_date", { ascending: false })
    .order("created_at", { ascending: false })
    .order("id")
    .range(from, from + PAGE)
    .returns<ListRow[]>();

  // PGRST103: a page after the last one.
  if (error && error.code !== "PGRST103")
    throw new Error(`purchases query failed: ${error.message}`);
  const rows = data ?? [];
  const names = await getSupplierNames(
    companyId,
    rows.map((one) => one.supplier_id),
  );
  return {
    more: rows.length > PAGE,
    purchases: rows.slice(0, PAGE).map((row) => ({
      id: row.id,
      supplierId: row.supplier_id,
      supplierName: names.get(row.supplier_id) ?? "Fornecedor",
      date: row.invoice_date,
      arrival: row.arrival_date,
      total: toMoney(row.total),
      state: row.state,
    })),
  };
}

export async function countToCheck(companyId: string): Promise<number> {
  const supabase = await createClient();
  const { count, error } = await supabase
    .from("purchases")
    .select("id", { count: "exact", head: true })
    .eq("company_id", companyId)
    .eq("state", "to_check")
    .is("cancelled_at", null);

  if (error) throw new Error(`purchases count failed: ${error.message}`);
  return count ?? 0;
}

// ---------------------------------------------------------------------------
// One invoice
// ---------------------------------------------------------------------------

type PurchaseRow = {
  id: string;
  supplier_id: string;
  invoice_date: string;
  arrival_date: string | null;
  number: string | null;
  total: number;
  freight: number;
  charges: number;
  discount: number;
  state: PurchaseState;
  repeat_confirmed: boolean;
  version: number;
  cancelled_at: string | null;
  lines: {
    id: string;
    supplier_item_id: string | null;
    description: string | null;
    quantity: number | null;
    value: number;
    discount: number;
    base_quantity: number | null;
    base_quantity_status: Status | null;
    price_confirmed: boolean;
    quantity_confirmed: boolean;
    in_doubt: boolean;
  }[];
};

export async function getPurchase(
  companyId: string,
  purchaseId: string,
): Promise<SavedPurchase | null> {
  const supabase = await createClient();
  const [{ data, error }, costs] = await Promise.all([
    supabase
      .from("purchases")
      .select(
        `id, supplier_id, invoice_date, arrival_date, number, total, freight, charges, discount,
       state, repeat_confirmed, version, cancelled_at,
       lines:purchase_lines!purchase_lines_purchase_fkey(
         id, supplier_item_id, description, quantity, value, discount,
         base_quantity, base_quantity_status,
         price_confirmed, quantity_confirmed, in_doubt
       )`,
      )
      .eq("company_id", companyId)
      .eq("id", purchaseId)
      .is("lines.removed_at", null)
      .order("position", { referencedTable: "lines" })
      .returns<PurchaseRow[]>(),
    supabase
      .from("purchase_line_costs")
      .select("line_id, extra_share, cost_total")
      .eq("company_id", companyId)
      .eq("purchase_id", purchaseId)
      .returns<
        { line_id: string; extra_share: number; cost_total: number }[]
      >(),
  ]);

  if (error) throw new Error(`purchase query failed: ${error.message}`);
  if (costs.error) throw new Error(`line costs failed: ${costs.error.message}`);
  const costOf = new Map(
    (costs.data ?? [])
      .filter((one) => one.extra_share !== 0)
      .map((one) => [one.line_id, toMoney(one.cost_total)]),
  );
  const row = data?.[0];
  if (!row) return null;
  const lines = row.lines.map((line) => ({
    id: line.id,
    productId: line.supplier_item_id,
    description: line.description,
    quantity: line.quantity === null ? null : number(line.quantity),
    value: toMoney(line.value),
    discount: toMoney(line.discount),
    priceConfirmed: line.price_confirmed,
    quantityConfirmed: line.quantity_confirmed,
    inDoubt: line.in_doubt,
    cost: costOf.get(line.id) ?? null,
    base: {
      value: line.base_quantity === null ? null : number(line.base_quantity),
      status: line.base_quantity_status ?? ("missing" as const),
    },
  }));
  return {
    supplierId: row.supplier_id,
    state: row.state,
    cancelled: row.cancelled_at !== null,
    lines,
    draft: {
      id: row.id,
      version: row.version,
      date: row.invoice_date,
      arrival: row.arrival_date,
      total: toMoney(row.total),
      number: row.number,
      freight: toMoney(row.freight),
      charges: toMoney(row.charges),
      discount: toMoney(row.discount),
      repeatConfirmed: row.repeat_confirmed,
      // Only what is typed: this is what goes to the phone's storage.
      lines: lines.map((line) => ({
        id: line.id,
        productId: line.productId,
        description: line.description,
        quantity: line.quantity,
        value: line.value,
        discount: line.discount,
        priceConfirmed: line.priceConfirmed,
        quantityConfirmed: line.quantityConfirmed,
      })),
    },
  };
}

// Everything the supplier sells or sold, by name.
export async function getInvoiceProducts(
  companyId: string,
  supplierId: string,
): Promise<InvoiceProduct[]> {
  const [products, items] = await Promise.all([
    getProducts(companyId, supplierId),
    getLinkedItems(companyId),
  ]);
  const byId = new Map(items.map((one) => [one.id, one]));
  return products.flatMap((one) => {
    const item = byId.get(one.itemId);
    return item ? [toInvoiceProduct(one, item)] : [];
  });
}

// ---------------------------------------------------------------------------
// What the checks compare with
// ---------------------------------------------------------------------------

type HistoryRow = {
  supplier_item_id: string;
  quantities: number[];
  paid_date: string | null;
  paid_total: number | null;
  paid_quantity: number | null;
};

type PaidRow = {
  item_id: string;
  purchase_id: string;
  supplier_id: string;
  invoice_date: string;
  state: PurchaseState;
  net_total: number;
  cost_total: number;
  adds_up: boolean;
  base_quantity: number | null;
  base_quantity_status: Status;
};

const toPaidLine = (
  row: PaidRow,
  total: "net_total" | "cost_total",
): PaidLine => ({
  invoiceDate: row.invoice_date,
  state: row.state,
  total: toMoney(row[total]),
  baseQuantity: row.base_quantity === null ? null : number(row.base_quantity),
  baseQuantityStatus: row.base_quantity_status,
});

async function getPaidRows(
  companyId: string,
  itemIds: readonly string[],
  until?: string,
  except?: string | null,
): Promise<PaidRow[]> {
  if (itemIds.length === 0) return [];
  const supabase = await createClient();
  const { data, error } = await supabase
    .rpc("last_purchases", {
      company_id: companyId,
      item_ids: [...new Set(itemIds)],
      ...(until && { until }),
      except_purchase: except ?? null,
    })
    .returns<PaidRow[]>();
  if (error) throw new Error(`last purchases failed: ${error.message}`);
  return (data as PaidRow[] | null) ?? [];
}

// What each item cost on the last day it was bought, for the recipes. With
// the freight and taxes, like the last price of the item.
export async function getLastPurchases(
  companyId: string,
  itemIds: readonly string[],
): Promise<Map<string, Purchase[]>> {
  const rows = await getPaidRows(companyId, itemIds);
  // Cut here, a price would disappear or be another one.
  if (rows.length >= MAX_ROWS) throw new Error("too many last purchases");
  return new Map(
    [...Map.groupBy(rows, (one) => one.item_id)].map(([itemId, paid]) => [
      itemId,
      paid.map((row) => toPurchase(toPaidLine(row, "cost_total"))),
    ]),
  );
}

export type Paper = {
  date: string;
  number: string | null;
  // null: not typed yet, so nothing can be the same.
  total: string | null;
  // The invoice itself.
  id: string | null;
};

export async function getHistory(
  companyId: string,
  supplierId: string,
  products: readonly Pick<InvoiceProduct, "itemId">[],
  { date, number: typed, total, id }: Paper,
): Promise<History> {
  const supabase = await createClient();
  const others = () => {
    let query = supabase
      .from("purchases")
      .select("id, number, invoice_date, total")
      .eq("company_id", companyId)
      .eq("supplier_id", supplierId)
      .is("cancelled_at", null);
    if (id) query = query.neq("id", id);
    return query;
  };
  const other = async (
    query: ReturnType<typeof others>,
  ): Promise<OtherInvoice | null> => {
    const { data, error } = await query
      .order("created_at", { ascending: false })
      .limit(1);
    if (error) throw new Error(`repeated invoice failed: ${error.message}`);
    const row = data?.[0];
    return row
      ? {
          id: row.id,
          number: row.number,
          date: row.invoice_date,
          total: toMoney(row.total),
        }
      : null;
  };
  const sameDay = () => {
    const query = others().eq("invoice_date", date).eq("total", total!);
    // With two numbers they are two papers.
    return other(typed === null ? query : query.is("number", null));
  };

  const [history, paid, sameNumber, sameDayAndTotal] = await Promise.all([
    supabase
      .rpc("product_history", {
        company_id: companyId,
        supplier_id: supplierId,
        until: date,
        except_purchase: id,
      })
      .returns<HistoryRow[]>(),
    getPaidRows(
      companyId,
      products.map((one) => one.itemId),
      date,
      id,
    ),
    typed === null ? null : other(others().eq("number", typed)),
    total === null ? null : sameDay(),
  ]);
  if (history.error)
    throw new Error(`product history failed: ${history.error.message}`);

  const names = await getSupplierNames(
    companyId,
    paid
      .map((one) => one.supplier_id)
      .filter((supplier) => supplier !== supplierId),
  );
  return {
    products: new Map(
      ((history.data as HistoryRow[] | null) ?? []).map(
        (row): [string, ProductHistory] => [
          row.supplier_item_id,
          {
            quantities: row.quantities.map(number),
            paid:
              row.paid_date === null
                ? null
                : {
                    date: row.paid_date,
                    total: toMoney(row.paid_total!),
                    quantity: number(row.paid_quantity!),
                  },
          },
        ],
      ),
    ),
    items: new Map(
      [...Map.groupBy(paid, (one) => one.item_id)].map(([itemId, rows]) => [
        itemId,
        {
          date: rows[0].invoice_date,
          cost: lastPrice(rows.map((row) => toPaidLine(row, "net_total"))),
          from:
            rows
              .map((one) => names.get(one.supplier_id))
              .find((name) => name !== undefined) ?? null,
        },
      ]),
    ),
    sameNumber,
    sameDayAndTotal,
  };
}

// ---------------------------------------------------------------------------
// The last price, on the screen of the item
// ---------------------------------------------------------------------------

export async function getLastPrice(
  companyId: string,
  itemId: string,
): Promise<{ price: LastPrice | null; waiting: WaitingPurchase | null }> {
  const supabase = await createClient();
  const [paid, [item]] = await Promise.all([
    getPaidRows(companyId, [itemId]),
    getLinkedItems(companyId, itemId),
  ]);
  if (!item) return { price: null, waiting: null };
  const products = (await getProductsOfItem(companyId, item)).map((one) =>
    toInvoiceProduct(one, item),
  );
  const productIds = products.map(({ id }) => id);
  const price = await toLastPrice(companyId, item, paid, products);
  if (productIds.length === 0) return { price, waiting: null };

  const { data, error } = await supabase
    .from("purchases")
    .select(
      "id, invoice_date, lines:purchase_lines!purchase_lines_purchase_fkey!inner(id)",
    )
    .eq("company_id", companyId)
    .is("cancelled_at", null)
    .gte("invoice_date", price?.date ?? "2000-01-01")
    .in("lines.supplier_item_id", productIds)
    .eq("lines.in_doubt", true)
    .is("lines.removed_at", null)
    .order("invoice_date", { ascending: false })
    .limit(1)
    .returns<{ id: string; invoice_date: string }[]>();
  if (error) throw new Error(`waiting purchase failed: ${error.message}`);
  const row = data?.[0];
  return {
    price,
    waiting: row ? { id: row.id, date: row.invoice_date } : null,
  };
}

async function toLastPrice(
  companyId: string,
  item: LinkedItem,
  paid: readonly PaidRow[],
  products: readonly InvoiceProduct[],
): Promise<LastPrice | null> {
  if (paid.length === 0) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("purchases")
    .select(
      `id, supplier_id, state, freight, charges, discount,
       lines:purchase_lines!purchase_lines_purchase_fkey(
         supplier_item_id, quantity, base_quantity, base_quantity_status
       )`,
    )
    .eq("company_id", companyId)
    .in("id", [...new Set(paid.map((one) => one.purchase_id))])
    .in(
      "lines.supplier_item_id",
      products.map(({ id }) => id),
    )
    .is("lines.removed_at", null)
    .eq("lines.in_doubt", false)
    .gt("lines.net_total", 0)
    .returns<
      (Pick<
        PurchaseRow,
        "id" | "supplier_id" | "state" | "freight" | "charges" | "discount"
      > & {
        lines: Pick<
          PurchaseRow["lines"][number],
          | "supplier_item_id"
          | "quantity"
          | "base_quantity"
          | "base_quantity_status"
        >[];
      })[]
    >();
  if (error) throw new Error(`last price failed: ${error.message}`);
  const rows = data ?? [];
  const names = await getSupplierNames(
    companyId,
    rows.map((one) => one.supplier_id),
  );
  const lines = rows.flatMap((one) =>
    one.lines.flatMap((line) => {
      const product = products.find(({ id }) => id === line.supplier_item_id);
      return product ? [{ line, product }] : [];
    }),
  );
  return {
    cost: lastPrice(paid.map((row) => toPaidLine(row, "cost_total"))),
    date: paid[0].invoice_date,
    purchases: rows.map((one) => ({
      id: one.id,
      supplierName: names.get(one.supplier_id) ?? "Fornecedor",
      state: one.state,
      extras: extrasOf({
        freight: toMoney(one.freight),
        charges: toMoney(one.charges),
        discount: toMoney(one.discount),
      }).map(({ kind }) => kind),
      addsUp: paid.some((row) => row.purchase_id === one.id && row.adds_up),
    })),
    outdated: lines.some(
      ({ line, product }) =>
        currentBase(
          {
            quantity: number(line.quantity!),
            base: {
              value:
                line.base_quantity === null ? null : number(line.base_quantity),
              status: line.base_quantity_status ?? "missing",
            },
          },
          product,
        ) !== null,
    ),
    missing:
      lines.find(({ line }) => line.base_quantity === null)?.product.missing ??
      null,
  };
}

// ---------------------------------------------------------------------------
// What the invoices still ask
// ---------------------------------------------------------------------------

// Where the open questions of the invoices up to a day are answered, for the
// value of the stock. Of each item, the newest one.
export async function getOpenAnswers(
  companyId: string,
  until: string,
): Promise<OpenAnswers> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("purchase_lines")
    .select(
      `in_doubt,
       purchase:purchases!purchase_lines_purchase_fkey!inner(
         id, supplier_id, invoice_date
       ),
       product:supplier_items!purchase_lines_product_fkey!inner(
         id, supplier_id, item_id, package_id, loose_unit, invoice_name, archived_at
       )`,
    )
    .eq("company_id", companyId)
    .is("removed_at", null)
    .or("in_doubt.eq.true,base_quantity.is.null")
    .is("purchase.cancelled_at", null)
    .lte("purchase.invoice_date", until)
    .order("purchase(invoice_date)", { ascending: false })
    .returns<
      {
        in_doubt: boolean;
        purchase: { id: string; supplier_id: string };
        product: SupplierItemRow;
      }[]
    >();
  if (error) throw new Error(`open answers failed: ${error.message}`);

  const doubts = new Map<string, string>();
  const unmeasured = new Map<string, SupplierItemRow>();
  for (const { in_doubt, purchase, product } of data ?? []) {
    const id = product.item_id;
    if (!in_doubt) {
      if (!unmeasured.has(id)) unmeasured.set(id, product);
    } else if (!doubts.has(id))
      doubts.set(
        id,
        `lancar/${purchase.supplier_id}/${purchase.id}?passo=conferir`,
      );
  }
  const items = await getLinkedItems(companyId, [...unmeasured.keys()]);
  return {
    doubts,
    sizes: new Map(
      items.flatMap((item) => {
        const product = toProduct(unmeasured.get(item.id)!, item);
        const { missing } = toInvoiceProduct(product, item);
        return missing ? [[item.id, missing] as const] : [];
      }),
    ),
  };
}
