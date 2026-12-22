"use client";

// A closed count: what there was of each item, what is missing, and the way to
// correct it. Also one that was cancelled.
import { BottomBar } from "@/components/ui/BottomBar";
import { Button } from "@/components/ui/Button";
import { Row, Rows, RowTitle } from "@/components/ui/Rows";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { Frame } from "@/modules/items/components/Frame";
import { toFraction } from "@/modules/items/fraction";
import { formatAmount } from "@/modules/items/text";
import { formatDay } from "@/modules/purchases/text";
import type { Entry, Group } from "../counting.ts";
import { missingIn } from "../counting.ts";
import { outdatedPackages } from "../rules.ts";
import {
  answerText,
  correctionPhrase,
  resultLine,
  unknownIn,
  unknownSize,
} from "../text.ts";
import type { CountData } from "../types.ts";

export function ClosedCount({
  data: { count, totals },
  groups,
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
  const byItem = new Map<string, Entry[]>();
  for (const one of groups.flatMap((group) => group.entries))
    byItem.set(one.item.id, [...(byItem.get(one.item.id) ?? []), one]);
  const counted = [...byItem.values()]
    .filter((entries) => entries.some((one) => one.answer))
    .sort((a, b) => a[0].item.name.localeCompare(b[0].item.name, "pt-BR"));
  const hasPlaces = groups.some((one) => one.placeId !== null);
  // What changed in each place after it closed.
  const historyOf = (entries: readonly Entry[]) =>
    entries.flatMap((one) => {
      const said =
        one.line && correctionPhrase(one.line, one.item, { today, userId });
      return said
        ? [
            <span key={one.placeId} className="block text-muted">
              {hasPlaces ? `${nameOf(one.placeId)}: ${said}` : said}
            </span>,
          ]
        : [];
    });

  return (
    <Frame
      title={`Contagem de ${formatDay(count.date, today)}`}
      back={{ label: "Estoque", href: listPath }}
      screen="contagem"
      question={false}
    >
      <p>
        {count.cancelled
          ? "Esta contagem está cancelada. Ela não vale para o custo da comida."
          : `${resultLine({ notCounted: missingItems })}. Vale como o estoque do fim desse dia.`}
        {count.finishedOn && !count.cancelled && (
          <span className="block text-caption text-muted">
            Fechada em {formatDay(count.finishedOn, today)}
          </span>
        )}
      </p>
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
        <Rows label="Contados">
          {counted.map((entries) => {
            const [{ item }] = entries;
            const total = totals.find((one) => one.itemId === item.id);
            const answered = entries.filter((one) => one.answer);
            const unknown = answered
              .map((one) => unknownIn(one.answer!, item.packages))
              .find(Boolean);
            const isOutdated = answered.some(
              (one) =>
                one.line &&
                outdatedPackages(one.line.amounts, item.packages).length > 0,
            );
            const detail = answered
              .map((one) =>
                hasPlaces
                  ? `${nameOf(one.placeId)}: ${answerText(one.answer!, item)}`
                  : answerText(one.answer!, item),
              )
              .join(" · ");
            return (
              <Row
                key={item.id}
                onClick={() =>
                  entries.length === 1 ? onCount(entries[0]) : onItem(item.id)
                }
                end={
                  total &&
                  total.status !== "real" &&
                  entries.length === answered.length && (
                    <StatusBadge status={total.status} />
                  )
                }
              >
                <RowTitle
                  title={item.name}
                  line={
                    <>
                      {total?.value
                        ? `${formatAmount(toFraction(total.value)!, item.baseUnit)} · `
                        : ""}
                      {detail}
                      {historyOf(entries)}
                      {unknown && (
                        <span className="block text-simulated">
                          {unknownSize(unknown.name)} Toque para responder.
                        </span>
                      )}
                      {isOutdated && (
                        <span className="block text-simulated">
                          A embalagem mudou depois. Toque para ver.
                        </span>
                      )}
                    </>
                  }
                />
              </Row>
            );
          })}
        </Rows>
      )}
      {count.cancelled ? (
        <BottomBar>
          <Button loadingLabel="Trazendo…" onClick={onRestore}>
            Trazer de volta
          </Button>
        </BottomBar>
      ) : (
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
    </Frame>
  );
}
