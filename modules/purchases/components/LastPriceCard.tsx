// The last price of an item and where it came from, for the screen of the
// item. The page puts the two modules together: items does not know about
// purchases.
import { Row, Rows, RowTitle } from "@/components/ui/Rows";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { TextLink } from "@/components/ui/TextLink";
import type { BaseUnit } from "@/modules/items/types";
import { costPhrase, extrasNotes, formatDay } from "../text.ts";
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
      <h2 className="text-subtitle font-semibold">Last price</h2>
      {price ? (
        <Price
          {...{ purchasesPath, itemPath, baseUnit, hasLoss, today, price }}
        />
      ) : (
        <p className="text-muted">
          No price yet. It shows up when you add the first invoice.
        </p>
      )}
      {waiting && (
        <div>
          <p className="text-simulated">
            There is a purchase from {formatDay(waiting.date, today)} to check.
            It does not count in this price yet.
          </p>
          <TextLink href={`${purchasesPath}/nota/${waiting.id}`}>
            See that invoice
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
    purchases.length > 1 &&
      `The average of the ${purchases.length} invoices of the day.`,
    cost.value && hasLoss && "Not counting what is thrown away.",
    purchases.some((one) => one.state === "to_check") &&
      "The invoice is still to check.",
    price.outdated &&
      "The package changed after this purchase. Open the invoice to see.",
    ...extrasNotes(purchases),
  ].filter((one) => typeof one === "string");

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className={cost.value ? "text-subtitle font-semibold" : undefined}>
          {cost.value
            ? costPhrase(cost.value, baseUnit)
            : `Bought on ${day}, but no price. ${missing?.sentence ?? "Missing: the size of the product."}`}
        </p>
        <StatusBadge status={cost.status} />
      </div>
      {!cost.value && missing && (
        <TextLink href={`${itemPath}?passo=${missing.step}`}>Answer</TextLink>
      )}
      {notes.map((one) => (
        <p key={one} className="text-muted">
          {one}
        </p>
      ))}
      <Rows label="Where the price came from">
        {purchases.map((one) => (
          <Row key={one.id} href={`${purchasesPath}/nota/${one.id}`}>
            <RowTitle title={one.supplierName} line={`Invoice of ${day}`} />
          </Row>
        ))}
      </Rows>
    </>
  );
}
