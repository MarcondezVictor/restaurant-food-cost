"use client";

// What the invoice charges outside of its lines.
import { useState } from "react";
import type { Back } from "@/components/ui/BackHeader";
import { Frame } from "@/modules/items/components/Frame";
import { checkExtra } from "../rules.ts";
import { typedMoney } from "../text.ts";
import type { Draft } from "../types.ts";
import { AnswerForm } from "./AnswerForm.tsx";
import { MoneyField } from "./MoneyField.tsx";

type Values = Pick<Draft, "freight" | "charges" | "discount">;

export function Extras({
  draft,
  back,
  onAnswer,
}: {
  draft: Draft;
  back: Back;
  onAnswer: (extras: Values) => void;
}) {
  const before = (value: string) => (value === "0.00" ? "" : typedMoney(value));
  const [texts, setTexts] = useState<Values>({
    freight: before(draft.freight),
    charges: before(draft.charges),
    discount: before(draft.discount),
  });
  const [errors, setErrors] = useState<Partial<Values>>({});

  function answer() {
    const freight = checkExtra(texts.freight);
    const charges = checkExtra(texts.charges);
    const discount = checkExtra(texts.discount);
    if (freight.ok && charges.ok && discount.ok)
      return onAnswer({
        freight: freight.value,
        charges: charges.value,
        discount: discount.value,
      });
    setErrors({
      freight: freight.ok ? undefined : freight.message,
      charges: charges.ok ? undefined : charges.message,
      discount: discount.ok ? undefined : discount.message,
    });
  }

  const field = (name: keyof Values) => ({
    name,
    value: texts[name],
    error: errors[name],
    onChange: (text: string) => {
      setTexts({ ...texts, [name]: text });
      setErrors({ ...errors, [name]: undefined });
    },
  });

  return (
    <Frame title="What else is on the invoice?" back={back} screen="extras">
      <AnswerForm label="Done" onAnswer={answer}>
        <p className="text-muted">
          Shared among the lines of the invoice, by the value of each.
        </p>
        <MoneyField label="Freight" autoFocus {...field("freight")} />
        <MoneyField
          label="Taxes and other charges"
          hint="ST, IPI, insurance."
          {...field("charges")}
        />
        <MoneyField
          label="Discount on the whole invoice"
          {...field("discount")}
        />
      </AnswerForm>
    </Frame>
  );
}
