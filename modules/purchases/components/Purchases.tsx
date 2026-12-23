// The invoices: the list, and on the computer the invoice chosen in it,
// beside it (#85). The list page and the page of an invoice both draw it, so
// the list is built once.
import { ButtonLink } from "@/components/ui/Button";
import { ListDetail } from "@/components/ui/ListDetail";
import { Row, Rows, RowTitle } from "@/components/ui/Rows";
import { TextLink } from "@/components/ui/TextLink";
import { dayOf } from "../rules.ts";
import type { ListedPurchase } from "../types.ts";
import { PurchaseList, readPage } from "./PurchaseList.tsx";
import { StartedInvoices } from "./Started.tsx";

export type ListSearch = { page: number; onlyToCheck: boolean };

// "?mostrar=conferir&pagina=2". Anything else is the first page of all.
export function readListSearch(
  search: Record<string, string | string[] | undefined>,
): ListSearch {
  return {
    page: readPage(search.pagina),
    onlyToCheck: search.mostrar === "conferir",
  };
}

// What goes after the address of an invoice, so the list beside it stays on
// the same page.
export function listQuery({ page, onlyToCheck }: ListSearch): string {
  const parts = [
    ...(onlyToCheck ? ["mostrar=conferir"] : []),
    ...(page > 1 ? [`pagina=${page}`] : []),
  ];
  return parts.length === 0 ? "" : `?${parts.join("&")}`;
}

export function Purchases({
  companyId,
  userId,
  search,
  purchases,
  more,
  suppliers,
  chosen,
  children,
}: {
  companyId: string;
  userId: string;
  search: ListSearch;
  purchases: ListedPurchase[];
  more: boolean;
  suppliers: { id: string; name: string }[];
  // The invoice open beside the list, and what it shows.
  chosen?: string;
  children?: React.ReactNode;
}) {
  const { page, onlyToCheck } = search;
  const path = `/empresa/${companyId}/compras`;
  // Where the list goes: on the computer, it keeps the invoice open.
  const here = chosen ? `${path}/nota/${chosen}` : path;

  return (
    <ListDetail
      title={onlyToCheck ? "Notas para conferir" : "Compras"}
      action={<ButtonLink href={`${path}/lancar`}>Lançar nota</ButtonLink>}
      hint="Escolha uma nota na lista para ver aqui."
      list={
        <>
          {onlyToCheck ? (
            <TextLink href={here}>Mostrar todas</TextLink>
          ) : (
            <>
              <Rows label="Cadastro">
                <Row href={`${path}/fornecedores`}>
                  <RowTitle title="Fornecedores" />
                </Row>
              </Rows>
              <StartedInvoices
                companyId={companyId}
                userId={userId}
                suppliers={suppliers}
              />
            </>
          )}
          <PurchaseList
            path={path}
            listPath={`${here}?${onlyToCheck ? "mostrar=conferir&" : ""}`}
            query={listQuery(search)}
            current={chosen}
            purchases={purchases}
            today={dayOf(new Date())}
            page={page}
            more={more}
            empty={
              onlyToCheck
                ? "Nenhuma nota para conferir."
                : "Nenhuma nota ainda. Comece pela última que chegou."
            }
          />
          <TextLink href={`${path}/canceladas`}>Ver canceladas</TextLink>
        </>
      }
    >
      {children}
    </ListDetail>
  );
}
