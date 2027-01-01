"use client";

// Types an invoice, new or being corrected: the paper, what came, the check.
// The draft is on the phone and is kept at every answer. The step is in the
// address (?passo=…), and `de` says which one opened it, so "‹" and the end of
// an answer go back there.
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useRef, useState } from "react";
import type { Back } from "@/components/ui/BackHeader";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { Opening, useHydrated } from "@/modules/items/components/Frame";
import { newId } from "@/modules/items/draft";
import { lookUp, savePurchase } from "../actions.ts";
import { reviewInvoice } from "../checks.ts";
import {
  isSameContent,
  isStarted,
  newDraft,
  putLine,
  putPaper,
  removeLine,
  restoreLine,
  toInvoice,
  type TypedLine,
} from "../draft.ts";
import { keepInvoice, loadInvoice } from "../storage.ts";
import { formatMoney, linesCount, lineTitle } from "../text.ts";
import type {
  Draft,
  History,
  InvoiceProduct,
  SavedPurchase,
  SaveResult,
} from "../types.ts";
import { Check } from "./Check.tsx";
import { Extras } from "./Extras.tsx";
import { OtherLine } from "./OtherLine.tsx";
import { Paper } from "./Paper.tsx";
import { ProductLine } from "./ProductLine.tsx";
import { SomethingElse } from "./SomethingElse.tsx";
import { useCancelPurchase, useChange } from "./useChange.ts";
import { WhatCame } from "./WhatCame.tsx";

const OFFLINE =
  "No internet. The invoice is kept on this phone. Tap save again when it is back.";

type Props = {
  companyId: string;
  userId: string;
  supplier: { id: string; name: string };
  // Everything the supplier sells or sold.
  products: InvoiceProduct[];
  // Up to today: what the checks use until the server answers about the date
  // on the paper, and with no internet.
  history: History;
  // The invoice being corrected, or null.
  saved: SavedPurchase | null;
};

export type Open = (step: string, from?: string) => void;

export function InvoiceEditor(props: Props) {
  if (!useHydrated())
    return <Opening back={homeOf(props)}>Opening the invoice…</Opening>;
  return <Editor {...props} />;
}

function homeOf({ companyId, saved }: Props) {
  const purchases = `/empresa/${companyId}/compras`;
  return saved
    ? { label: "Invoice", href: `${purchases}/nota/${saved.draft.id}` }
    : { label: "Suppliers", href: `${purchases}/lancar` };
}

const paperKey = ({ date, number, total }: Draft) =>
  `${date} ${number} ${total}`;

