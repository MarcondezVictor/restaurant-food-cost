"use client";

import { Button } from "@/components/ui/Button";
import { RowTitle } from "@/components/ui/Rows";
import type { ListedItem } from "../types.ts";
import { useArchive } from "./useArchive.ts";

export function ArchivedList({
  companyId,
  items,
}: {
  companyId: string;
  items: ListedItem[];
}) {
  const { restore } = useArchive(companyId);

  if (items.length === 0)
    return <p className="text-muted">No archived ingredients.</p>;

  return (
    <ul
      aria-label="Archived ingredients"
      className="flex flex-col divide-y divide-border rounded-card border border-border bg-surface"
    >
      {items.map((item) => (
        <li
          key={item.id}
          className="flex min-h-14 items-center justify-between gap-3 px-4 py-1.5"
        >
          <div className="flex min-w-0 flex-col">
            <RowTitle title={item.name} line={item.line} />
          </div>
          <div className="shrink-0">
            <Button
              variant="link"
              loadingLabel="Bringing back…"
              onClick={() => restore(item.id)}
            >
              Bring back<span className="sr-only"> {item.name}</span>
            </Button>
          </div>
        </li>
      ))}
    </ul>
  );
}
