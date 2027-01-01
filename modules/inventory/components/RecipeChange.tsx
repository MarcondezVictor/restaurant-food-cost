"use client";

// A preparation whose recipe changed after the count closed. The count keeps
// the recipe of that day, unless the person says the one of today is right.
import { Suspense, use } from "react";
import type { Back } from "@/components/ui/BackHeader";
import { Button } from "@/components/ui/Button";
import { StatusLine } from "@/components/ui/StatusLine";
import { Frame } from "@/modules/items/components/Frame";
import { toFraction } from "@/modules/items/fraction";
import type { LinkedItem } from "@/modules/items/types";
import { costPhrase } from "@/modules/purchases/text";
import type { StockValue } from "../types.ts";
import { recipePhrase } from "../value.ts";
import { NO_VALUE_NOW } from "./StockTotalCard.tsx";

type Props = {
  value: StockValue;
  item: LinkedItem;
  onUse: () => Promise<unknown>;
  onKeep: () => void;
};

export function RecipeChange({ back, ...props }: Props & { back: Back }) {
  return (
    <Frame
      title={props.item.name}
      back={back}
      screen={`receita ${props.item.id}`}
    >
      <Suspense
        key={props.value.id}
        fallback={
          <p role="status" className="text-muted">
            Calculating…
          </p>
        }
      >
        <Question {...props} />
      </Suspense>
    </Frame>
  );
}

function Question({ value, item, onUse, onKeep }: Props) {
  const values = use(value.items);
  const changes = use(value.changes);
  if (!values || !changes)
    return <StatusLine tone="danger">{NO_VALUE_NOW}</StatusLine>;
  const one = values.find(({ itemId }) => itemId === item.id);
  const today = changes.items.find(({ itemId }) => itemId === item.id)?.today;
  if (!one || !today) return <p>This count already has the recipe of today.</p>;
  return (
    <>
      <p>
        The recipe changed after this count closed.{" "}
        {one.unitCost === null
          ? "With the stored recipe, there is no cost."
          : `With the stored recipe, the cost is ${costPhrase(toFraction(one.unitCost)!, item.baseUnit)}.`}{" "}
        {recipePhrase(one, today, item.baseUnit)}
      </p>
      <p>
        Use the recipe of today only if it was already like this when the stock
        was counted.
      </p>
      <div className="flex flex-col gap-2">
        <Button onClick={onKeep}>Keep it as it is</Button>
        <Button variant="secondary" loadingLabel="Updating…" onClick={onUse}>
          Use the recipe of today
        </Button>
      </div>
    </>
  );
}
