"use client";

// Active items, with search on the phone. Tapping an item opens it; tapping
// "Missing" opens the first question with no answer.
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Row, Rows, RowTitle } from "@/components/ui/Rows";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { searchKey } from "../text.ts";
import type { ListedItem } from "../types.ts";
import { SearchField } from "./SearchField.tsx";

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
        No ingredients yet. Start with the ones you buy most.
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
              ? "Nothing missing now."
              : incomplete.length === 1
                ? "1 ingredient with something missing"
                : `${incomplete.length} ingredients with something missing`}
          </p>
          <Button
            variant="link"
            onClick={() =>
              window.history.replaceState(null, "", window.location.pathname)
            }
          >
            Show all
          </Button>
        </div>
      )}
      <SearchField value={search} onChange={setSearch} />
      {found.length === 0 && wanted !== "" && (
        <p role="status" className="text-muted">
          No ingredient with this name.
        </p>
      )}
      {found.length > 0 && (
        <Rows label="Ingredients">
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
                      href={
                        "path" in first
                          ? `${href}${first.path}`
                          : `${href}?passo=${first.target}${from && `&${from}`}`
                      }
                      className="relative z-10 -my-1.5 inline-flex min-h-14 items-center px-2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand"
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
