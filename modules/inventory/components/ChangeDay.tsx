"use client";

// Another day for a count: today, yesterday or any day before.
import { useState } from "react";
import type { Back } from "@/components/ui/BackHeader";
import { Field } from "@/components/ui/Field";
import { Frame } from "@/modules/items/components/Frame";
import { OptionButtons } from "@/modules/items/components/questions";
import { AnswerForm } from "@/modules/purchases/components/AnswerForm";
import { dayBefore } from "@/modules/purchases/rules";
import { formatDay } from "@/modules/purchases/text";

export function ChangeDay({
  date,
  today,
  back,
  onAnswer,
}: {
  date: string;
  today: string;
  back: Back;
  onAnswer: (day: string) => Promise<unknown>;
}) {
  const yesterday = dayBefore(today);
  const [other, setOther] = useState<string | null>(null);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function answer(day: string) {
    if (busy) return;
    setBusy(true);
    await onAnswer(day);
    setBusy(false);
  }

  return (
    <Frame
      title="O estoque é do fim de qual dia?"
      back={back}
      note={`Agora: ${formatDay(date, today)}`}
      screen={other === null ? "dia" : "outro dia"}
    >
      {other === null ? (
        <OptionButtons
          options={[
            ...[
              { day: today, name: "Hoje" },
              { day: yesterday, name: "Ontem" },
            ].map(({ day, name }) => ({
              label: `${name}, ${formatDay(day, today)}`,
              picked: day === date,
              pick: () => void answer(day),
            })),
            {
              label: "Outro dia",
              picked: date !== today && date !== yesterday,
              pick: () => setOther(date),
            },
          ]}
        />
      ) : (
        <AnswerForm
          label="Salvar"
          loading={busy}
          onAnswer={() => {
            if (!/^\d{4}-\d{2}-\d{2}$/.test(other))
              return setError("Escolha um dia.");
            if (other > today)
              return setError(
                "Esse dia ainda não chegou. Escolha hoje ou um dia antes.",
              );
            return answer(other);
          }}
        >
          <Field
            label="Dia da contagem"
            name="date"
            type="date"
            max={today}
            autoFocus
            value={other}
            onChange={(value) => {
              setOther(value);
              setError(undefined);
            }}
            error={error}
          />
        </AnswerForm>
      )}
      {busy && other === null && (
        <p role="status" className="text-muted">
          Salvando…
        </p>
      )}
    </Frame>
  );
}
