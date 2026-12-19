"use client";

import { Button } from "@/components/ui/Button";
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
    return <p className="text-muted">Nenhum insumo arquivado.</p>;

  return (
    <ul aria-label="Insumos arquivados" className="flex flex-col gap-3">
      {items.map((item) => (
        <li
          key={item.id}
          className="flex flex-col gap-3 rounded-card border border-border bg-surface p-4"
        >
          <div className="flex flex-col gap-1">
            <p className="font-semibold break-words">{item.name}</p>
            <p className="break-words text-muted">{item.line}</p>
          </div>
          <Button
            variant="secondary"
            loadingLabel="Trazendo…"
            onClick={() => restore(item.id)}
          >
            Trazer de volta<span className="sr-only"> {item.name}</span>
          </Button>
        </li>
      ))}
    </ul>
  );
}
