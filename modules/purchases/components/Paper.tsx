"use client";

// What is written on the paper: date, total and number. And the day the goods
// arrived, when it is not the invoice date: that day puts them in a period of
// the stock.
import { useState } from "react";
import type { Back } from "@/components/ui/BackHeader";
import { Button } from "@/components/ui/Button";
import { ChoiceList } from "@/components/ui/ChoiceList";
import { Field } from "@/components/ui/Field";
import { StatusLine } from "@/components/ui/StatusLine";
import { TextLink } from "@/components/ui/TextLink";
import { Frame } from "@/modules/items/components/Frame";
import {
  checkArrivalDate,
  checkInvoiceDate,
  checkInvoiceNumber,
  checkTotal,
  dayBefore,
  dayOf,
} from "../rules.ts";
import { alreadyEntered, typedMoney } from "../text.ts";
import type { Draft, OtherInvoice } from "../types.ts";
import { AnswerForm } from "./AnswerForm.tsx";
import { MoneyField } from "./MoneyField.tsx";

type Errors = {
  date?: string;
  arrival?: string;
  total?: string;
  number?: string;
};

export function Paper({
  draft,
  companyId,
  supplierName,
  back,
  onAnswer,
}: {
  draft: Draft;
  companyId: string;
  supplierName: string;
  back: Back;
  // The invoice that already has this number, or null when it went on.
  onAnswer: (paper: {
    date: string;
    arrival: string | null;
    total: string;
    number: string | null;
  }) => Promise<OtherInvoice | null>;
}) {
  const [today] = useState(() => dayOf(new Date()));
  const yesterday = dayBefore(today);
  const [when, setWhen] = useState(
    draft.date === null || draft.date === today
      ? "today"
      : draft.date === yesterday
        ? "yesterday"
        : "other",
  );
  const [day, setDay] = useState(draft.date ?? "");
  const [otherDay, setOtherDay] = useState(draft.arrival !== null);
  const [arrived, setArrived] = useState(draft.arrival ?? "");
  const [total, setTotal] = useState(typedMoney(draft.total ?? ""));
  const [number, setNumber] = useState(draft.number ?? "");
  const [errors, setErrors] = useState<Errors>({});
  const [other, setOther] = useState<OtherInvoice | null>(null);
  const [asking, setAsking] = useState(false);

  const typed =
    (set: (value: string) => void, field: keyof Errors) => (value: string) => {
      set(value);
      setOther(null);
      setErrors((old) => ({ ...old, [field]: undefined }));
    };

  async function answer() {
    const date = checkInvoiceDate(
      when === "today" ? today : when === "yesterday" ? yesterday : day,
      today,
    );
    const arrival = !otherDay
      ? ({ ok: true, value: null } as const)
      : date.ok
        ? checkArrivalDate(arrived, date.value, today)
        : null;
    const money = checkTotal(total);
    const paper = checkInvoiceNumber(number);
    if (!date.ok || !arrival?.ok || !money.ok || !paper.ok) {
      setErrors({
        date: date.ok ? undefined : date.message,
        arrival: arrival && !arrival.ok ? arrival.message : undefined,
        total: money.ok ? undefined : money.message,
        number: paper.ok ? undefined : paper.message,
      });
      return;
    }
    setAsking(true);
    setOther(
      await onAnswer({
        date: date.value,
        arrival: arrival.value,
        total: money.value,
        number: paper.value,
      }),
    );
    setAsking(false);
  }

  return (
    <Frame
      title="O que está escrito na nota?"
      back={back}
      note={supplierName}
      screen="papel"
    >
      <AnswerForm
        label="Continuar"
        loading={asking}
        loadingLabel="Conferindo…"
        onAnswer={answer}
      >
        <ChoiceList
          label="Data da nota"
          name="when"
          options={[
            { value: "today", label: "Hoje" },
            { value: "yesterday", label: "Ontem" },
            { value: "other", label: "Outro dia" },
          ]}
          value={when}
          onChange={typed(setWhen, "date")}
          error={when === "other" ? undefined : errors.date}
        />
        {when === "other" && (
          <Field
            label="Qual dia"
            name="day"
            type="date"
            max={today}
            value={day}
            onChange={typed(setDay, "date")}
            error={errors.date}
          />
        )}
        {otherDay ? (
          <>
            <Field
              label="Dia em que a mercadoria chegou"
              name="arrival"
              type="date"
              max={today}
              value={arrived}
              onChange={typed(setArrived, "arrival")}
              error={errors.arrival}
            />
            <Button
              variant="link"
              onClick={() => {
                setOtherDay(false);
                setErrors((old) => ({ ...old, arrival: undefined }));
              }}
            >
              Chegou no mesmo dia da nota
            </Button>
          </>
        ) : (
          <p className="flex flex-wrap items-center gap-x-2">
            <span className="text-muted">Chegou no mesmo dia da nota.</span>
            <Button variant="link" onClick={() => setOtherDay(true)}>
              Chegou em outro dia
            </Button>
          </p>
        )}
        <MoneyField
          label="Total da nota"
          name="total"
          hint="O valor final, já com frete e desconto."
          autoFocus
          value={total}
          onChange={typed(setTotal, "total")}
          error={errors.total}
        />
        <Field
          label="Número da nota (se tiver)"
          hint="Só o número. Não escreva CPF, CNPJ nem dados de pagamento."
          name="number"
          inputMode="numeric"
          autoComplete="off"
          maxLength={20}
          value={number}
          onChange={typed(setNumber, "number")}
          error={errors.number}
        />
        {other && (
          <div>
            <StatusLine tone="danger">
              {alreadyEntered(other, today)}
            </StatusLine>
            <TextLink href={`/empresa/${companyId}/compras/nota/${other.id}`}>
              Abrir essa nota
            </TextLink>
          </div>
        )}
      </AnswerForm>
    </Frame>
  );
}
