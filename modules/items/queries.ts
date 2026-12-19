// Reads for the items module. Server only: every query runs with the user's
// session and is filtered again by RLS.
import { createClient } from "@/lib/supabase/server";
import { fromRow, type ItemRow } from "./stored.ts";
import { itemLine, joinWords, missingOf } from "./summary.ts";
import type { ListedItem } from "./types.ts";
import type { NewItem } from "./wizard.ts";

const ITEM_COLUMNS = `
  id, name, kind, base_unit, unit_size, unit_size_unit, unit_size_status,
  loss_percent, loss_status, count_package_id,
  packages:item_packages!item_packages_item_fkey(
    id, name, quantity, quantity_status, of_package_id, archived_at
  )
`;

// Active items, by name.
export async function getItems(companyId: string): Promise<ListedItem[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("items")
    .select(ITEM_COLUMNS)
    .eq("company_id", companyId)
    .is("archived_at", null)
    .returns<ItemRow[]>();

  if (error) throw new Error(`items query failed: ${error.message}`);

  return (data ?? [])
    .map((row) => {
      const item = fromRow(row);
      return {
        id: item.id,
        name: item.name,
        line: itemLine(item),
        missing: joinWords(missingOf(item)),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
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
): Promise<NewItem | null> {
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
