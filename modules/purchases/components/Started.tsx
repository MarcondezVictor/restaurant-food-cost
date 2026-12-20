"use client";

// Invoices that were started on this phone and not saved yet.
import { useState } from "react";
import { Row, Rows, RowTitle } from "@/components/ui/Rows";
import { useHydrated } from "@/modules/items/components/Frame";
import { SearchField } from "@/modules/items/components/SearchField";
import { searchKey } from "@/modules/items/text";
import { isStarted } from "../draft.ts";
import { loadInvoice } from "../storage.ts";
import { linesCount } from "../text.ts";

type Props = {
  companyId: string;
  userId: string;
  suppliers: { id: string; name: string }[];
};

// "Nota começada, 2 linhas", by supplier.
function useStarted({ companyId, userId, suppliers }: Props) {
  if (!useHydrated()) return new Map<string, string>();
  return new Map(
    suppliers.flatMap(({ id }) => {
      const draft = loadInvoice({ userId, companyId, place: id });
      return draft && isStarted(draft)
        ? [[id, `Nota começada, ${linesCount(draft.lines.length)}`]]
        : [];
    }),
  );
}

const hrefOf = (companyId: string, supplierId: string) =>
  `/empresa/${companyId}/compras/lancar/${supplierId}/nova`;

export function StartedInvoices(props: Props) {
  const started = useStarted(props);
  if (started.size === 0) return null;
  return (
    <Rows label="Notas começadas">
      {props.suppliers
        .filter(({ id }) => started.has(id))
        .map(({ id, name }) => (
          <Row key={id} href={hrefOf(props.companyId, id)}>
            <RowTitle title={name} line={started.get(id)} />
          </Row>
        ))}
    </Rows>
  );
}

export function WhoseInvoice(props: Props) {
  const started = useStarted(props);
  const [search, setSearch] = useState("");
  const wanted = searchKey(search);
  const found = props.suppliers.filter(({ name }) =>
    searchKey(name).includes(wanted),
  );
  if (props.suppliers.length === 0)
    return (
      <p className="text-muted">
        Nenhum fornecedor ainda. Cadastre o primeiro para lançar a nota dele.
      </p>
    );
  return (
    <>
      <SearchField value={search} onChange={setSearch} />
      {found.length === 0 ? (
        <p role="status" className="text-muted">
          Nenhum fornecedor com esse nome.
        </p>
      ) : (
        <Rows label="Fornecedores">
          {found.map(({ id, name }) => (
            <Row key={id} href={hrefOf(props.companyId, id)}>
              <RowTitle title={name} line={started.get(id)} />
            </Row>
          ))}
        </Rows>
      )}
    </>
  );
}
