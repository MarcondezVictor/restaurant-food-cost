"use client";

// The suppliers and the products that were archived.
import {
  BringBackList,
  type Archived,
} from "@/modules/items/components/BringBackList";
import { useArchiveSupplier, useRemoveProduct } from "./useChange.ts";

export function ArchivedSuppliers({
  companyId,
  rows,
}: {
  companyId: string;
  rows: Archived[];
}) {
  const { restore } = useArchiveSupplier(companyId);
  return (
    <BringBackList
      label="Archived suppliers"
      empty="No archived suppliers."
      rows={rows}
      onRestore={restore}
    />
  );
}

export function RemovedProducts({
  companyId,
  supplierId,
  rows,
}: {
  companyId: string;
  supplierId: string;
  rows: Archived[];
}) {
  const { restore } = useRemoveProduct(companyId, supplierId);
  return (
    <BringBackList
      label="What left the list"
      empty="Nothing left this list."
      rows={rows}
      onRestore={restore}
    />
  );
}
