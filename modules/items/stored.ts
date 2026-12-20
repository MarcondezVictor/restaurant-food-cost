// From the rows of the database to the shape the sentences use. Pure: only
// relative imports, so `node --test` loads it.
import type { DataStatus } from "../../lib/data-status.ts";
import type { BaseUnit, ItemGroup, ItemKind } from "./types.ts";
import type { NewItem } from "./wizard.ts";

export type PackageRow = {
  id: string;
  name: string;
  quantity: number | null;
  quantity_status: DataStatus;
  of_package_id: string | null;
  archived_at: string | null;
};

export type ItemRow = {
  id: string;
  name: string;
  kind: ItemKind;
  item_group: ItemGroup | null;
  base_unit: BaseUnit;
  unit_size: number | null;
  unit_size_unit: "g" | "ml" | null;
  unit_size_status: DataStatus | null;
  loss_percent: number | null;
  loss_status: DataStatus;
  count_package_id: string | null;
  archived_at: string | null;
  packages: PackageRow[];
};

// What the sentences need, and what changing one answer needs.
export type StoredItem = Omit<NewItem, "packages" | "group"> & {
  // null: registered before the question existed, and nobody answered yet.
  group: ItemGroup | null;
  packages: (NewItem["packages"][number] & {
    id: string;
    innerId: string | null;
    // Still in use inside this item, but not offered for new use.
    archived: boolean;
  })[];
  // Taken out. Bringing one back also brings what is inside of it (`insideIds`),
  // if that was taken out too.
  removed: (NewItem["packages"][number] & {
    id: string;
    insideIds: string[];
  })[];
  countPackageId: string | null;
  archived: boolean;
  // It has a package, or had one: the database keeps the base unit. Its page
  // also sets this when a supplier sells it or sold it.
  unitLocked: boolean;
};

const stored = (value: number | null, status: DataStatus) => ({
  value: value === null ? null : String(value),
  status,
});

function removedOf({ packages }: ItemRow): StoredItem["removed"] {
  const byId = new Map(packages.map((one) => [one.id, one]));
  const insideIds = (one: PackageRow): string[] => {
    const inner = one.of_package_id && byId.get(one.of_package_id);
    if (!inner) return [];
    const deeper = insideIds(inner);
    return inner.archived_at === null ? deeper : [inner.id, ...deeper];
  };
  return packages
    .filter((one) => one.archived_at !== null)
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"))
    .map((one) => ({
      id: one.id,
      name: one.name,
      inner: byId.get(one.of_package_id ?? "")?.name ?? null,
      quantity: stored(one.quantity, one.quantity_status),
      insideIds: insideIds(one),
    }));
}

// Packages from the outside in, one chain after the other. An archived package
// is left out, unless the item still uses it (ADR 0012: archived is not
// broken).
export function fromRow(row: ItemRow): StoredItem {
  const active = row.packages.filter((one) => one.archived_at === null);
  const keep = (id: string | null) => {
    const one = row.packages.find((other) => other.id === id);
    if (!one || active.includes(one)) return;
    active.push(one);
    keep(one.of_package_id);
  };
  keep(row.count_package_id);
  for (const one of [...active]) keep(one.of_package_id);
  // The database returns rows in any order: by name, the screen stays still.
  active.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  const inside = new Set(active.map((one) => one.of_package_id));
  const ordered: PackageRow[] = [];
  for (const outer of active.filter((one) => !inside.has(one.id))) {
    let one: PackageRow | undefined = outer;
    while (one && !ordered.includes(one)) {
      ordered.push(one);
      const next: string | null = one.of_package_id;
      one = active.find((other) => other.id === next);
    }
  }
  const level = ordered.findIndex((one) => one.id === row.count_package_id);
  return {
    id: row.id,
    name: row.name,
    kind: row.kind,
    group: row.item_group,
    baseUnit: row.base_unit,
    unitSize:
      row.unit_size_status === null
        ? null
        : {
            ...stored(row.unit_size, row.unit_size_status),
            unit: row.unit_size_unit,
          },
    loss: stored(row.loss_percent, row.loss_status),
    packages: ordered.map((one) => ({
      id: one.id,
      innerId: one.of_package_id,
      archived: one.archived_at !== null,
      name: one.name,
      inner:
        active.find((other) => other.id === one.of_package_id)?.name ?? null,
      quantity: stored(one.quantity, one.quantity_status),
    })),
    removed: removedOf(row),
    countLevel: level === -1 ? null : level,
    countPackageId: row.count_package_id,
    archived: row.archived_at !== null,
    unitLocked: row.packages.length > 0,
  };
}
