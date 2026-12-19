// From the rows of the database to the shape the sentences use. Pure: only
// relative imports, so `node --test` loads it.
import type { DataStatus } from "../../lib/data-status.ts";
import type { BaseUnit, ItemKind } from "./types.ts";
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
  base_unit: BaseUnit;
  unit_size: number | null;
  unit_size_unit: "g" | "ml" | null;
  unit_size_status: DataStatus | null;
  loss_percent: number | null;
  loss_status: DataStatus;
  count_package_id: string | null;
  packages: PackageRow[];
};

const stored = (value: number | null, status: DataStatus) => ({
  value: value === null ? null : String(value),
  status,
});

// Packages from the outside in. The wizard creates one chain. An item with
// two (a tub and a ladle) gets one after the other: enough for its line in
// the list, not for itemSentences(), which reads them as a single chain.
export function fromRow(row: ItemRow): NewItem {
  const active = row.packages.filter((one) => one.archived_at === null);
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
      name: one.name,
      quantity: stored(one.quantity, one.quantity_status),
    })),
    countLevel: level === -1 ? null : level,
  };
}
