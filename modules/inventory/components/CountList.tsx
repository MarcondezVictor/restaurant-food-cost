// Counts, newest first, one page at a time.
import { Row, Rows, RowTitle } from "@/components/ui/Rows";
import { TextLink } from "@/components/ui/TextLink";
import { formatDay } from "@/modules/purchases/text";
import { resultLine } from "../text.ts";
import type { ListedCount } from "../types.ts";

export function CountList({
  path,
  listPath,
  query = "",
  current,
  counts,
  today,
  page,
  more,
  empty,
}: {
  // Of the counts.
  path: string;
  // Of this list, where the page goes after "pagina=".
  listPath: string;
  // After the address of a count, so the list beside it stays the same.
  query?: string;
  // The count open beside the list.
  current?: string;
  counts: readonly ListedCount[];
  today: string;
  page: number;
  more: boolean;
  empty: string;
}) {
  return (
    <>
      {counts.length === 0 ? (
        <p className="text-muted">{empty}</p>
      ) : (
        <Rows label="Contagens">
          {counts.map((one) => (
            <Row
              key={one.id}
              href={`${path}/${one.id}${query}`}
              current={one.id === current}
            >
              <RowTitle
                title={formatDay(one.date, today)}
                line={resultLine(one)}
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
