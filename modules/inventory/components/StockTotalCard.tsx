"use client";

// What a closed count is worth, above what was counted, with what changed after
// it closed. It comes after the count is already on the screen, all at once, in
// a space of about its own size.
import { Suspense, use } from "react";
import { Button } from "@/components/ui/Button";
import { NumberCard } from "@/components/ui/NumberCard";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { StatusLine } from "@/components/ui/StatusLine";
import { formatMoney } from "@/modules/purchases/text";
import type { StockValue } from "../types.ts";
import {
  closingPhrase,
  estimatedPhrase,
  groupName,
  inOrder,
  partialPhrase,
} from "../value.ts";
import { CostNotices, type CostProps } from "./CostNotices.tsx";

export const NO_VALUE_NOW =
  "Não deu para calcular o valor do estoque agora. Atualize a tela para tentar de novo.";

type Props = CostProps & {
  value: StockValue;
  // "30/11"
  day: string;
  // What each item is worth.
  onOpen: () => void;
};

export function StockTotalCard(props: Props) {
  return (
    <Suspense
      key={props.value.id}
      fallback={
        <section className="flex min-h-80 flex-col gap-2 rounded-card border border-border bg-surface p-4">
          <h2 className="font-semibold">Valor do estoque</h2>
          <p role="status" className="text-muted">
            Calculando…
          </p>
        </section>
      }
    >
      <Card {...props} />
    </Suspense>
  );
}

function Card({ value, day, onOpen, ...costs }: Props) {
  const total = use(value.total);
  const changes = use(value.changes);
  const before = use(value.before);
  if (!total) return <StatusLine tone="danger">{NO_VALUE_NOW}</StatusLine>;
  const card = {
    label: "Valor do estoque",
    meaning: `É quanto custou o que estava na casa no fim de ${day}.`,
  };
  const { status } = total;
  const closing = closingPhrase(total);
  return (
    <div className="flex flex-col gap-2">
      <CostNotices now={total} changes={changes} before={before} {...costs} />
      {total.value === null || status === "missing" ? (
        <NumberCard
          {...card}
          status="missing"
          value={null}
          meaning={partialPhrase(total)}
        />
      ) : status === "simulated" ? (
        <NumberCard
          {...card}
          status={status}
          value={formatMoney(total.value)}
          reason={estimatedPhrase(total.estimated)}
        />
      ) : (
        <NumberCard
          {...card}
          status={status}
          value={formatMoney(total.value)}
        />
      )}
      {closing && <p className="text-muted">{closing}</p>}
      <ul
        aria-label="Valor por grupo"
        className="flex flex-col divide-y divide-border rounded-card border border-border bg-surface"
      >
        {inOrder(total.groups).map((one) => (
          <li
            key={one.group}
            className="flex min-h-tap flex-wrap items-center justify-between gap-x-3 px-4 py-1.5"
          >
            <span>{groupName(one.group)}</span>
            <span className="flex items-center gap-2">
              {(one.status === "simulated" || one.status === "missing") && (
                <StatusBadge status={one.status} />
              )}
              {one.value !== null && formatMoney(one.value)}
            </span>
          </li>
        ))}
      </ul>
      <Button variant="secondary" onClick={onOpen}>
        Ver por insumo
      </Button>
    </div>
  );
}
