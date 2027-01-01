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

// The words of the list and of "Save to check".
const STATE = { to_check: "To check", checked: "Checked" } as const;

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
    { key: "product", label: "Product" },
    { key: "quantity", label: "Quantity", numeric: true },
    { key: "value", label: "Value", numeric: true },
    { key: "unit", label: "Cost per kg, l or unit", numeric: true },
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
            : "Not an ingredient",
        value: (
          <>
            {compare(net, ZERO) === 0 ? "free" : formatMoney(net)}
            {withExtras && line.cost !== null && (
              <span className="block text-caption whitespace-nowrap text-muted">
                {withExtras}: {formatMoney(line.cost)}
              </span>
            )}
          </>
        ),
        unit: unitCost(line, product) ?? "Missing",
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
    ? "This invoice is cancelled. Its price does not count for the ingredients."
    : isOpen
      ? (difference ?? "A question has no answer yet.")
      : "The sum matches the total, and the price of each line counts for the ingredients.";

  return (
    <Page
      tag={[
        cancelled ? "Cancelled" : STATE[state],
        fullDay(draft.date!),
        ...(draft.arrival ? [`Arrived ${fullDay(draft.arrival)}`] : []),
        ...(draft.number ? [`Invoice ${draft.number}`] : []),
      ].join(" · ")}
      title={supplierName}
      meaning={meaning}
      back={{ label: "Purchases", href: list }}
      actions={
        cancelled ? (
          <Button
            loadingLabel="Bringing back…"
            onClick={() => restore(draft.id)}
          >
            Bring back
          </Button>
        ) : (
          <>
            {isOpen && (
              <ButtonLink href={`${edit}?passo=conferir`}>Check</ButtonLink>
            )}
            <ButtonLink href={edit} variant={isOpen ? "secondary" : "primary"}>
              Correct invoice
            </ButtonLink>
          </>
        )
      }
    >
      <PageCards label="The invoice sum">
        <NumberCard
          label="Invoice total"
          status="informed"
          value={formatMoney(total)}
          meaning="The value written on the invoice."
        />
        <NumberCard
          label="Sum of the lines"
          status="informed"
          value={formatMoney(sum)}
          meaning={`The lines, without the discount of each: ${formatMoney(lines)}${extras
            .map(
              ({ kind, name, value }) =>
                `${kind === "discount" ? ", minus" : ", plus"} ${name} of ${formatMoney(value)}`,
            )
            .join("")}.`}
        />
        <NumberCard
          label="Difference"
          status="informed"
          value={formatMoney(compare(gap, ZERO) < 0 ? minus(ZERO, gap) : gap)}
          meaning={
            difference
              ? `${difference} Check the lines, the freight and the total.`
              : "The sum of the lines matches the invoice total."
          }
        />
      </PageCards>

      <DataTable
        label="Invoice lines"
        meaning={
          withExtras
            ? `Under the value, ${withExtras.toLowerCase()}: the line with its share. The cost per kg, l or unit already has that share, and it is what goes into the recipes.`
            : "The cost per kg, l or unit is what goes into the recipes."
        }
        columns={columns}
        main="value"
        rows={rows}
        empty="This invoice has no lines."
      />
      {shared && <p className="text-muted">{shared}</p>}

      {notes.length > 0 && (
        <ul
          aria-label="To look at in the lines"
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
            loadingLabel="Cancelling…"
            onClick={async () => {
              if (await cancel(draft.id)) router.replace(list);
            }}
          >
            Cancel invoice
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
          In doubt: it does not count as the last price until someone checks it.
        </p>
      )}
      {product && stored === null && (
        <p className="text-simulated">
          {product.missing?.sentence ?? "Missing: the size of the product."}
        </p>
      )}
      {now !== null && (
        <div>
          <p>
            It was saved as {amount(stored!)}. With the package of today it
            would be {amount(now)}.
          </p>
          <Button variant="link" onClick={() => setAsking(true)}>
            Use {amount(now)} in this line
          </Button>
          <Dialog
            open={asking}
            title={`Use ${amount(now)} in this line?`}
            message={`Change it only if ${amount(stored!)} was wrong when the invoice came. This cannot be undone.`}
            confirmLabel={`Use ${amount(now)}`}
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
