"use client";

// A closed count, as a desktop page (issue 105): what it is worth, what is
// missing, and one row per item with what there was of it in all of its
// places and what it is worth; a tap on an item corrects it. Also one that
// was cancelled, with no value.
import { Button } from "@/components/ui/Button";
import { Page } from "@/components/ui/Page";
import { Row, Rows, RowTitle } from "@/components/ui/Rows";
import { formatDay } from "@/modules/purchases/text";
import type { Entry, Group } from "../counting.ts";
import { countedItems, missingIn } from "../counting.ts";
import { outdatedPackages } from "../rules.ts";
import {
  correctionPhrase,
  resultLine,
  unknownIn,
  unknownSize,
} from "../text.ts";
import type { CountData, StockValue } from "../types.ts";
import { CountTable } from "./CountTable.tsx";

export function ClosedCount({
  data: { count, totals },
  groups,
  value,
  today,
  userId,
  listPath,
  nameOf,
  onCount,
  onItem,
  onChangeDay,
  onCancel,
  onRestore,
  children,
}: {
  data: CountData;
  groups: readonly Group[];
  // null: cancelled, it has no value.
  value: StockValue | null;
  today: string;
  userId: string;
  listPath: string;
  nameOf: (placeId: string | null) => string;
  onCount: (entry: Entry) => void;
  // It is in more than one place: which one to correct.
  onItem: (itemId: string) => void;
  onChangeDay: () => void;
  onCancel: () => Promise<unknown>;
  onRestore: () => Promise<unknown>;
  children?: React.ReactNode;
}) {
  const missing = missingIn(groups);
  const missingItems = new Set(missing.map((one) => one.item.id)).size;
  const counted = countedItems(groups);
  const hasPlaces = groups.some((one) => one.placeId !== null);
  // What changed in each place after it closed.
  const historyOf = (entries: readonly Entry[]) =>
    entries.flatMap((one) => {
      const said =
        one.line && correctionPhrase(one.line, one.item, { today, userId });
      return said
        ? [
            <span
              key={one.placeId}
              className="block text-caption font-normal text-muted"
            >
              {hasPlaces ? `${nameOf(one.placeId)}: ${said}` : said}
            </span>,
          ]
        : [];
    });

  return (
    <Page
      tag={
        count.cancelled
          ? "Cancelada"
          : count.finishedOn
            ? `Fechada em ${formatDay(count.finishedOn, today)}`
            : "Fechada"
      }
      title={`Contagem de ${formatDay(count.date, today)}`}
      meaning={
        count.cancelled
          ? "Esta contagem está cancelada. Ela não vale para o custo da comida."
          : `${resultLine({ notCounted: missingItems })}. Vale como o estoque do fim desse dia.`
      }
      back={{ label: "Estoque", href: listPath }}
      screen="contagem"
      actions={
        count.cancelled && (
          <Button loadingLabel="Trazendo…" onClick={onRestore}>
            Trazer de volta
          </Button>
        )
      }
    >
      {children}
      {missing.length > 0 && (
        <Rows label="Faltou contar">
          {missing.map((one) => (
            <Row
              key={`${one.item.id} ${one.placeId}`}
              onClick={() => onCount(one)}
            >
              <RowTitle
                title={one.item.name}
                line={
                  <>
                    {`Não foi contado${hasPlaces ? ` · ${nameOf(one.placeId)}` : ""}`}
                    {historyOf([one])}
                  </>
                }
              />
            </Row>
          ))}
        </Rows>
      )}
      {counted.length > 0 && (
        <CountTable
          rows={counted}
          hasPlaces={hasPlaces}
          nameOf={nameOf}
          totals={totals}
          value={count.cancelled ? null : value}
          meaning={
            value && !count.cancelled
              ? "O valor de cada insumo é o que foi contado vezes o custo médio das compras até esse dia; embaixo do valor, o custo médio por kg, l ou un. Toque num insumo para corrigir o que foi contado."
              : "O que foi contado de cada insumo, somando os lugares."
          }
          noteOf={({ item, entries }) => {
            const answered = entries.filter((one) => one.answer);
            const unknown = answered
              .map((one) => unknownIn(one.answer!, item.packages))
              .find(Boolean);
            const isOutdated = answered.some(
              (one) =>
                one.line &&
                outdatedPackages(one.line.amounts, item.packages).length > 0,
            );
            return (
              <>
                {historyOf(entries)}
                {unknown && (
                  <span className="block text-caption font-normal text-simulated">
                    {unknownSize(unknown.name)} Toque para responder.
                  </span>
                )}
                {isOutdated && (
                  <span className="block text-caption font-normal text-simulated">
                    A embalagem mudou depois. Toque para ver.
                  </span>
                )}
              </>
            );
          }}
          onOpen={({ item, entries }) =>
            entries.length === 1 ? onCount(entries[0]) : onItem(item.id)
          }
        />
      )}
      {!count.cancelled && (
        <div className="flex flex-wrap justify-between gap-x-4">
          <Button variant="link" onClick={onChangeDay}>
            Mudar o dia
          </Button>
          <Button
            variant="dangerLink"
            loadingLabel="Cancelando…"
            onClick={onCancel}
          >
            Cancelar contagem
          </Button>
        </div>
      )}
    </Page>
  );
}
