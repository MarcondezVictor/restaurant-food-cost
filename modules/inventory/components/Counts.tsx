// The counts: the list, and on the computer the count chosen in it, beside it
// (#85). The list page and the page of a count both draw it, so the list is
// built once.
import { ButtonLink } from "@/components/ui/Button";
import { ListDetail } from "@/components/ui/ListDetail";
import { TextLink } from "@/components/ui/TextLink";
import { dayOf } from "@/modules/purchases/rules";
import type { ListedCount } from "../types.ts";
import { CountList } from "./CountList.tsx";
import { OpenCount } from "./OpenCount.tsx";

export function Counts({
  companyId,
  page,
  counts,
  more,
  open,
  outflows,
  chosen,
  children,
}: {
  companyId: string;
  page: number;
  counts: readonly ListedCount[];
  more: boolean;
  open: ListedCount | null;
  // The way to what left the stock (the food cost module draws it).
  outflows: React.ReactNode;
  // The count open beside the list, and what it shows.
  chosen?: string;
  children?: React.ReactNode;
}) {
  const path = `/empresa/${companyId}/estoque`;
  const today = dayOf(new Date());
  // Where the pages of the list go: on the computer, they keep the count open.
  const here = chosen ? `${path}/${chosen}` : path;

  return (
    <ListDetail
      title="Estoque"
      action={
        <ButtonLink href={open ? `${path}/${open.id}` : `${path}/contar`}>
          {open ? "Continuar contagem" : "Contar estoque"}
        </ButtonLink>
      }
      hint="Escolha uma contagem na lista para ver aqui."
      list={
        <>
          {open && (
            <OpenCount
              companyId={companyId}
              count={open}
              today={today}
              current={open.id === chosen}
            />
          )}
          <CountList
            path={path}
            listPath={`${here}?`}
            query={page > 1 ? `?pagina=${page}` : ""}
            current={chosen}
            counts={counts}
            today={today}
            page={page}
            more={more}
            empty={
              open
                ? "Nenhuma contagem terminada ainda."
                : "Nenhuma contagem ainda. Duas contagens e as compras entre elas mostram o custo da comida."
            }
          />
          {outflows}
          <TextLink href={`${path}/canceladas`}>Ver canceladas</TextLink>
        </>
      }
    >
      {children}
    </ListDetail>
  );
}
