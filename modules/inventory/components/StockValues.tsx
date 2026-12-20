"use client";

// What each item of a closed count is worth. What has no value or is an
// estimate comes first and says why, and a tap goes to where that is solved:
// in the count, or on the screen of the item, the recipe or the invoice.
import { Suspense, use } from "react";
import type { Back } from "@/components/ui/BackHeader";
import { Row, Rows, RowTitle } from "@/components/ui/Rows";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { StatusLine } from "@/components/ui/StatusLine";
import { Frame } from "@/modules/items/components/Frame";
import type { LinkedItem } from "@/modules/items/types";
import { formatMoney } from "@/modules/purchases/text";
import type { Entry, Group } from "../counting.ts";
import { unknownIn, unknownSize } from "../text.ts";
import type { ItemValue, StockValue } from "../types.ts";
import { byWeight, needsGroup, valueLine, whyPhrase } from "../value.ts";
import { NO_VALUE_NOW } from "./StockTotalCard.tsx";

type Props = {
  value: StockValue;
  items: readonly LinkedItem[];
  groups: readonly Group[];
  nameOf: (placeId: string | null) => string;
  itemsPath: string;
  onCount: (entry: Entry) => void;
  // It is in more than one place: which one to correct.
  onItem: (itemId: string) => void;
};

export function StockValues({ back, ...props }: Props & { back: Back }) {
  return (
    <Frame title="Valor por insumo" back={back} screen="valor" question={false}>
      <Suspense
        key={props.value.id}
        fallback={
          <p role="status" className="text-muted">
            Calculando…
          </p>
        }
      >
        <List {...props} />
      </Suspense>
    </Frame>
  );
}

function List({ value, items, ...row }: Props) {
  const values = use(value.items);
  if (!values) return <StatusLine tone="danger">{NO_VALUE_NOW}</StatusLine>;
  const byId = new Map(items.map((one) => [one.id, one]));
  return (
    <>
      <p className="text-muted">
        Primeiro o que está sem valor ou estimado. Depois, do mais caro para o
        mais barato.
      </p>
      <Rows label="Valor por insumo">
        {byWeight(values).map((one) => {
          const item = byId.get(one.itemId);
          return (
            item && <ValueRow key={item.id} {...row} one={one} item={item} />
          );
        })}
      </Rows>
    </>
  );
}

function ValueRow({
  one,
  item,
  groups,
  nameOf,
  itemsPath,
  onCount,
  onItem,
}: Omit<Props, "value" | "items"> & { one: ItemValue; item: LinkedItem }) {
  const { why } = one;
  const path = `${itemsPath}/${item.id}`;
  const entries = groups.flatMap((group) =>
    group.entries.filter((entry) => entry.item.id === item.id),
  );
  const missing = entries.filter((entry) => !entry.answer);

  // In the count: what was not counted, or the line to correct.
  const inCount = () => {
    const wanted = why?.reason === "not_counted" ? missing : entries;
    if (wanted.length === 1) onCount(wanted[0]);
    else onItem(item.id);
  };
  const unknown =
    why?.reason === "count_size"
      ? entries
          .map(
            (entry) => entry.answer && unknownIn(entry.answer, item.packages),
          )
          .find(Boolean)
      : null;
  const target = !why
    ? { href: needsGroup(one) ? `${path}?passo=grupo` : path }
    : why.path
      ? { href: why.path }
      : unknown
        ? { href: `${path}?passo=quanto-${unknown.id}` }
        : { onClick: inCount };

  const places =
    why?.reason === "not_counted" && missing.length < entries.length
      ? `Faltou contar em ${missing.map((entry) => nameOf(entry.placeId)).join(" e ")}. Toque para contar.`
      : null;
  const warning = why
    ? (places ??
      (unknown
        ? `${unknownSize(unknown.name)} Toque para responder.`
        : whyPhrase(one, why)))
    : needsGroup(one)
      ? "Falta dizer se é comida ou bebida. Toque para responder."
      : null;
  const line = valueLine(one, item.baseUnit);
  return (
    <Row
      {...target}
      end={
        one.value === null ? (
          <StatusBadge status="missing" />
        ) : (
          <span className="shrink-0 font-semibold">
            {formatMoney(one.value)}
          </span>
        )
      }
    >
      <RowTitle
        title={item.name}
        line={
          <>
            {line}
            {warning && <span className="block text-warn">{warning}</span>}
          </>
        }
      />
    </Row>
  );
}
