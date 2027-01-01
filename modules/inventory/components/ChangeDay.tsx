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
      title="The stock is for the end of which day?"
      back={back}
      note={`Now: ${formatDay(date, today)}`}
      screen={other === null ? "dia" : "outro dia"}
    >
      {other === null ? (
        <OptionButtons
          options={[
            ...[
              { day: today, name: "Today" },
              { day: yesterday, name: "Yesterday" },
            ].map(({ day, name }) => ({
              label: `${name}, ${formatDay(day, today)}`,
              picked: day === date,
              pick: () => void answer(day),
            })),
            {
              label: "Another day",
              picked: date !== today && date !== yesterday,
              pick: () => setOther(date),
            },
          ]}
        />
      ) : (
        <AnswerForm
          label="Save"
          loading={busy}
          onAnswer={() => {
            if (!/^\d{4}-\d{2}-\d{2}$/.test(other))
              return setError("Choose a day.");
            if (other > today)
              return setError(
                "This day has not come yet. Choose today or a day before.",
              );
            return answer(other);
          }}
        >
          <Field
            label="Day of the count"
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
          Saving…
        </p>
      )}
    </Frame>
  );
}
