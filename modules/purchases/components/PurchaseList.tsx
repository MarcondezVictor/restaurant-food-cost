// Invoices, newest first, one page at a time.
import { Row, Rows, RowTitle } from "@/components/ui/Rows";
import { TextLink } from "@/components/ui/TextLink";
import { arrivalPhrase, formatDay, formatMoney } from "../text.ts";
import type { ListedPurchase } from "../types.ts";
import { ToCheck } from "./ToCheck.tsx";

export function PurchaseList({
  path,
  listPath,
  query = "",
  current,
  purchases,
  today,
  page,
  more,
  empty,
}: {
  // Of the invoices.
  path: string;
  // Of this list, where the page goes after "pagina=".
  listPath: string;
  // After the address of an invoice, so the list beside it stays the same.
  query?: string;
  // The invoice open beside the list.
  current?: string;
  purchases: ListedPurchase[];
  today: string;
  page: number;
  more: boolean;
  empty: string;
}) {
  return (
    <>
      {purchases.length === 0 ? (
        <p className="text-muted">{empty}</p>
      ) : (
        <Rows label="Notas">
          {purchases.map((one) => (
            <Row
              key={one.id}
              href={`${path}/nota/${one.id}${query}`}
              current={one.id === current}
              end={one.state === "to_check" && <ToCheck />}
            >
              <RowTitle
                title={one.supplierName}
                line={[
                  formatDay(one.date, today),
                  arrivalPhrase(one.arrival, today),
                  formatMoney(one.total),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              />
            </Row>
          ))}
        </Rows>
      )}
      {(page > 1 || more) && (
        <div className="flex flex-wrap justify-between gap-x-4">
          {page > 1 && (
            <TextLink href={`${listPath}pagina=${page - 1}`}>
              Ver mais novas
            </TextLink>
          )}
          {more && (
            <TextLink href={`${listPath}pagina=${page + 1}`}>
              Ver mais antigas
            </TextLink>
          )}
        </div>
      )}
    </>
  );
}

// "?pagina=2". Anything else is the first one.
export function readPage(value: unknown): number {
  return typeof value === "string" && /^[1-9]\d{0,3}$/.test(value)
    ? Number(value)
    : 1;
}
