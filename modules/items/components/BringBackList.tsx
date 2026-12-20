"use client";

// What is in the archive, with one tap to bring each one back.
import { Button } from "@/components/ui/Button";
import { RowTitle } from "@/components/ui/Rows";

export type Archived = { id: string; name: string; line: string };

export function BringBackList({
  label,
  empty,
  rows,
  onRestore,
}: {
  label: string;
  empty: string;
  rows: Archived[];
  onRestore: (id: string) => Promise<unknown>;
}) {
  if (rows.length === 0) return <p className="text-muted">{empty}</p>;
  return (
    <ul
      aria-label={label}
      className="flex flex-col divide-y divide-border rounded-card border border-border bg-surface"
    >
      {rows.map((one) => (
        <li
          key={one.id}
          className="flex min-h-14 items-center justify-between gap-3 px-4 py-1.5"
        >
          <div className="flex min-w-0 flex-col">
            <RowTitle title={one.name} line={one.line} />
          </div>
          <div className="shrink-0">
            <Button
              variant="link"
              loadingLabel="Trazendo…"
              onClick={() => onRestore(one.id)}
            >
              Trazer de volta
              <span className="sr-only">
                {" "}
                {one.name}, {one.line}
              </span>
            </Button>
          </div>
        </li>
      ))}
    </ul>
  );
}
