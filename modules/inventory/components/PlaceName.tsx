"use client";

// The name of a place, new or being changed.
import { useState } from "react";
import type { Back } from "@/components/ui/BackHeader";
import { Field } from "@/components/ui/Field";
import { Frame } from "@/modules/items/components/Frame";
import { AnswerForm } from "@/modules/purchases/components/AnswerForm";
import { checkPlaceName, MAX_PLACE_NAME } from "../text.ts";

export function PlaceName({
  start = "",
  label,
  hint,
  back,
  onAnswer,
}: {
  start?: string;
  label: string;
  hint: string;
  back: Back;
  // Returns what went wrong, or null.
  onAnswer: (name: string) => Promise<string | null>;
}) {
  const [name, setName] = useState(start);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function answer() {
    const checked = checkPlaceName(name);
    if (!checked.ok) return setError(checked.message);
    setBusy(true);
    setError((await onAnswer(checked.value)) ?? undefined);
    setBusy(false);
  }

  return (
    <Frame
      title="What is the name of the place?"
      back={back}
      screen="nome do lugar"
    >
      <AnswerForm label={label} loading={busy} onAnswer={answer}>
        <Field
          label="Place name"
          hideLabel
          hint={hint}
          name="name"
          autoComplete="off"
          autoCapitalize="sentences"
          autoFocus
          maxLength={MAX_PLACE_NAME}
          value={name}
          onChange={(value) => {
            setName(value);
            setError(undefined);
          }}
          error={error}
        />
      </AnswerForm>
    </Frame>
  );
}
