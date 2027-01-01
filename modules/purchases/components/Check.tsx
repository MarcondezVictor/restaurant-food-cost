"use client";

// What does not add up, before saving. The same rules run again on the server.
import { useEffect, useEffectEvent, useState } from "react";
import type { Back } from "@/components/ui/BackHeader";
import { BottomBar } from "@/components/ui/BottomBar";
import { Button } from "@/components/ui/Button";
import { Row, Rows, RowTitle } from "@/components/ui/Rows";
import { StatusLine } from "@/components/ui/StatusLine";
import { TextLink } from "@/components/ui/TextLink";
import { Frame } from "@/modules/items/components/Frame";
import { useArmed } from "@/modules/items/components/questions";
import { compare } from "@/modules/items/fraction";
import { confirmLines } from "../draft.ts";
import { dayOf, ZERO } from "../rules.ts";
import {
  alreadyEntered,
  differencePhrase,
  DISCOUNT_TOO_LARGE,
  extrasLine,
  formatMoney,
  lineSummary,
  lineTitle,
  maybeSamePhrase,
  pointedPhrase,
  pricePhrases,
  quantityPhrases,
} from "../text.ts";
import type {
  Draft,
  History,
  InvoiceProduct,
  PurchaseState,
  Review,
  SaveResult,
} from "../types.ts";

export function Check({
  draft,
  products,
  supplierName,
  companyId,
  history,
  review,
  isLooked,
  look,
  result,
  back,
  open,
  onConfirm,
  onSave,
}: {
  draft: Draft;
  products: InvoiceProduct[];
  supplierName: string;
  companyId: string;
  history: History;
  review: Review;
  // The server already answered about this date, number and total.
  isLooked: boolean;
  look: (draft: Draft) => Promise<unknown>;
  result?: SaveResult;
  back: Back;
  open: (step: string) => void;
  onConfirm: (draft: Draft) => void;
  onSave: (state: PurchaseState) => Promise<void>;
}) {
  const [today] = useState(() => dayOf(new Date()));
  // With no internet it goes on with what the phone has: saving asks again.
  const [gaveUp, setGaveUp] = useState(false);
  const ask = useEffectEvent(() => {
    if (!isLooked) void look(draft).finally(() => setGaveUp(true));
  });
  useEffect(() => ask(), []);

  if (!isLooked && !gaveUp)
    return (
      <Frame title="Check the invoice" back={back} screen="conferindo">
        <p role="status" className="text-muted">
          Checking…
        </p>
      </Frame>
    );

  const lineOf = (id: string) => draft.lines.find((one) => one.id === id)!;
  const productOf = (lineId: string) =>
    products.find((one) => one.id === lineOf(lineId).productId);
  const purchase = (id: string) => `/empresa/${companyId}/compras/nota/${id}`;
  const difference = differencePhrase(review.difference);
  const { sameNumber, maybeSame } = review;
  // Once for each product, not for each line.
  const unknown = new Set(review.noBaseQuantity.map(productOf));

  return (
    <Frame
      title="Check the invoice"
      back={back}
      note={supplierName}
      screen="conferir"
    >
      {sameNumber && (
        <Question title={alreadyEntered(sameNumber, today)}>
          <TextLink href={purchase(sameNumber.id)}>Open that invoice</TextLink>
          <Button variant="link" onClick={() => open("papel")}>
            Correct the number
          </Button>
        </Question>
      )}

      {difference ? (
        <Question
          title={difference}
          line={`The lines add up to ${formatMoney(review.sum)} and the invoice says ${formatMoney(draft.total!)}.`}
        >
          {review.pointed.map((one) => (
            <div key={one.lineId} className="w-full">
              <p className="break-words">
                {pointedPhrase(
                  one,
                  lineOf(one.lineId),
                  productOf(one.lineId),
                  history,
                  today,
                )}
              </p>
              <Button
                variant="link"
                onClick={() => open(`linha-${one.lineId}`)}
              >
                See this line
              </Button>
            </div>
          ))}
          {review.pointed.length === 0 && (
            <p>
              {compare(review.sum, ZERO) < 0
                ? DISCOUNT_TOO_LARGE
                : compare(review.difference, ZERO) < 0
                  ? "Was a product left out? Or the freight?"
                  : "Check the value of the lines, or whether the invoice had a discount."}
            </p>
          )}
        </Question>
      ) : (
        <StatusLine tone="ok">
          {review.state === "checked" && "All good. "}The lines add up to{" "}
          {formatMoney(review.sum)}, the same as the invoice.
        </StatusLine>
      )}

      {review.prices.map((question) => {
        const product = productOf(question.lineId)!;
        return (
          <Question
            key={`${question.lineId} price`}
            {...pricePhrases(question, product, history, today)}
          >
            <Answers
              name={product.title}
              onRight={() =>
                onConfirm(
                  confirmLines(draft, "priceConfirmed", [question.lineId]),
                )
              }
              onWrong={() => open(`linha-${question.lineId}`)}
            />
          </Question>
        );
      })}

      {review.quantities.map((question) => {
        const product = productOf(question.lineIds[0])!;
        return (
          <Question
            key={`${question.productId} quantity`}
            {...quantityPhrases(question, product)}
          >
            <Answers
              name={product.title}
              onRight={() =>
                onConfirm(
                  confirmLines(draft, "quantityConfirmed", question.lineIds),
                )
              }
              onWrong={() => open(`linha-${question.lineIds[0]}`)}
            />
          </Question>
        );
      })}

      {maybeSame && !sameNumber && (
        <Question title={maybeSamePhrase(maybeSame, supplierName, today)}>
          <TextLink href={purchase(maybeSame.id)}>Open the other one</TextLink>
          <Button
            variant="link"
            onClick={() => onConfirm({ ...draft, repeatConfirmed: true })}
          >
            It is another invoice
          </Button>
        </Question>
      )}

      {[...unknown].map(
        (product) =>
          product && (
            <Question
              key={product.id}
              title={
                product.missing?.sentence ?? "Missing: the size of the product."
              }
              line={`You can save it anyway, but “${product.itemName}” has no price until someone answers.`}
            />
          ),
      )}

      <Rows label="Invoice lines">
        {draft.lines.map((line) => {
          const product = productOf(line.id);
          return (
            <Row key={line.id} onClick={() => open(`linha-${line.id}`)}>
              <RowTitle
                title={lineTitle(line, product)}
                line={lineSummary(line, product)}
              />
            </Row>
          );
        })}
        <Row onClick={() => open("extras")}>
          <RowTitle
            title="Freight, taxes or invoice discount"
            line={extrasLine(draft) || "None"}
          />
        </Row>
      </Rows>

      <Save
        state={review.state}
        isRepeated={sameNumber !== null}
        result={result}
        purchase={purchase}
        onSave={onSave}
      />
    </Frame>
  );
}

