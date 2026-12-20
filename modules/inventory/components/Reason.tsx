"use client";

// Why an answer of a closed count changed: one tap. "Outro motivo" asks for a
// few words, on its own step. An answer that was missing is never asked this.
import { useState } from "react";
import type { Back } from "@/components/ui/BackHeader";
import { Field } from "@/components/ui/Field";
import { Frame } from "@/modules/items/components/Frame";
import {
  OptionButtons,
  type Option,
} from "@/modules/items/components/questions";
import type { LinkedItem } from "@/modules/items/types";
import { AnswerForm } from "@/modules/purchases/components/AnswerForm";
import { readFix } from "../counting.ts";
import { MAX_NOTE } from "../rules.ts";
import { FIX_LABELS, fixQuestion } from "../text.ts";
import type { CountAnswer, FixReason } from "../types.ts";

export function Reason({
  item,
  before,
  after,
  isCorrected = false,
  intro,
  keep,
  back,
  onAnswer,
}: {
  item: LinkedItem;
  // What is stored, and what goes over it.
  before: CountAnswer | null;
  after: CountAnswer | null;
  // What is stored is already a correction.
  isCorrected?: boolean;
  // Above the question, when it came from somewhere else.
  intro?: React.ReactNode;
  // The way out with nothing changed, as the last option.
  keep?: Option;
  back: Back;
  onAnswer: (fix: FixReason) => void;
}) {
  const [isOther, setOther] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string>();

  if (isOther)
    return (
      <Frame
        title="O que aconteceu?"
        back={{ label: "Voltar", onClick: () => setOther(false) }}
        note={item.name}
        screen={`motivo ${item.id} outro`}
      >
        <AnswerForm
          label="Salvar"
          onAnswer={() => {
            const fix = readFix({ reason: "other", note });
            if (!fix)
              return setError(
                note.trim() === ""
                  ? "Escreva em poucas palavras o que aconteceu."
                  : `Use até ${MAX_NOTE} letras.`,
              );
            onAnswer(fix);
          }}
        >
          <Field
            label="O que aconteceu"
            name="note"
            hint="Em poucas palavras, sem o nome de ninguém."
            autoComplete="off"
            autoCapitalize="sentences"
            autoFocus
            maxLength={MAX_NOTE}
            value={note}
            onChange={(text) => {
              setNote(text);
              setError(undefined);
            }}
            error={error}
          />
        </AnswerForm>
      </Frame>
    );

  const pick = (reason: keyof typeof FIX_LABELS): Option => ({
    label: FIX_LABELS[reason],
    picked: false,
    pick: () =>
      reason === "other" ? setOther(true) : onAnswer({ reason, note: null }),
  });
  return (
    <Frame
      title="Por que mudou?"
      back={back}
      note={item.name}
      screen={`motivo ${item.id}`}
    >
      {intro}
      <p>{fixQuestion(before, after, item, isCorrected)}</p>
      <OptionButtons
        options={[
          pick("counted_wrong"),
          pick("typed_wrong"),
          pick("other"),
          ...(keep ? [keep] : []),
        ]}
      />
    </Frame>
  );
}
