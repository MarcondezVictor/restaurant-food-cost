"use client";

// Something on the invoice that is not an item: cleaning, disposables.
import { useState } from "react";
import type { Back } from "@/components/ui/BackHeader";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Frame } from "@/modules/items/components/Frame";
import { checkDescription, checkLineValue } from "../rules.ts";
import { typedMoney } from "../text.ts";
import type { DraftLine } from "../types.ts";
import { AnswerForm, goTo, isTyping } from "./AnswerForm.tsx";
import { MoneyField } from "./MoneyField.tsx";

export function OtherLine({
  line,
  back,
  onDone,
  onRemove,
}: {
  line?: DraftLine;
  back: Back;
  onDone: (typed: { description: string; value: string }) => void;
  onRemove?: () => void;
}) {
  const [description, setDescription] = useState(line?.description ?? "");
  const [value, setValue] = useState(typedMoney(line?.value ?? ""));
  const [errors, setErrors] = useState<{
    description?: string;
    value?: string;
  }>({});

  function answer(form: HTMLFormElement) {
    const name = checkDescription(description);
    const money = checkLineValue(value);
    if (name.ok && value.trim() === "" && isTyping(form, "description"))
      return goTo(form, "value");
    if (name.ok && money.ok)
      return onDone({ description: name.value, value: money.value });
    setErrors({
      description: name.ok ? undefined : name.message,
      value: money.ok ? undefined : money.message,
    });
  }

  return (
    <Frame
      title="What is it?"
      back={back}
      note="Not an ingredient"
      screen="nao-insumo"
    >
      <AnswerForm label="Done" onAnswer={answer}>
        <Field
          label="Description"
          hint="Like “Cleaning product” or “Disposables”. Do not type the name of a person, a CPF or payment data."
          name="description"
          autoComplete="off"
          autoCapitalize="sentences"
          autoFocus
          value={description}
          onChange={(text) => {
            setDescription(text);
            setErrors({ ...errors, description: undefined });
          }}
          error={errors.description}
        />
        <MoneyField
          label="Value"
          name="value"
          hint="Counts only in the invoice total. Not in the food cost."
          value={value}
          onChange={(text) => {
            setValue(text);
            setErrors({ ...errors, value: undefined });
          }}
          error={errors.value}
        />
        {onRemove && (
          <div className="flex justify-end">
            <Button variant="dangerLink" onClick={onRemove}>
              Did not come
            </Button>
          </div>
        )}
      </AnswerForm>
    </Frame>
  );
}
