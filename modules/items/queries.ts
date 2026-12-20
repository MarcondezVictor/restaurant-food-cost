// Reads for the items module. Server only: every query runs with the user's
// session and is filtered again by RLS.
import { createClient } from "@/lib/supabase/server";
import { missingOf } from "./changes.ts";
import { fromRow, type ItemRow, type StoredItem } from "./stored.ts";
import { itemLine } from "./summary.ts";
import type { LinkedItem, ListedItem } from "./types.ts";

const ITEM_COLUMNS = `
  id, name, kind, item_group, base_unit, unit_size, unit_size_unit, unit_size_status,
  loss_percent, loss_status, count_package_id, archived_at,
  packages:item_packages!item_packages_item_fkey(
    id, name, quantity, quantity_status, of_package_id, archived_at
  )
`;

// Active or archived items, by name.
export async function getItems(
  companyId: string,
  archived = false,
): Promise<ListedItem[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("items")
    .select(ITEM_COLUMNS)
    .eq("company_id", companyId)
    .filter("archived_at", archived ? "not.is" : "is", null)
    .returns<ItemRow[]>();

  if (error) throw new Error(`items query failed: ${error.message}`);

  return (data ?? [])
    .map((row) => {
      const item = fromRow(row);
      return {
        id: item.id,
        name: item.name,
        line: itemLine(item),
        missing: missingOf(item),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}

// Active items that are bought, with their packages, by name.
export async function getBoughtItems(companyId: string): Promise<StoredItem[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("items")
    .select(ITEM_COLUMNS)
    .eq("company_id", companyId)
    .eq("kind", "purchased")
    .is("archived_at", null)
    .returns<ItemRow[]>();

  if (error) throw new Error(`bought items query failed: ${error.message}`);
  return (data ?? [])
    .map(fromRow)
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}

// All the items, or one, for the modules that point to them.
export async function getLinkedItems(
  companyId: string,
  itemId?: string,
): Promise<LinkedItem[]> {
  const supabase = await createClient();
  let query = supabase
    .from("items")
    .select(ITEM_COLUMNS)
    .eq("company_id", companyId);
  if (itemId !== undefined) query = query.eq("id", itemId);
  const { data, error } = await query.returns<ItemRow[]>();

  if (error) throw new Error(`linked items query failed: ${error.message}`);
  return (data ?? []).map((row) => ({
    id: row.id,
    name: row.name,
    archived: row.archived_at !== null,
    baseUnit: row.base_unit,
    unitSizeUnit: row.unit_size_unit,
    unitSize:
      row.unit_size_status === null
        ? null
        : {
            value: row.unit_size,
            unit: row.unit_size_unit,
            status: row.unit_size_status,
          },
    countPackageId: row.count_package_id,
    packages: row.packages.map((one) => ({
      id: one.id,
      name: one.name,
      quantity: { value: one.quantity, status: one.quantity_status },
      ofPackageId: one.of_package_id,
      archived: one.archived_at !== null,
    })),
  }));
}

// Names in use, to warn about a repeated one before anything is saved.
export async function getActiveNames(
  companyId: string,
): Promise<{ id: string; name: string }[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("items")
    .select("id, name")
    .eq("company_id", companyId)
    .is("archived_at", null);

  if (error) throw new Error(`item names query failed: ${error.message}`);
  return data ?? [];
}

export async function getItem(
  companyId: string,
  itemId: string,
): Promise<StoredItem | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("items")
    .select(ITEM_COLUMNS)
    .eq("company_id", companyId)
    .eq("id", itemId)
    .returns<ItemRow[]>();

  if (error) throw new Error(`item query failed: ${error.message}`);
  return data?.[0] ? fromRow(data[0]) : null;
}
