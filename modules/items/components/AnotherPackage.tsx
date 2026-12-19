"use client";

// One more package of a saved item: which one, what is inside, how much. One
// like a package it already has gets its name from how much is in it; the name
// is asked only when that is not enough.
import { useState } from "react";
import { addPackage } from "../actions.ts";
import { otherSize, sizedName } from "../changes.ts";
import type { StoredItem } from "../stored.ts";
import { PRODUCT_ITSELF, quantityHint, quantityPhrase } from "../summary.ts";
import { oneOf } from "../text.ts";
import type { AddPackageResult } from "../types.ts";
import {
  checkPackageName,
  checkQuantity,
  storeNumber,
  unitsInside,
  type NumberAnswer,
} from "../wizard.ts";
import { Frame } from "./Frame.tsx";
import { PackagePicker } from "./ItemQuestions.tsx";
import type { OpenStep } from "./openStep.ts";
import {
  NumberQuestion,
  OptionButtons,
  PackageNameQuestion,
} from "./questions.tsx";

const [WHICH, INSIDE, HOW_MUCH, NAME] = [
  "embalagem",
  "embalagem-dentro",
  "embalagem-quanto",
  "embalagem-nome",
];
export const PACKAGE_STEPS = [WHICH, INSIDE, HOW_MUCH, NAME];

export function AnotherPackage({
  ids,
  item,
  step,
  message,
  openStep,
  onSave,
}: {
  ids: { companyId: string; itemId: string };
  item: StoredItem;
  step: string;
  message: React.ReactNode;
  openStep: OpenStep;
  onSave: (add: () => Promise<AddPackageResult>) => Promise<void>;
}) {
  const [name, setName] = useState<string>();
  // The package it is another size of, if it is one.
  const [base, setBase] = useState<string>();
  // Answered, but with no name yet, and why.
  const [unnamed, setUnnamed] = useState<{
    quantity: NumberAnswer;
    why: string;
  }>();
  const [insideId, setInsideId] = useState<string | null>(null);
  // The unit on the screen when the questions started: the number is said in
  // it, even if the item changes meanwhile.
  const [baseUnit] = useState(item.baseUnit);
  const back = { label: "Voltar", onClick: () => openStep(null) };
  const bought = item.kind === "purchased";
  const used = item.packages.map((one) => one.name);

  function start(picked: string, sizeOf?: string) {
    setName(picked);
    setBase(sizeOf);
    setInsideId(null);
    // With no other package, only the product itself can be inside.
    openStep(used.length > 0 ? INSIDE : HOW_MUCH);
  }

  if (name === undefined || step === WHICH) {
    const other = used.length > 0 ? "outra " : "";
    return (
      <Frame
        title={
          bought
            ? `Em que ${other}embalagem ele chega?`
            : `Em que ${other}embalagem você guarda?`
        }
        back={back}
        note={item.name}
        screen={WHICH}
      >
        <PackagePicker
          kind={item.kind}
          used={used}
          onPick={(picked) => start(picked)}
          onOtherSize={(one) => start(otherSize(one), one)}
        />
      </Frame>
    );
  }

  if (step === INSIDE) {
    return (
      <Frame
        title={`O que ${bought ? "vem" : "vai"} dentro de 1 ${oneOf(name)}?`}
        back={back}
        note={item.name}
        screen={INSIDE}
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
  const add = (name: string, quantity: NumberAnswer) =>
    onSave(() => addPackage({ ...ids, baseUnit, name, insideId, quantity }));

  if (step === NAME && unnamed) {
    return (
      <Frame
        title="Que nome você dá para essa embalagem?"
        back={back}
        note={item.name}
        screen={NAME}
        message={message}
      >
        <PackageNameQuestion
          hint={unnamed.why}
          check={(text) => checkPackageName(text, used)}
          onAnswer={(typed) => add(typed, unnamed.quantity)}
        />
      </Frame>
    );
  }

  function answer(quantity: NumberAnswer) {
    if (base === undefined) return add(name!, quantity);
    const stored = storeNumber(quantity, units);
    // The question already checked the number.
    if (!stored.ok) return;
    const sized = sizedName(
      base,
      stored.value,
      inner?.name ?? null,
      baseUnit,
      used,
    );
    if ("name" in sized) return add(sized.name, quantity);
    setUnnamed({ quantity, why: sized.why });
    openStep(NAME);
  }

  return (
    <Frame
      title={`${quantityPhrase(name, inner?.name ?? null, baseUnit, item.kind)}?`}
      back={back}
      note={item.name}
      screen={HOW_MUCH}
      message={message}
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
    </Frame>
  );
}
