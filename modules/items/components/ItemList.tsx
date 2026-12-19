"use client";

// Active items, with search on the phone. Tapping an item opens it; tapping
// "Falta" opens the first question with no answer.
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Row, Rows, RowTitle } from "@/components/ui/Rows";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { searchKey } from "../text.ts";
import type { ListedItem } from "../types.ts";

export function ItemList({
  companyId,
  items,
}: {
  companyId: string;
  items: ListedItem[];
}) {
  const [search, setSearch] = useState("");
  // Opened from the home. In the address, so that coming back from an item
  // keeps it.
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
      {onlyMissing && (
        <div className="flex flex-wrap items-center justify-between gap-x-4">
          <p role="status">
            {incomplete.length === 0
              ? "Nada mais faltando."
              : incomplete.length === 1
                ? "1 insumo com algo faltando"
                : `${incomplete.length} insumos com algo faltando`}
          </p>
          <Button
            variant="link"
            onClick={() =>
              window.history.replaceState(null, "", window.location.pathname)
            }
          >
            Mostrar todos
          </Button>
        </div>
      )}
      <Field
        label="Procurar pelo nome"
        hideLabel
        placeholder="Procurar pelo nome"
        icon={
          <svg
            viewBox="0 0 24 24"
            width="22"
            height="22"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <circle cx="11" cy="11" r="6.5" />
            <path d="m16 16 4.5 4.5" />
          </svg>
        }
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
      {found.length > 0 && (
        <Rows label="Insumos">
          {found.map((item) => {
            const href = `/empresa/${companyId}/insumos/${item.id}`;
            const from = onlyMissing ? "de=falta" : "";
            const [first] = item.missing;
            return (
              <Row
                key={item.id}
                href={from ? `${href}?${from}` : href}
                end={
                  first && (
                    <Link
                      href={`${href}?passo=${first.target}${from && `&${from}`}`}
                      className="relative z-10 -my-1.5 inline-flex min-h-14 items-center px-2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-fg"
                    >
                      <StatusBadge status="missing" />
                      <span className="sr-only">
                        {" "}
                        {first.label}, {item.name}
                      </span>
                    </Link>
                  )
                }
              >
                <RowTitle title={item.name} line={item.line} />
              </Row>
            );
          })}
        </Rows>
      )}
    </>
  );
}
