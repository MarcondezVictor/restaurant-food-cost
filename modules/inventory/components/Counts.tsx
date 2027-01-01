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
      title="Stock"
      action={
        <ButtonLink href={open ? `${path}/${open.id}` : `${path}/contar`}>
          {open ? "Go on counting" : "Count stock"}
        </ButtonLink>
      }
      hint="Choose a count on the list to see it here."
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
                ? "No finished counts yet."
                : "No counts yet. Two counts and the purchases between them show the food cost."
            }
          />
          {outflows}
          <TextLink href={`${path}/canceladas`}>See cancelled</TextLink>
        </>
      }
    >
      {children}
    </ListDetail>
  );
}
