// The last price of an item and where it came from, for the screen of the
// item. The page puts the two modules together: items does not know about
// purchases.
import { Row, Rows, RowTitle } from "@/components/ui/Rows";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { TextLink } from "@/components/ui/TextLink";
import type { BaseUnit } from "@/modules/items/types";
import { costPhrase, extrasNote, formatDay } from "../text.ts";
import type { LastPrice, WaitingPurchase } from "../types.ts";

export function LastPriceCard({
  purchasesPath,
  itemPath,
  baseUnit,
  hasLoss,
  today,
  price,
  waiting,
}: {
  purchasesPath: string;
  itemPath: string;
  baseUnit: BaseUnit;
  hasLoss: boolean;
  today: string;
  price: LastPrice | null;
  waiting: WaitingPurchase | null;
}) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-subtitle font-semibold">Último preço</h2>
      {price ? (
        <Price
          {...{ purchasesPath, itemPath, baseUnit, hasLoss, today, price }}
        />
      ) : (
        <p className="text-muted">
          Sem preço ainda. Ele aparece quando você lançar a primeira nota.
        </p>
      )}
      {waiting && (
        <div>
          <p className="text-warn">
            Tem uma compra de {formatDay(waiting.date, today)} para conferir.
            Ela ainda não conta neste preço.
          </p>
          <TextLink href={`${purchasesPath}/nota/${waiting.id}`}>
            Ver essa nota
          </TextLink>
        </div>
      )}
    </section>
  );
}

function Price({
  purchasesPath,
  itemPath,
  baseUnit,
  hasLoss,
  today,
  price,
}: {
  purchasesPath: string;
  itemPath: string;
  baseUnit: BaseUnit;
  hasLoss: boolean;
  today: string;
  price: LastPrice;
}) {
  const { cost, purchases, missing } = price;
  const day = formatDay(price.date, today);
  const notes = [
    purchases.length > 1 && `É a média das ${purchases.length} notas do dia.`,
    cost.value && hasLoss && "Sem contar o que vai para o lixo.",
    purchases.some((one) => one.state === "to_check") &&
      "A nota ainda está para conferir.",
    price.outdated &&
      "A embalagem mudou depois dessa compra. Abra a nota para ver.",
    extrasNote([...new Set(purchases.flatMap((one) => one.extras))]),
  ].filter((one) => typeof one === "string");

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className={cost.value ? "text-subtitle font-semibold" : undefined}>
          {cost.value
            ? costPhrase(cost.value, baseUnit)
            : `Comprado em ${day}, mas sem preço. ${missing?.sentence ?? "Falta a medida do produto."}`}
        </p>
        <StatusBadge status={cost.status} />
      </div>
      {!cost.value && missing && (
        <TextLink href={`${itemPath}?passo=${missing.step}`}>
          Responder
        </TextLink>
      )}
      {notes.map((one) => (
        <p key={one} className="text-muted">
          {one}
        </p>
      ))}
      <Rows label="De onde veio o preço">
        {purchases.map((one) => (
          <Row key={one.id} href={`${purchasesPath}/nota/${one.id}`}>
            <RowTitle title={one.supplierName} line={`Nota de ${day}`} />
          </Row>
        ))}
      </Rows>
    </>
  );
}
