"use client";

// A saved invoice: what it says, what is still open, and the way to correct
// or cancel it.
import { useRouter } from "next/navigation";
import { useState } from "react";
import { BottomBar } from "@/components/ui/BottomBar";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { RowTitle } from "@/components/ui/Rows";
import { Frame } from "@/modules/items/components/Frame";
import { toFraction } from "@/modules/items/fraction";
import { formatAmount } from "@/modules/items/text";
import { recalculateLine } from "../actions.ts";
import { currentBase } from "../draft.ts";
import { minus } from "../rules.ts";
import {
  costLine,
  differencePhrase,
  extrasOf,
  formatMoney,
  fullDay,
  lineSummary,
  lineTitle,
  sharedPhrase,
  sumOf,
} from "../text.ts";
import type { InvoiceProduct, SavedLine, SavedPurchase } from "../types.ts";
import { ToCheck } from "./ToCheck.tsx";
import { useCancelPurchase, useChange } from "./useChange.ts";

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
  const difference = differencePhrase(
    minus(sumOf(draft), toFraction(draft.total!)!),
  );
  const extras = extrasOf(draft);
  const shared = cancelled ? null : sharedPhrase(draft);

  return (
    <Frame
      title={supplierName}
      back={{ label: "Compras", href: list }}
      screen="nota"
      question={false}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-muted">
          {fullDay(draft.date!)}
          {draft.number && ` · Nota ${draft.number}`}
        </p>
        {isOpen && <ToCheck />}
      </div>
      {cancelled && (
        <p>Esta nota está cancelada. O preço dela não vale para os insumos.</p>
      )}
      {isOpen && <p>{difference ?? "Ficou pergunta sem resposta."}</p>}

      <ul
        aria-label="Linhas da nota"
        className="flex flex-col divide-y divide-border rounded-card border border-border bg-surface"
      >
        {purchase.lines.map((line) => (
          <Line
            key={line.id}
            ids={{ companyId, purchaseId: draft.id }}
            line={line}
            product={products.find(({ id }) => id === line.productId)}
            cost={costLine(
              line,
              draft,
              products.find(({ id }) => id === line.productId),
            )}
            isClosed={cancelled}
          />
        ))}
        {extras.map(({ name, value }) => (
          <Amount key={name} name={name} value={value} />
        ))}
        <Amount name="total" value={draft.total!} strong />
      </ul>
      {shared && <p className="text-muted">{shared}</p>}

      {cancelled ? (
        <BottomBar>
          <Button loadingLabel="Trazendo…" onClick={() => restore(draft.id)}>
            Trazer de volta
          </Button>
        </BottomBar>
      ) : (
        <>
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
          <BottomBar>
            {isOpen && (
              <ButtonLink href={`${edit}?passo=conferir`}>Conferir</ButtonLink>
            )}
            <ButtonLink href={edit} variant={isOpen ? "secondary" : "primary"}>
              Corrigir nota
            </ButtonLink>
          </BottomBar>
        </>
      )}
    </Frame>
  );
}

function Amount({
  name,
  value,
  strong = false,
}: {
  name: string;
  value: string;
  strong?: boolean;
}) {
  return (
    <li
      className={`flex items-center justify-between gap-3 px-4 py-2.5 ${strong ? "font-semibold" : ""}`}
    >
      <span className="first-letter:uppercase">{name}</span>
      <span>{formatMoney(value)}</span>
    </li>
  );
}

function Line({
  ids,
  line,
  product,
  cost,
  isClosed,
}: {
  ids: { companyId: string; purchaseId: string };
  line: SavedLine;
  product: InvoiceProduct | undefined;
  // With its part of what is outside of the lines. null: it has none.
  cost: string | null;
  isClosed: boolean;
}) {
  const change = useChange();
  const [asking, setAsking] = useState(false);
  const amount = (value: string) =>
    formatAmount(toFraction(value)!, product!.baseUnit);
  const stored = line.base.value as string | null;
  const now = product && !isClosed ? currentBase(line, product) : null;
  // "= 720 unidades", when it says more than the line itself.
  const isOtherMeasure =
    product && stored !== null && product.looseUnit !== product.baseUnit;

  return (
    <li className="flex flex-col gap-1 px-4 py-2.5">
      <RowTitle
        title={lineTitle(line, product)}
        line={`${lineSummary(line, product)}${isOtherMeasure ? ` · ${amount(stored)}` : ""}`}
      />
      {cost && <p className="text-muted">{cost}</p>}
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