function Save({
  state,
  isRepeated,
  result,
  purchase,
  onSave,
}: {
  state: PurchaseState;
  isRepeated: boolean;
  result?: SaveResult;
  purchase: (id: string) => string;
  onSave: (state: PurchaseState) => Promise<void>;
}) {
  // The second tap of "Check" does not save.
  const armed = useArmed();
  return (
    <BottomBar>
      {result && result.status !== "ok" && (
        <div>
          <StatusLine tone="danger">{result.message}</StatusLine>
          {"id" in result && result.id && (
            <TextLink href={purchase(result.id)}>Open the invoice</TextLink>
          )}
        </div>
      )}
      {result?.status !== "stale" && (
        <Button disabled={!armed || isRepeated} onClick={() => onSave(state)}>
          {state === "checked" ? "Save invoice" : "Save to check"}
        </Button>
      )}
    </BottomBar>
  );
}

// One thing to look at, in a card of its own.
function Question({
  title,
  line,
  children,
}: {
  title: string;
  line?: string;
  children?: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-1 rounded-card border border-simulated bg-surface px-4 py-3">
      <h2 className="font-semibold break-words">{title}</h2>
      {line && <p className="break-words">{line}</p>}
      {children && (
        <div className="flex flex-wrap items-center gap-x-6">{children}</div>
      )}
    </section>
  );
}

function Answers({
  name,
  onRight,
  onWrong,
}: {
  name: string;
  onRight: () => void;
  onWrong: () => void;
}) {
  return (
    <>
      <Button variant="link" onClick={onRight}>
        Looks right<span className="sr-only"> {name}</span>
      </Button>
      <Button variant="link" onClick={onWrong}>
        Correct<span className="sr-only"> {name}</span>
      </Button>
    </>
  );
}
