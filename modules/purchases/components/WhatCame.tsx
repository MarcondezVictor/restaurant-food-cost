"use client";

// The products of the supplier: the ones that came get a line.
import { useState } from "react";
import type { Back } from "@/components/ui/BackHeader";
import { BottomBar } from "@/components/ui/BottomBar";
import { Button } from "@/components/ui/Button";
import { Row, Rows, RowTitle } from "@/components/ui/Rows";
import { StatusLine } from "@/components/ui/StatusLine";
import { Frame } from "@/modules/items/components/Frame";
import { SearchField } from "@/modules/items/components/SearchField";
import { searchKey } from "@/modules/items/text";
import { NO_LINES } from "../draft.ts";
import { dayOf } from "../rules.ts";
import {
  arrivalPhrase,
  extrasLine,
  formatDay,
  formatMoney,
  lastTime,
  lineSummary,
  sumOf,
} from "../text.ts";
import type { Draft, History, InvoiceProduct } from "../types.ts";
import type { Open } from "./InvoiceEditor.tsx";

// A shorter list is seen at once.
const SEARCH_FROM = 9;

const join = (parts: readonly (string | null)[]) =>
  parts.filter(Boolean).join(" · ");

export function WhatCame({
  draft,
  supplierName,
  products,
  history,
  back,
  open,
  children,
}: {
  draft: Draft;
  supplierName: string;
  products: InvoiceProduct[];
  history: History;
  back: Back;
  open: Open;
  // What to say before the list.
  children?: React.ReactNode;
}) {
  const [search, setSearch] = useState("");
  const [error, setError] = useState(false);
  const wanted = searchKey(search);
  const linesOf = (id: string) =>
    draft.lines.filter((one) => one.productId === id);
  const listed = products.filter(
    (one) => !one.archived || linesOf(one.id).length > 0,
  );
  const found = listed.filter((one) => searchKey(one.title).includes(wanted));

  return (
    <Frame title="O que veio?" back={back} note={supplierName} screen="veio">
      {children}
      <p className="text-muted">
        {listed.length === 0
          ? "Esse fornecedor ainda não tem produtos. Toque em “Veio outra coisa”."
          : "Toque só no que veio nesta nota."}
      </p>
      {listed.length >= SEARCH_FROM && (
        <SearchField value={search} onChange={setSearch} />
      )}
      {listed.length > 0 && found.length === 0 && (
        <p role="status" className="text-muted">
          Nenhum produto com esse nome.
        </p>
      )}
      {found.length > 0 && (
        <Rows label="Produtos">
          {found.flatMap((product) => {
            const lines = linesOf(product.id);
            if (lines.length === 0)
              return (
                <Row
                  key={product.id}
                  onClick={() => open(`produto-${product.id}`)}
                >
                  <RowTitle
                    title={product.title}
                    line={join([
                      lastTime(product, history.products.get(product.id)),
                      product.mark,
                    ])}
                  />
                </Row>
              );
            return lines.map((line) => (
              <Row
                key={line.id}
                onClick={() => open(`linha-${line.id}`)}
                end={<Came />}
              >
                <RowTitle
                  title={product.title}
                  line={lineSummary(line, product)}
                />
              </Row>
            ));
          })}
        </Rows>
      )}
      <Rows label="O resto da nota">
        {draft.lines
          .filter((one) => one.productId === null)
          .map((line) => (
            <Row
              key={line.id}
              onClick={() => open(`linha-${line.id}`)}
              end={<Came />}
            >
              <RowTitle
                title={line.description!}
                line={lineSummary(line, undefined)}
              />
            </Row>
          ))}
        <Row onClick={() => open("outra")}>
          <RowTitle title="Veio outra coisa" />
        </Row>
        <Row onClick={() => open("extras")}>
          <RowTitle
            title="Frete, impostos ou desconto da nota"
            line={extrasLine(draft)}
          />
        </Row>
        <Row onClick={() => open("papel", "veio")}>
          <RowTitle
            title="Data, total e número"
            line={join([
              formatDay(draft.date!, dayOf(new Date())),
              arrivalPhrase(draft.arrival, dayOf(new Date())),
              formatMoney(draft.total!),
              draft.number && `nota ${draft.number}`,
            ])}
          />
        </Row>
      </Rows>
      <BottomBar>
        {error && draft.lines.length === 0 && (
          <StatusLine tone="danger">{NO_LINES}</StatusLine>
        )}
        <p role="status" className="text-center text-muted">
          Somou {formatMoney(sumOf(draft))} de {formatMoney(draft.total!)}
        </p>
        <Button
          onClick={() =>
            draft.lines.length === 0 ? setError(true) : open("conferir")
          }
        >
          Conferir
        </Button>
      </BottomBar>
    </Frame>
  );
}

function Came() {
  return (
    <span className="text-real">
      <svg
        viewBox="0 0 24 24"
        width="22"
        height="22"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="m5 13 4.5 4.5L19 7" />
      </svg>
      <span className="sr-only">Já está na nota</span>
    </span>
  );
}
