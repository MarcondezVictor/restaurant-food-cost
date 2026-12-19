"use client";

// Active items, with search on the phone. Archiving is one tap, with no
// confirmation, because the toast offers "Desfazer" (AGENTS.md 9.4).
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { useToast } from "@/components/ui/Toast";
import { archiveItem, restoreItem } from "../actions.ts";
import { searchKey } from "../text.ts";
import type { ItemActionResult, ListedItem } from "../types.ts";

const OFFLINE =
  "Sem resposta da internet. Atualize a tela e confira a lista antes de tentar de novo.";

export function ItemList({
  companyId,
  items,
}: {
  companyId: string;
  items: ListedItem[];
}) {
  const toast = useToast();
  const [search, setSearch] = useState("");

  // `undo` shows up only after a success.
  async function run(
    action: (input: unknown) => Promise<ItemActionResult>,
    itemId: string,
    undo?: () => void,
  ) {
    let result: ItemActionResult;
    try {
      result = await action({ companyId, itemId });
    } catch {
      // The call failed on the way: the server may or may not have it.
      toast({ tone: "danger", message: OFFLINE });
      return;
    }
    toast(
      result.status === "ok"
        ? { message: result.message, undo }
        : { tone: "danger", message: result.message },
    );
  }

  const archive = (itemId: string) =>
    run(archiveItem, itemId, () => void run(restoreItem, itemId));

  if (items.length === 0) {
    return (
      <p className="text-muted">
        Nenhum insumo ainda. Comece pelos que você mais compra.
      </p>
    );
  }

  const wanted = searchKey(search);
  const found = items.filter((item) => searchKey(item.name).includes(wanted));

  return (
    <>
      <Field
        label="Procurar pelo nome"
        name="search"
        type="search"
        inputMode="search"
        autoComplete="off"
        value={search}
        onChange={setSearch}
      />
      {found.length === 0 && (
        <p role="status" className="text-muted">
          Nenhum insumo com esse nome.
        </p>
      )}
      <ul aria-label="Insumos" className="flex flex-col gap-3">
        {found.map((item) => (
          <li
            key={item.id}
            className="flex items-center gap-3 rounded-card border border-border bg-surface p-4"
          >
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <p className="font-semibold break-words">{item.name}</p>
              <p className="text-muted break-words">{item.line}</p>
              {item.missing && (
                <p className="flex flex-wrap items-center gap-2">
                  <StatusBadge status="missing" />
                  <span>{item.missing}</span>
                </p>
              )}
            </div>
            <div className="shrink-0">
              <Button
                variant="secondary"
                loadingLabel="Arquivando…"
                onClick={() => archive(item.id)}
              >
                Arquivar<span className="sr-only"> {item.name}</span>
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
