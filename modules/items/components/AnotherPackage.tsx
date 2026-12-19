"use client";

// One more package of a saved item: which one, what is inside, how much.
import { useState } from "react";
import { addPackage } from "../actions.ts";
import type { StoredItem } from "../stored.ts";
import { PRODUCT_ITSELF, quantityHint, quantityPhrase } from "../summary.ts";
import { oneOf } from "../text.ts";
import type { AddPackageResult } from "../types.ts";
import { checkQuantity, unitsInside, type NumberAnswer } from "../wizard.ts";
import { BackToItem } from "./AnswerScreen.tsx";
import { Frame } from "./Frame.tsx";
import { PackagePicker } from "./ItemQuestions.tsx";
import { openStep } from "./openStep.ts";
import { NumberQuestion, OptionButtons } from "./questions.tsx";

const [WHICH, INSIDE, HOW_MUCH] = [
  "embalagem",
  "embalagem-dentro",
  "embalagem-quanto",
];
export const PACKAGE_STEPS = [WHICH, INSIDE, HOW_MUCH];

export function AnotherPackage({
  ids,
  item,
  step,
  message,
  onSave,
}: {
  ids: { companyId: string; itemId: string };
  item: StoredItem;
  step: string;
  message: React.ReactNode;
  onSave: (add: () => Promise<AddPackageResult>) => Promise<void>;
}) {
  const [name, setName] = useState<string>();
  const [insideId, setInsideId] = useState<string | null>(null);
  // The unit on the screen when the questions started: the number is said in
  // it, even if the item changes meanwhile.
  const [baseUnit] = useState(item.baseUnit);
  const bought = item.kind === "purchased";
  const used = item.packages.map((one) => one.name);

  if (name === undefined || step === WHICH) {
    const other = used.length > 0 ? "outra " : "";
    return (
      <Frame
        title={
          bought
            ? `Em que ${other}embalagem ele chega?`
            : `Em que ${other}embalagem você guarda?`
        }
        progress={item.name}
        screen={WHICH}
        footer={<BackToItem />}
      >
        {used.length > 0 && (
          <p className="text-muted">
            {`É ${oneOf(used[0])} de outro tamanho? Toque em “Outra…” e dê um nome diferente, como “${used[0]} menor”.`}
          </p>
        )}
        <PackagePicker
          kind={item.kind}
          used={used}
          onPick={(picked) => {
            setName(picked);
            setInsideId(null);
            // With no other package, only the product itself can be inside.
            openStep(used.length > 0 ? INSIDE : HOW_MUCH);
          }}
        />
      </Frame>
    );
  }

  if (step === INSIDE) {
    return (
      <Frame
        title={`O que ${bought ? "vem" : "vai"} dentro de 1 ${oneOf(name)}?`}
        progress={item.name}
        screen={INSIDE}
        footer={<BackToItem />}
      >
        <OptionButtons
          options={[null, ...item.packages].map((one) => ({
            label: one?.name ?? PRODUCT_ITSELF,
            picked: false,
            pick: () => {
              setInsideId(one?.id ?? null);
              openStep(HOW_MUCH);
            },
          }))}
        />
      </Frame>
    );
  }

  const inner = item.packages.find(({ id }) => id === insideId);
  const units = unitsInside(baseUnit, inner !== undefined);
  const answer = (quantity: NumberAnswer) =>
    onSave(() => addPackage({ ...ids, baseUnit, name, insideId, quantity }));
  return (
    <Frame
      title={`${quantityPhrase(name, inner?.name ?? null, baseUnit, item.kind)}?`}
      progress={item.name}
      screen={HOW_MUCH}
      footer={<BackToItem />}
    >
      <NumberQuestion
        label="Quantidade"
        hint={quantityHint(item.kind, units[0], true)}
        units={units}
        before={null}
        check={checkQuantity}
        onAnswer={(typed) => answer({ known: true, ...typed })}
        onUnknown={() => answer({ known: false })}
      />
      {message}
    </Frame>
  );
}
