"use client";

// A saved invoice: what it says, what is still open, and the way to correct
// or cancel it. The desktop page (issue 105): the total, the sum of the lines
// and the difference as cards, and the lines as a table, which is a list on
// the phone.
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, ButtonLink } from "@/components/ui/Button";
import { DataTable, type Column } from "@/components/ui/DataTable";
import { Dialog } from "@/components/ui/Dialog";
import { NumberCard } from "@/components/ui/NumberCard";
import { Page, PageCards } from "@/components/ui/Page";
import { RowTitle } from "@/components/ui/Rows";
import { add, compare, toFraction } from "@/modules/items/fraction";
import { formatAmount } from "@/modules/items/text";
import { recalculateLine } from "../actions.ts";
import { currentBase } from "../draft.ts";
import { minus, netTotal, ZERO } from "../rules.ts";
import {
  costColumn,
  differencePhrase,
  extrasOf,
  formatMoney,
  fullDay,
  lineStatus,
  lineTitle,
  quantityOf,
  sharedPhrase,
  sumOf,
  unitCost,
} from "../text.ts";
import type { InvoiceProduct, SavedLine, SavedPurchase } from "../types.ts";
import { useCancelPurchase, useChange } from "./useChange.ts";

type Key = "product" | "quantity" | "value" | "unit";

// The words of the list and of "Salvar para conferir".
const STATE = { to_check: "Para conferir", checked: "Conferida" } as const;

export function PurchaseScreen({
  companyId,
  purchase,
  supplierName,
  products,
  list,
}: {
  companyId: string;
  purchase: SavedPurchase;
  supplierName: string;
  products: InvoiceProduct[];
  // The list it was opened from, on the same page: the way back.
  list: string;
}) {
  const router = useRouter();
  const { cancel, restore } = useCancelPurchase(companyId);
  const { draft, cancelled, state } = purchase;
  const edit = `/empresa/${companyId}/compras/lancar/${purchase.supplierId}/${draft.id}`;
  const isOpen = state === "to_check" && !cancelled;
  const total = toFraction(draft.total!)!;
  const sum = sumOf(draft);
  const gap = minus(sum, total);
  const addsUp = compare(gap, ZERO) === 0;
  const difference = differencePhrase(gap);
  const extras = extrasOf(draft);
  const lines = purchase.lines.map(netTotal).reduce(add, ZERO);
  const shared = cancelled ? null : sharedPhrase(draft);
  const productOf = (line: SavedLine) =>
    products.find(({ id }) => id === line.productId);
  const withExtras = costColumn({ ...draft, lines: purchase.lines });

  const columns: Column<Key>[] = [
    { key: "product", label: "Produto" },
    { key: "quantity", label: "Quantidade", numeric: true },
    { key: "value", label: "Valor", numeric: true },
    { key: "unit", label: "Custo por kg, l ou un", numeric: true },
  ];
  const rows = purchase.lines.map((line) => {
    const product = productOf(line);
    const net = netTotal(line);
    return {
      id: line.id,
      status: lineStatus(line, addsUp),
      cells: {
        product: lineTitle(line, product),
        quantity:
          product && line.quantity !== null
            ? quantityOf(product, line.quantity)
            : "Não é insumo",
        value: (
          <>
            {compare(net, ZERO) === 0 ? "de graça" : formatMoney(net)}
            {withExtras && line.cost !== null && (
              <span className="block text-caption whitespace-nowrap text-muted">
                {withExtras}: {formatMoney(line.cost)}
              </span>
            )}
          </>
        ),
        unit: unitCost(line, product) ?? "Falta",
      },
    };
  });
  // The lines that need a word more than their row.
  const notes = purchase.lines.filter((line) => {
    const product = productOf(line);
    return (
      line.inDoubt ||
      (product && line.base.value === null) ||
      (product && !cancelled && currentBase(line, product) !== null)
    );
  });

  const meaning = cancelled
    ? "Esta nota está cancelada. O preço dela não vale para os insumos."
    : isOpen
      ? (difference ?? "Ficou pergunta sem resposta.")
      : "A soma bate com o total, e o preço de cada linha vale para os insumos.";

  return (
    <Page
      tag={[
        cancelled ? "Cancelada" : STATE[state],
        fullDay(draft.date!),
        ...(draft.arrival ? [`Chegou em ${fullDay(draft.arrival)}`] : []),
        ...(draft.number ? [`Nota ${draft.number}`] : []),
      ].join(" · ")}
      title={supplierName}
      meaning={meaning}
      back={{ label: "Compras", href: list }}
      actions={
        cancelled ? (
          <Button loadingLabel="Trazendo…" onClick={() => restore(draft.id)}>
            Trazer de volta
          </Button>
        ) : (
          <>
            {isOpen && (
              <ButtonLink href={`${edit}?passo=conferir`}>Conferir</ButtonLink>
            )}
            <ButtonLink href={edit} variant={isOpen ? "secondary" : "primary"}>
              Corrigir nota
            </ButtonLink>
          </>
        )
      }
    >
      <PageCards label="A soma da nota">
        <NumberCard
          label="Total da nota"
          status="informed"
          value={formatMoney(total)}
          meaning="O valor que está escrito na nota."
        />
        <NumberCard
          label="Soma das linhas"
          status="informed"
          value={formatMoney(sum)}
          meaning={`As linhas, sem o desconto de cada uma: ${formatMoney(lines)}${extras
            .map(
              ({ kind, name, value }) =>
                `${kind === "discount" ? ", menos" : ", mais"} ${name} de ${formatMoney(value)}`,
            )
            .join("")}.`}
        />
        <NumberCard
          label="Diferença"
          status="informed"
          value={formatMoney(compare(gap, ZERO) < 0 ? minus(ZERO, gap) : gap)}
          meaning={
            difference
              ? `${difference} Confira as linhas, o frete e o total.`
              : "A soma das linhas bate com o total da nota."
          }
        />
      </PageCards>

      <DataTable
        label="Linhas da nota"
        meaning={
          withExtras
            ? `Embaixo do valor, ${withExtras.toLowerCase()}: a linha com a sua parte. O custo por kg, l ou un já tem essa parte e é o que vai para as receitas.`
            : "O custo por kg, l ou un é o que vai para as receitas."
        }
        columns={columns}
        main="value"
        rows={rows}
        empty="Esta nota não tem linhas."
      />
      {shared && <p className="text-muted">{shared}</p>}

      {notes.length > 0 && (
        <ul
          aria-label="Para olhar nas linhas"
          className="flex flex-col divide-y divide-border rounded-card border border-border bg-surface"
        >
          {notes.map((line) => (
            <Note
              key={line.id}
              ids={{ companyId, purchaseId: draft.id }}
              line={line}
              product={productOf(line)}
              isClosed={cancelled}
            />
          ))}
        </ul>
      )}

      {!cancelled && (
        <div className="flex justify-end">
          <Button
            variant="dangerLink"
            loadingLabel="Cancelando…"
            onClick={async () => {
              if (await cancel(draft.id)) router.replace(list);
            }}
          >
            Cancelar nota
          </Button>
        </div>
      )}
    </Page>
  );
}

