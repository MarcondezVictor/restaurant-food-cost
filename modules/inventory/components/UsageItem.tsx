"use client";

// The sum of one item: what there was, what came in, what is left and what
// went out. Each number opens the place where it is corrected.
import { Suspense, use } from "react";
import type { Back } from "@/components/ui/BackHeader";
import { NumberCard } from "@/components/ui/NumberCard";
import { Row, Rows, RowAnswer, RowTitle } from "@/components/ui/Rows";
import { StatusLine } from "@/components/ui/StatusLine";
import { Frame } from "@/modules/items/components/Frame";
import { toFraction } from "@/modules/items/fraction";
import { formatAmount } from "@/modules/items/text";
import { costPhrase } from "@/modules/purchases/text";
import type { ItemUsage, StockUsage, StockValue } from "../types.ts";
import {
  comparePhrase,
  isTooMuch,
  missingPhrase,
  signedMoney,
  usedPhrase,
} from "../usage.ts";
import { whyPhrase } from "../value.ts";
import { NO_USAGE_NOW, periodOf } from "./UsageList.tsx";

type Props = {
  value: StockValue;
  itemId: string;
  // "/empresa/…"
  base: string;
  dayOf: (date: string) => string;
  back: Back;
  // Corrects the count that ends the period. null: the item is not in it.
  onCount: (() => void) | null;
  // Where the costs are updated.
  onUpdate: () => void;
};

export function UsageItem(props: Props) {
  return (
    <Suspense
      key={props.value.id}
      fallback={
        <Frame title="O que saiu" back={props.back} screen="saiu insumo">
          <p role="status" className="text-muted">
            Calculando…
          </p>
        </Frame>
      }
    >
      <Sum {...props} />
    </Suspense>
  );
}

function Sum({ value, itemId, back, ...props }: Props) {
  const usage = use(value.usage);
  const one =
    usage && usage !== "none"
      ? usage.items.find((other) => other.itemId === itemId)
      : undefined;
  return (
    <Frame
      title={one?.name ?? "O que saiu"}
      back={back}
      screen={`saiu ${itemId}`}
      question={false}
    >
      {usage && usage !== "none" && one ? (
        <Numbers {...props} usage={usage} one={one} />
      ) : (
        <StatusLine tone="danger">{NO_USAGE_NOW}</StatusLine>
      )}
    </Frame>
  );
}

function Numbers({
  usage,
  one,
  base,
  dayOf,
  onCount,
  onUpdate,
}: Omit<Props, "value" | "itemId" | "back"> & {
  usage: StockUsage;
  one: ItemUsage;
}) {
  const [from, to] = [dayOf(usage.from.date), dayOf(usage.to)];
  const { why, unit } = one;
  const isMade = one.kind === "prepared";
  const itemPath = `${base}/insumos/${one.itemId}`;
  const isOwn = why?.item.id === one.itemId;
  const isOfCount =
    why?.reason === "not_counted" || why?.reason === "count_size";
  const amount = (quantity: string | null) =>
    quantity === null ? null : formatAmount(toFraction(quantity)!, unit);
  const uncounted =
    why?.reason === "count_size"
      ? "Falta a quantidade. Toque para ver."
      : "Não foi contado. Toque para contar.";
  const compared = comparePhrase(one, periodOf(usage, dayOf));

  return (
    <>
      <Result one={one} from={from} to={to} />
      {compared && <p>{compared}</p>}
      {isMade && (
        <p className="text-muted">
          O que é feito na casa não é anotado, então este número é só quanto o
          estoque mudou. O que entrou nele já está nos ingredientes.
        </p>
      )}
      <Rows label="A conta">
        <Row href={`${base}/estoque/${usage.from.id}?passo=item-${one.itemId}`}>
          <RowAnswer
            label={`Tinha em ${from}`}
            answer={amount(one.opening) ?? uncounted}
          />
        </Row>
        {!isMade && (
          <Row
            href={
              one.bought === null && isOwn && why?.path
                ? why.path
                : one.bought === null
                  ? itemPath
                  : `${base}/compras/lancar`
            }
          >
            <RowTitle
              title={`Entrou: ${amount(one.bought) ?? "não dá para saber"}`}
              line={
                one.bought === null
                  ? isOwn && why
                    ? whyPhrase({ itemId: one.itemId, status: "missing" }, why)
                    : "Falta a medida de uma compra."
                  : "Falta uma nota? Toque para lançar."
              }
            />
          </Row>
        )}
        <Row {...(onCount ? { onClick: onCount } : { href: itemPath })}>
          <RowAnswer
            label={`Ficou em ${to}`}
            answer={
              amount(one.closing) ??
              (onCount ? uncounted : "Não está nesta contagem.")
            }
          />
        </Row>
      </Rows>
      {why && !isOfCount && why.reason !== "purchase_size" && (
        <Reason {...{ one, why, isOwn, itemPath, onUpdate }} />
      )}
    </>
  );
}

function Result({
  one,
  from,
  to,
}: {
  one: ItemUsage;
  from: string;
  to: string;
}) {
  const label = isTooMuch(one)
    ? "A conta não fecha"
    : one.kind === "prepared"
      ? "Quanto o estoque mudou"
      : "Saiu do estoque";
  const used = usedPhrase(one);
  if (used === null)
    return (
      <NumberCard
        label={label}
        status="missing"
        value={null}
        meaning={missingPhrase(one, { from, to })}
      />
    );
  const { status } = one;
  const cost =
    one.unitCost === null || one.value === null
      ? "Falta o custo, então não dá para saber quanto vale."
      : `Vale ${signedMoney(one.value)}, a ${costPhrase(toFraction(one.unitCost)!, one.unit)}.`;
  const meaning = `De ${from} a ${to}. ${cost}`;
  // The quantity is there, and only the money is not.
  if (status === "missing")
    return (
      <NumberCard
        label={label}
        status="simulated"
        value={used}
        meaning={`De ${from} a ${to}.`}
        reason="falta o custo, então não dá para saber quanto vale."
      />
    );
  return status === "simulated" ? (
    <NumberCard
      {...{ label, status, meaning }}
      value={used}
      reason={
        isTooMuch(one)
          ? "falta uma nota, ou uma contagem está errada. Confira os três números."
          : "algum número da conta não é certo. Veja abaixo o motivo."
      }
    />
  ) : (
    <NumberCard {...{ label, status, meaning }} value={used} />
  );
}

function Reason({
  one,
  why,
  isOwn,
  itemPath,
  onUpdate,
}: {
  one: ItemUsage;
  why: NonNullable<ItemUsage["why"]>;
  isOwn: boolean;
  itemPath: string;
  onUpdate: () => void;
}) {
  // Already said in the card.
  if (isOwn && why.reason === "more_than_bought" && isTooMuch(one)) return null;
  // It was too much when the cost was stored, and the numbers add up now.
  const isOld = isOwn && why.reason === "more_than_bought";
  const line = isOld
    ? "O custo é de antes de uma nota ou correção entrar. Toque para ver o aviso e atualizar."
    : isOwn && why.reason === "guess"
      ? "Uma das quantidades, ou o custo, usa um chute. Toque para ver."
      : // The title already says that it is an estimate.
        whyPhrase({ itemId: one.itemId, status: "missing" }, why);
  return (
    <Rows label="O motivo">
      <Row
        {...(isOld ? { onClick: onUpdate } : { href: why.path ?? itemPath })}
      >
        <RowTitle
          title={
            one.status === "missing" ? "Falta o custo" : "Por que é estimado"
          }
          line={line}
        />
      </Row>
    </Rows>
  );
}