function Editor(props: Props) {
  const { companyId, userId, supplier, products, saved } = props;
  const router = useRouter();
  const toast = useToast();
  const change = useChange();
  const { cancel } = useCancelPurchase(companyId);
  const params = useSearchParams();
  const home = homeOf(props);
  const place = {
    userId,
    companyId,
    place: saved ? saved.draft.id : supplier.id,
  };

  const [start] = useState(() => {
    const kept = loadInvoice(place);
    const fresh: Draft = saved ? saved.draft : newDraft(newId());
    if (!kept || !isStarted(kept)) return { draft: fresh, resumed: false };
    if (!saved) return { draft: kept, resumed: true };
    // Corrected by someone else, or by this very draft with the answer lost.
    const isOld = kept.version !== saved.draft.version;
    const isSame = isSameContent(kept, saved.draft);
    return isOld || isSame
      ? { draft: fresh, resumed: false, dropped: isOld && !isSame }
      : { draft: kept, resumed: true };
  });
  const [draft, setDraft] = useState(start.draft);
  const latest = useRef(draft);
  const [resumed, setResumed] = useState(start.resumed);
  const [dropped, setDropped] = useState(start.dropped ?? false);
  const [looked, setLooked] = useState({ key: "", history: props.history });
  const [result, setResult] = useState<SaveResult>();

  function keep(next: Draft) {
    latest.current = next;
    setDraft(next);
    keepInvoice(place, next);
    setResult(undefined);
    setResumed(false);
    setDropped(false);
  }

  // What the server knows about this paper. null: no answer.
  const look = useCallback(
    async (paper: Draft): Promise<History | null> => {
      const { id, date, number, total } = paper;
      const supplierId = supplier.id;
      const found = await lookUp({
        companyId,
        supplierId,
        id,
        date,
        number,
        total,
      }).catch(() => null);
      if (found?.status !== "ok") return null;
      setLooked({ key: paperKey(paper), history: found.history });
      return found.history;
    },
    [companyId, supplier.id],
  );

  // About another paper, nobody knows yet if it is there already.
  const isLooked = looked.key === paperKey(draft);
  const history: History = isLooked
    ? looked.history
    : { ...looked.history, sameNumber: null, sameDayAndTotal: null };

  const address = (step: string, from?: string) =>
    `?passo=${step}${from ? `&de=${from}` : ""}`;
  const open: Open = (step, from) =>
    window.history.pushState(null, "", address(step, from));
  // An answered question leaves the history of the browser.
  const close = (to: string) =>
    window.history.replaceState(null, "", address(to));

  const wanted = params.get("passo") ?? (isStarted(draft) ? "veio" : "papel");
  const from = params.get("de") === "conferir" ? "conferir" : "veio";
  const hasPaper = draft.date !== null && draft.total !== null;
  const [, kind, id] = /^(produto|linha)-(.+)$/.exec(wanted) ?? [];
  const line =
    kind === "linha" ? draft.lines.find((one) => one.id === id) : undefined;
  const product = products.find(
    (one) => one.id === (kind === "produto" ? id : line?.productId),
  );
  const toFrom: Back = { label: "Back", onClick: () => close(from) };

  function put(typed: TypedLine) {
    keep(putLine(draft, typed));
    close(from);
  }

  function remove(lineId: string) {
    const at = draft.lines.findIndex((one) => one.id === lineId);
    const gone = draft.lines[at];
    const name = lineTitle(
      gone,
      products.find((one) => one.id === gone.productId),
    );
    keep(removeLine(draft, lineId));
    close(from);
    toast({
      message: `“${name}” removed from the invoice.`,
      undo: () => keep(restoreLine(latest.current, gone, at)),
    });
  }

  function startOver() {
    const old = draft;
    keep(saved ? saved.draft : newDraft(newId()));
    keepInvoice(place, null);
    close(saved ? "veio" : "papel");
    toast({
      message: saved ? "Correction dropped." : "New invoice.",
      undo: () => {
        keep(old);
        close("veio");
      },
    });
  }

  async function save(expects: string) {
    const call = (sent: Draft, state: string) =>
      savePurchase({
        companyId,
        supplierId: supplier.id,
        draft: sent,
        expects: state,
      });
    const answer = await call(draft, expects).catch((): SaveResult => ({
      status: "error",
      message: OFFLINE,
    }));
    setResult(answer);
    if (answer.status === "review")
      setLooked({ key: paperKey(draft), history: answer.history });
    if (answer.status === "stale") keepInvoice(place, null);
    if (answer.status !== "ok") return;

    keepInvoice(place, null);
    const { id: purchaseId, version } = answer;
    toast({
      message: answer.message,
      undo: () => {
        if (!saved) return void cancel(purchaseId);
        void change(async () => {
          const back = await call({ ...saved.draft, version }, "to_check");
          return back.status === "ok"
            ? {
                status: "ok",
                message: "Undone. The invoice is back as it was.",
              }
            : { status: "error", message: back.message };
        });
      },
    });
    router.replace(saved ? home.href : `/empresa/${companyId}/compras`);
  }

  if (result?.status === "ok")
    return <Opening back={home}>Saved. Opening…</Opening>;

  if (!hasPaper || wanted === "papel")
    return (
      <Paper
        draft={draft}
        supplierName={supplier.name}
        companyId={companyId}
        back={hasPaper && params.has("de") ? toFrom : home}
        onAnswer={async (answers) => {
          const next = putPaper(draft, answers);
          const asked = look(next);
          // Only a number can say for sure that it is the same paper.
          if (answers.number !== null) {
            const found = await asked;
            if (found?.sameNumber) return found.sameNumber;
          }
          keep(next);
          close(from);
          return null;
        }}
      />
    );

  if (product && (kind === "produto" || line))
    return (
      <ProductLine
        key={wanted}
        line={line}
        product={product}
        last={history.products.get(product.id)?.paid ?? null}
        back={toFrom}
        onDone={(typed) =>
          put({
            ...typed,
            id: line?.id ?? newId(),
            productId: product.id,
            description: null,
          })
        }
        onRemove={line && (() => remove(line.id))}
        onAnother={line && (() => open(`produto-${product.id}`))}
      />
    );

  if (wanted === "nao-insumo" || (line && line.productId === null))
    return (
      <OtherLine
        key={wanted}
        line={line}
        back={toFrom}
        onDone={(typed) =>
          put({
            ...typed,
            id: line?.id ?? newId(),
            productId: null,
            quantity: null,
            discount: "0.00",
          })
        }
        onRemove={line && (() => remove(line.id))}
      />
    );

  if (wanted === "outra")
    return (
      <SomethingElse
        path={`/empresa/${companyId}/compras/lancar/${supplier.id}/${saved ? saved.draft.id : "nova"}`}
        back={toFrom}
        onOther={() => close("nao-insumo")}
      />
    );

  if (wanted === "extras")
    return (
      <Extras
        draft={draft}
        back={toFrom}
        onAnswer={(extras) => {
          keep({ ...draft, ...extras });
          close(from);
        }}
      />
    );

  if (wanted === "conferir" && draft.lines.length > 0)
    return (
      <Check
        draft={draft}
        products={products}
        supplierName={supplier.name}
        companyId={companyId}
        history={history}
        review={reviewInvoice(toInvoice(draft, products), history)}
        isLooked={isLooked}
        look={look}
        result={result}
        back={{ label: "Back", onClick: () => close("veio") }}
        open={(step) => open(step, "conferir")}
        onConfirm={keep}
        onSave={save}
      />
    );

  return (
    <WhatCame
      draft={draft}
      supplierName={supplier.name}
      products={products}
      history={history}
      back={saved ? home : { label: "Back", onClick: () => close("papel") }}
      open={open}
    >
      {dropped && (
        <p role="status" className="text-muted">
          This invoice changed after you started correcting it. Start the
          correction again.
        </p>
      )}
      {resumed && (
        <div className="flex flex-col gap-3 rounded-card border border-border bg-surface p-4">
          <p>
            Going on with the {saved ? "correction" : "invoice"} of{" "}
            {formatMoney(draft.total!)}, {linesCount(draft.lines.length)}.
          </p>
          <Button variant="secondary" onClick={startOver}>
            Start again
          </Button>
        </div>
      )}
    </WhatCame>
  );
}
