// The lines of a page (issue 105), one markup for both sizes so nothing is sent
// twice over 3G. From 1024 px it is a table: one row per line, the numbers at
// the right, the data status in the last column. Below, CSS makes it the
// phone list: the name at the left with the main number at its right, the
// status under the number, and the other columns as short lines under the
// name ("Quantidade: 2 caixas").
//
// Each row has its status (AGENTS.md 9.2, golden rule 2); the table has one
// sentence above it that says what its numbers mean. The explicit roles keep
// it a table for screen readers when CSS changes how it is drawn.
//
// A row that opens something has its name as a RowTarget: the whole row is
// what you tap, as a Row of Rows.tsx, and it shows under the mouse.
import Link from "next/link";
import type { DataStatus } from "./rules.ts";
import { StatusBadge } from "./StatusBadge.tsx";

export type Column<K extends string> = {
  key: K;
  label: string;
  // Numbers sit at the right.
  numeric?: boolean;
};

export type TableRow<K extends string> = {
  id: string;
  status: DataStatus;
  cells: Record<K, React.ReactNode>;
};

const CELL = "lg:px-3 lg:py-2.5 lg:align-middle lg:first:pl-4 lg:last:pr-4";

export function DataTable<K extends string>({
  label,
  meaning,
  columns,
  main,
  rows,
  empty,
}: {
  // What the lines are, read by screen readers: "Invoice lines".
  label: string;
  // One sentence above the table: what its numbers mean.
  meaning: string;
  // The first one names the line.
  columns: readonly Column<K>[];
  // The column whose number sits at the right of the name on the phone;
  // not the first one.
  main: K;
  rows: readonly TableRow<K>[];
  // Said in place of the table when there is no line.
  empty: string;
}) {
  const [name, ...rest] = columns;

  return (
    <div className="flex flex-col gap-2">
      <p className="text-body break-words">{meaning}</p>
      {rows.length === 0 ? (
        <p className="rounded-card border border-border bg-surface px-4 py-3 text-muted">
          {empty}
        </p>
      ) : (
        // Sideways inside its own box if the room is too small: the status
        // column is never cut off.
        <div className="overflow-x-auto rounded-card border border-border bg-surface">
          <table
            role="table"
            aria-label={label}
            className="block w-full border-collapse text-body lg:table"
          >
            {/* A block on the phone: a row group ignores the clip of sr-only, and
                the names would stretch the page sideways. */}
            <thead role="rowgroup" className="max-lg:sr-only max-lg:block">
              <tr role="row">
                {columns.map((column) => (
                  <th
                    key={column.key}
                    role="columnheader"
                    scope="col"
                    className={`${CELL} text-label font-semibold text-muted ${column.numeric ? "text-right" : "text-left"}`}
                  >
                    {column.label}
                  </th>
                ))}
                <th
                  role="columnheader"
                  scope="col"
                  className={`${CELL} text-left text-label font-semibold text-muted`}
                >
                  Status
                </th>
              </tr>
            </thead>
            <tbody
              role="rowgroup"
              className="block divide-y divide-border lg:table-row-group lg:border-t lg:border-border"
            >
              {rows.map((row) => (
                <tr
                  key={row.id}
                  role="row"
                  className="relative grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 px-4 py-2.5 has-[[data-row-target]]:hover:bg-hover lg:table-row lg:p-0"
                >
                  <td
                    role="cell"
                    className={`${CELL} col-start-1 row-start-1 font-semibold break-words lg:font-normal`}
                  >
                    {row.cells[name.key]}
                  </td>
                  {rest.map((column) => {
                    const isMain = column.key === main;
                    return (
                      <td
                        key={column.key}
                        role="cell"
                        className={`${CELL} break-words ${column.numeric ? "lg:text-right" : ""} ${
                          isMain
                            ? "col-start-2 row-start-1 text-right"
                            : "col-start-1 text-caption text-muted lg:text-body lg:text-fg"
                        }`}
                      >
                        {!isMain && (
                          <span className="lg:hidden">{column.label}: </span>
                        )}
                        {row.cells[column.key]}
                      </td>
                    );
                  })}
                  <td
                    role="cell"
                    className={`${CELL} col-start-2 row-start-2 text-right lg:text-left`}
                  >
                    <StatusBadge status={row.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// The link or button covers the whole row through ::after. On the phone its
// name sits at the top, in line with the number at its right.
const TARGET =
  "flex min-h-tap min-w-0 flex-col text-left outline-none lg:justify-center after:absolute after:inset-0 focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-brand";

// The name of a row that opens something (its first cell).
export function RowTarget({
  children,
  ...target
}: { children: React.ReactNode } & (
  { href: string } | { onClick: () => void }
)) {
  return "href" in target ? (
    <Link data-row-target href={target.href} className={TARGET}>
      {children}
    </Link>
  ) : (
    <button
      data-row-target
      type="button"
      onClick={target.onClick}
      className={TARGET}
    >
      {children}
    </button>
  );
}
