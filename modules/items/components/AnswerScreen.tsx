"use client";

// One question of the wizard for a saved item, with the stored answer in it.
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import {
  answersOf,
  numberBefore,
  packageOf,
  questionFor,
  UNIT_LOCKED,
  type Target,
} from "../changes.ts";
import { loadWeights, saveWeights } from "../draft.ts";
import type { StoredItem } from "../stored.ts";
import { BASE_OPTIONS, quantityHint, questionOf } from "../summary.ts";
import {
  checkQuantity,
  unitsInside,
  type Answers,
  type Step,
} from "../wizard.ts";
import { Frame } from "./Frame.tsx";
import { Question } from "./ItemQuestions.tsx";
import { openStep } from "./openStep.ts";
import { NumberQuestion, OptionButtons } from "./questions.tsx";

export function BackToItem() {
  return (
    <Button variant="secondary" onClick={() => openStep(null)}>
      Voltar
    </Button>
  );
}

type Props = {
  item: StoredItem;
  target: Target;
  onSave: (answer: unknown) => Promise<void>;
};

export function AnswerScreen({
  userId,
  step,
  message,
  ...props
}: Props & { userId: string; step: string; message: React.ReactNode }) {
  const { item, target, onSave } = props;
  // Starts from what was weighed before closing the page, if anything.
  const weighing = (): Answers["loss"] => ({
    how: "weigh",
    before: null,
    after: null,
    ...loadWeights(userId, item.id),
    done: false,
  });
  const [answers, setAnswers] = useState<Answers>(() => ({
    ...answersOf(item),
    ...(step === "perda-pesar" && { loss: weighing() }),
  }));

  // A link straight to a part of the loss question that was not picked.
  const how = answers.loss?.how;
  const asked =
    target === "perda" &&
    !(step === "perda-porcentagem" && how === "percent") &&
    !(step === "perda-pesar" && how === "weigh")
      ? "perda"
      : step;

  return (
    <Frame
      title={
        target === "perda"
          ? questionOf(answers, asked as Step)
          : questionFor(item, target)
      }
      progress={item.name}
      screen={asked}
      footer={<BackToItem />}
    >
      {packageOf(target) ? (
        <QuantityQuestion {...props} />
      ) : target === "contagem" ? (
        <OptionButtons
          options={[...item.packages, null].map((one) => ({
            label: one?.name ?? BASE_OPTIONS[item.baseUnit],
            picked: item.countPackageId === (one?.id ?? null),
            pick: () => void onSave(one?.id ?? null),
          }))}
        />
      ) : target === "receita" && item.unitLocked ? (
        <p>{UNIT_LOCKED}</p>
      ) : (
        <Question
          step={asked as Step}
          answers={answers}
          taken={[]}
          nameOnly
          go={(next, to) => {
            if (to === "perda-porcentagem" || to === "perda-pesar") {
              setAnswers(
                to === "perda-pesar" ? { ...next, loss: weighing() } : next,
              );
              openStep(to);
              return;
            }
            // Still on the screen if it cannot be saved.
            setAnswers(next);
            void onSave(
              target === "nome"
                ? next.name
                : target === "receita"
                  ? next.baseUnit
                  : target === "peso"
                    ? next.unitSize
                    : next.loss,
            );
          }}
          keepTyping={(next) => {
            setAnswers(next);
            if (next.loss?.how === "weigh") {
              const { before, after } = next.loss;
              saveWeights(userId, item.id, { before, after });
            }
          }}
        />
      )}
      {message}
    </Frame>
  );
}

function QuantityQuestion({ item, target, onSave }: Props) {
  const one = item.packages.find(({ id }) => id === packageOf(target))!;
  const nested = one.inner !== null;
  const units = unitsInside(item.baseUnit, nested);
  return (
    <NumberQuestion
      label="Quantidade"
      hint={quantityHint(item.kind, units[0], true)}
      units={units}
      before={numberBefore(one.quantity, nested ? "un" : item.baseUnit)}
      check={checkQuantity}
      onAnswer={(typed) => onSave({ known: true, ...typed })}
      onUnknown={() => onSave({ known: false })}
    />
  );
}
