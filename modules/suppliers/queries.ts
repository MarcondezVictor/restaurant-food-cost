// Reads for the suppliers module. Server only: every query runs with the
// user's session and is filtered again by RLS. What an item is called comes
// from the items module.
import { createClient } from "@/lib/supabase/server";
import { getLinkedItems } from "@/modules/items/queries";
import type { LinkedItem } from "@/modules/items/types";
import { byName, productsLine, toProduct } from "./rules.ts";
import type {
  ListedSupplier,
  Product,
  Seller,
  Supplier,
  SupplierItemRow,
} from "./types.ts";

const PRODUCT_COLUMNS =
  "id, supplier_id, item_id, package_id, loose_unit, invoice_name, archived_at";

type SupplierRow = { id: string; name: string; archived_at: string | null };

// Active or archived suppliers, by name.
export async function getSuppliers(
  companyId: string,
  archived = false,
): Promise<ListedSupplier[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("suppliers")
    .select(
      "id, name, products:supplier_items!supplier_items_supplier_fkey(archived_at)",
    )
    .eq("company_id", companyId)
    .filter("archived_at", archived ? "not.is" : "is", null)
    .returns<
      { id: string; name: string; products: { archived_at: string | null }[] }[]
    >();

  if (error) throw new Error(`suppliers query failed: ${error.message}`);
  return (data ?? [])
    .map(({ id, name, products }) => ({
      id,
      name,
      line: productsLine(
        products.filter((one) => one.archived_at === null).length,
      ),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}

export async function getSupplier(
  companyId: string,
  supplierId: string,
): Promise<Supplier | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("suppliers")
    .select("id, name, archived_at")
    .eq("company_id", companyId)
    .eq("id", supplierId)
    .returns<SupplierRow[]>();

  if (error) throw new Error(`supplier query failed: ${error.message}`);
  const row = data?.[0];
  return row
    ? { id: row.id, name: row.name, archived: row.archived_at !== null }
    : null;
}

// Everything a supplier sells or sold, by name.
export async function getProducts(
  companyId: string,
  supplierId: string,
): Promise<Product[]> {
  const supabase = await createClient();
  const [{ data, error }, items] = await Promise.all([
    supabase
      .from("supplier_items")
      .select(PRODUCT_COLUMNS)
      .eq("company_id", companyId)
      .eq("supplier_id", supplierId)
      .returns<SupplierItemRow[]>(),
    getLinkedItems(companyId),
  ]);

  if (error) throw new Error(`products query failed: ${error.message}`);
  return (data ?? [])
    .flatMap((row) => {
      const item = items.find(({ id }) => id === row.item_id);
      return item ? [toProduct(row, item)] : [];
    })
    .sort(byName);
}

// By id, archived included, for the modules that point to them.
export async function getSupplierNames(
  companyId: string,
  ids: readonly string[],
): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("suppliers")
    .select("id, name")
    .eq("company_id", companyId)
    .in("id", [...new Set(ids)])
    .returns<{ id: string; name: string }[]>();

  if (error) throw new Error(`supplier names query failed: ${error.message}`);
  return new Map((data ?? []).map(({ id, name }) => [id, name]));
}

// Every way an item is or was sold, by any supplier.
export async function getProductsOfItem(
  companyId: string,
  item: LinkedItem,
): Promise<Product[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("supplier_items")
    .select(PRODUCT_COLUMNS)
    .eq("company_id", companyId)
    .eq("item_id", item.id)
    .returns<SupplierItemRow[]>();

  if (error) throw new Error(`products of item failed: ${error.message}`);
  return (data ?? []).map((row) => toProduct(row, item));
}

// Who sells an item today. `inCatalog`: someone sells it or sold it, so its
// recipe unit cannot change any more.
export async function getSellers(
  companyId: string,
  itemId: string,
): Promise<{ sellers: Seller[]; inCatalog: boolean }> {
  const supabase = await createClient();
  const [{ data, error }, [item]] = await Promise.all([
    supabase
      .from("supplier_items")
      .select(
        `${PRODUCT_COLUMNS}, supplier:suppliers!supplier_items_supplier_fkey(id, name, archived_at)`,
      )
      .eq("company_id", companyId)
      .eq("item_id", itemId)
      .returns<(SupplierItemRow & { supplier: SupplierRow })[]>(),
    getLinkedItems(companyId, itemId),
  ]);

  if (error) throw new Error(`sellers query failed: ${error.message}`);
  const rows = item ? (data ?? []) : [];
  return {
    inCatalog: rows.length > 0,
    sellers: rows
      .filter(
        (row) => row.archived_at === null && row.supplier.archived_at === null,
      )
      .map((row) => ({
        productId: row.id,
        packageId: row.package_id,
        supplierId: row.supplier.id,
        supplierName: row.supplier.name,
        wayLabel: toProduct(row, item).wayLabel,
      }))
      .sort(
        (a, b) =>
          a.supplierName.localeCompare(b.supplierName, "pt-BR") ||
          a.wayLabel.localeCompare(b.wayLabel, "pt-BR"),
      ),
  };
}