// What a line needs said: in doubt, no size, or a size that changed after it
// was saved.
function Note({
  ids,
  line,
  product,
  isClosed,
}: {
  ids: { companyId: string; purchaseId: string };
  line: SavedLine;
  product: InvoiceProduct | undefined;
  isClosed: boolean;
}) {
  const change = useChange();
  const [asking, setAsking] = useState(false);
  const amount = (value: string) =>
    formatAmount(toFraction(value)!, product!.baseUnit);
  const stored = line.base.value as string | null;
  const now = product && !isClosed ? currentBase(line, product) : null;

  return (
    <li className="flex flex-col gap-1 px-4 py-2.5">
      <RowTitle title={lineTitle(line, product)} />
      {line.inDoubt && (
        <p className="text-simulated">
          Em dúvida: não conta como último preço até alguém conferir.
        </p>
      )}
      {product && stored === null && (
        <p className="text-simulated">
          {product.missing?.sentence ?? "Falta a medida do produto."}
        </p>
      )}
      {now !== null && (
        <div>
          <p>
            Foi salva como {amount(stored!)}. Com a embalagem de hoje seriam{" "}
            {amount(now)}.
          </p>
          <Button variant="link" onClick={() => setAsking(true)}>
            Usar {amount(now)} nesta linha
          </Button>
          <Dialog
            open={asking}
            title={`Usar ${amount(now)} nesta linha?`}
            message={`Só mude se ${amount(stored!)} estava errado quando a nota chegou. Não dá para desfazer.`}
            confirmLabel={`Usar ${amount(now)}`}
            onCancel={() => setAsking(false)}
            onConfirm={async () => {
              await change(() =>
                recalculateLine({ ...ids, lineId: line.id, base: now }),
              );
              setAsking(false);
            }}
          />
        </div>
      )}
    </li>
  );
}
