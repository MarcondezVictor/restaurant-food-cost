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
      label="Fornecedores arquivados"
      empty="Nenhum fornecedor arquivado."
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
      label="O que saiu da lista"
      empty="Nada saiu desta lista."
      rows={rows}
      onRestore={restore}
    />
  );
}
