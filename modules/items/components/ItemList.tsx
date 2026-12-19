"use client";

// Active items, with search on the phone and a shortcut to the ones with
// something missing. Tapping an item opens it; tapping what is missing opens
// that question.
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { searchKey } from "../text.ts";
import type { ListedItem } from "../types.ts";
import { useArchive } from "./useArchive.ts";

export function ItemList({
  companyId,
  items,
}: {
  companyId: string;
  items: ListedItem[];
}) {
  const { archive } = useArchive(companyId);
  const [search, setSearch] = useState("");
  // In the address, so that coming back from an item keeps it.
  const onlyMissing = useSearchParams().get("mostrar") === "falta";

  if (items.length === 0) {
    return (
      <p className="text-muted">
        Nenhum insumo ainda. Comece pelos que você mais compra.
      </p>
    );
  }

  const incomplete = items.filter((item) => item.missing.length > 0);
  const wanted = searchKey(search);
  const found = (onlyMissing ? incomplete : items).filter((item) =>
    searchKey(item.name).includes(wanted),
  );

  return (
    <>
      {(incomplete.length > 0 || onlyMissing) && (
        <div className="flex flex-col gap-1">
          {onlyMissing && (
            <p role="status">
              {incomplete.length === 0
                ? "Nada mais faltando."
                : countOfItems(incomplete.length)}
            </p>
          )}
          <button
            type="button"
            onClick={() =>
              window.history.replaceState(
                null,
                "",
                onlyMissing ? window.location.pathname : "?mostrar=falta",
              )
            }
            className="inline-flex min-h-tap items-center self-start text-left text-body text-fg underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fg"
          >
            {onlyMissing ? "Mostrar todos" : countOfItems(incomplete.length)}
          </button>
        </div>
      )}
      <Field
        label="Procurar pelo nome"
        name="search"
        type="search"
        inputMode="search"
        autoComplete="off"
        value={search}
        onChange={setSearch}
      />
      {found.length === 0 && wanted !== "" && (
        <p role="status" className="text-muted">
          Nenhum insumo com esse nome.
        </p>
      )}
      <ul aria-label="Insumos" className="flex flex-col gap-3">
        {found.map((item) => {
          const href = `/empresa/${companyId}/insumos/${item.id}`;
          const from = onlyMissing ? { de: "falta" } : {};
          return (
            <li
              key={item.id}
              className="flex flex-col gap-2 rounded-card border border-border bg-surface p-4"
            >
              <div className="flex items-center gap-3">
                <Link
                  href={{ pathname: href, query: from }}
                  className="flex min-h-tap min-w-0 flex-1 flex-col justify-center gap-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fg"
                >
                  <span className="font-semibold break-words underline">
                    {item.name}
                  </span>
                  <span className="break-words text-muted">{item.line}</span>
                </Link>
                <div className="shrink-0">
                  <Button
                    variant="secondary"
                    loadingLabel="Arquivando…"
                    onClick={() => archive(item.id)}
                  >
                    Arquivar<span className="sr-only"> {item.name}</span>
                  </Button>
                </div>
              </div>
              {item.missing.map(({ target, label }) => (
                <Link
                  key={target}
                  href={{ pathname: href, query: { passo: target, ...from } }}
                  className="flex min-h-tap flex-wrap items-center gap-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fg"
                >
                  <StatusBadge status="missing" />
                  <span className="min-w-0 break-words underline">{label}</span>
                </Link>
              ))}
            </li>
          );
        })}
      </ul>
    </>
  );
}

function countOfItems(items: number): string {
  return items === 1
    ? "1 insumo com algo faltando"
    : `${items} insumos com algo faltando`;
}
