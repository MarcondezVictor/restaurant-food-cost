"use client";

import { useState } from "react";
import { Row, Rows, RowTitle } from "@/components/ui/Rows";
import { SearchField } from "@/modules/items/components/SearchField";
import { searchKey } from "@/modules/items/text";
import type { ListedSupplier } from "../types.ts";

export function SupplierList({
  listPath,
  suppliers,
}: {
  listPath: string;
  suppliers: ListedSupplier[];
}) {
  const [search, setSearch] = useState("");
  if (suppliers.length === 0)
    return (
      <p className="text-muted">
        Nenhum fornecedor ainda. Comece por quem entrega toda semana.
      </p>
    );

  const wanted = searchKey(search);
  const found = suppliers.filter((one) => searchKey(one.name).includes(wanted));
  return (
    <>
      <SearchField value={search} onChange={setSearch} />
      {found.length === 0 ? (
        <p role="status" className="text-muted">
          Nenhum fornecedor com esse nome.
        </p>
      ) : (
        <Rows label="Fornecedores">
          {found.map((one) => (
            <Row key={one.id} href={`${listPath}/${one.id}`}>
              <RowTitle title={one.name} line={one.line} />
            </Row>
          ))}
        </Rows>
      )}
    </>
  );
}
