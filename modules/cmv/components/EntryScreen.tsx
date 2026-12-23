"use client";

// Entering a staff meal, a courtesy or a transfer: one question on each step,
// and the answers in the address, so the back button of the phone goes one
// question back.
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import type { Back } from "@/components/ui/BackHeader";
import { BottomBar } from "@/components/ui/BottomBar";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Row, Rows, RowTitle } from "@/components/ui/Rows";
import { Segmented } from "@/components/ui/Segmented";
import { StatusLine } from "@/components/ui/StatusLine";
import { useToast } from "@/components/ui/Toast";
import { OFFLINE } from "@/modules/inventory/components/useChange";
import { Frame, Opening, useHydrated } from "@/modules/items/components/Frame";
import {
  OptionButtons,
  Understood,
} from "@/modules/items/components/questions";
import { SearchField } from "@/modules/items/components/SearchField";
import { newId } from "@/modules/items/draft";
import { KIND_LABELS } from "@/modules/items/summary";
import { searchKey, understood } from "@/modules/items/text";
import type { MeasureUnit } from "@/modules/items/types";
import { MAX_TYPED, type Checked } from "@/modules/items/wizard";
import { AnswerForm, goTo } from "@/modules/purchases/components/AnswerForm";
import { MoneyField } from "@/modules/purchases/components/MoneyField";
import { dayBefore } from "@/modules/purchases/rules";
import { formatDay } from "@/modules/purchases/text";
import { enterOutflow } from "../actions.ts";
import {
  checkAmount,
  checkCost,
  checkDay,
  fits,
  howsOf,
  KINDS,
  stepOf,
  unitsOf,
  type How,
  type Step,
} from "../entry.ts";
import {
  amountQuestion,
  AT_COST,
  costQuestion,
  KIND_TEXT,
  NOT_WASTE,
} from "../text.ts";
import type { Choice, CmvResult, OutflowKind, Period } from "../types.ts";
import { useEntries } from "./useEntries.ts";

const HOW_TEXT: Record<How, { label: string; line: string }> = {
  item: { label: "Escolher o insumo", line: "Sei o que saiu e quanto." },
  food: { label: "Só o valor, de comida", line: "Sei quanto custou." },
  beverage: { label: "Só o valor, de bebida", line: "Sei quanto custou." },
  value: { label: "Só o valor", line: "Sei quanto custou." },
};
const DAY = "dia";

type Props = {
  companyId: string;
  today: string;
  items: readonly Choice[];
  // Opened from the food cost of a period: it goes back there.
  from: { countId: string; period: Period } | null;
};

export function EntryScreen(props: Props) {
  const base = `/empresa/${props.companyId}/custo`;
  const origin: Back = props.from
    ? { label: "Custo da comida", href: `${base}/${props.from.countId}` }
    : { label: "Voltar", href: `${base}/lancamentos` };
  if (!useHydrated()) return <Opening back={origin}>Abrindo…</Opening>;
  return <Editor {...props} origin={origin as Back & { href: string }} />;
}

function Editor({
  companyId,
  today,
  items,
  from,
  origin,
}: Props & { origin: Back & { href: string } }) {
  const router = useRouter();
  const toast = useToast();
  const { takeOut } = useEntries(companyId);
  const params = useSearchParams();
  // Where it opened: going back from there leaves.
  const [start] = useState(() => params.toString());
  const [id] = useState(newId);
  const [text, setText] = useState("");
  const [picked, setUnit] = useState<MeasureUnit | null>(null);
  // Entered after the week ended, it is of that week.
  const [day, setDay] = useState(
    from && from.period.closing < today ? from.period.closing : today,
  );
  const [error, setError] = useState<string>();
  const [failure, setFailure] = useState<string>();
  const [busy, setBusy] = useState(false);

  const step = stepOf(params, items);
  const isDay = params.get("passo") === DAY;

  const go = (change: Record<string, string | null>, replace = false) => {
    const next = new URLSearchParams(params);
    for (const [name, value] of Object.entries(change))
      if (value === null) next.delete(name);
      else next.set(name, value);
    window.history[replace ? "replaceState" : "pushState"](
      null,
      "",
      `?${next.toString()}`,
    );
  };
  // Another question starts with an empty field.
  const answer = (change: Record<string, string | null>) => {
    setText("");
    setUnit(null);
    setError(undefined);
    setFailure(undefined);
    go(change);
  };
  const back: Back =
    step.ask === "kind" || params.toString() === start
      ? origin
      : {
          label: "Voltar",
          onClick: () =>
            go(
              step.ask === "how"
                ? { tipo: null }
                : step.ask === "quantity"
                  ? { insumo: null }
                  : { como: null, insumo: null },
              true,
            ),
        };

  // false: what was typed is wrong, and the field says why.
  async function save(
    sent: { value: string } | { quantity: string; unit: MeasureUnit },
  ) {
    if (busy || (step.ask !== "value" && step.ask !== "quantity")) return true;
    const checked: Checked<string> =
      "value" in sent
        ? checkCost(sent.value)
        : checkAmount(sent.quantity, sent.unit);
    if (!checked.ok) {
      setError(checked.message);
      return false;
    }
    setBusy(true);
    setFailure(undefined);
    const result = await enterOutflow({
      companyId,
      id,
      kind: step.kind,
      date: day,
      ...sent,
      ...(step.ask === "value"
        ? { group: step.group }
        : { itemId: step.item.id }),
    }).catch((): CmvResult => ({ status: "error", message: OFFLINE }));
    if (result.status === "error") {
      setBusy(false);
      setFailure(result.message);
      return true;
    }
    toast({ message: result.message, undo: () => void takeOut(id) });
    router.replace(origin.href);
    return true;
  }

  if (isDay && step.ask !== "kind")
    return (
      <Day
        day={day}
        today={today}
        period={from?.period ?? null}
        back={{ label: "Voltar", onClick: () => go({ passo: null }, true) }}
        onAnswer={(next) => {
          setDay(next);
          go({ passo: null }, true);
        }}
      />
    );

  switch (step.ask) {
    case "kind":
      return (
        <Frame
          title="O que saiu do estoque sem ser vendido?"
          back={back}
          screen="tipo"
        >
          <OptionButtons
            options={KINDS.map((kind) => ({
              ...KIND_TEXT[kind],
              picked: false,
              pick: () => answer({ tipo: kind }),
            }))}
          />
          <p className="text-muted">{NOT_WASTE}</p>
        </Frame>
      );
    case "how":
      return (
        <Frame
          title="Como você quer lançar?"
          back={back}
          note={KIND_TEXT[step.kind].label}
          screen="como"
        >
          <OptionButtons
            options={howsOf(step.kind).map((how) => ({
              ...HOW_TEXT[how],
              picked: false,
              pick: () => answer({ como: how }),
            }))}
          />
        </Frame>
      );
    case "item":
      return (
        <Pick
          kind={step.kind}
          items={items.filter((one) => fits(step.kind, one))}
          itemsPath={`/empresa/${companyId}/insumos`}
          back={back}
          onPick={(insumo) => answer({ insumo })}
          onValue={() => answer({ como: null })}
        />
      );
    default:
      return (
        <Much
          {...{ step, back, text, error, failure, busy, day, today }}
          unit={picked}
          isOutside={
            from !== null &&
            (day <= from.period.opening || day > from.period.closing)
          }
          onText={(next) => {
            setText(next);
            setError(undefined);
          }}
          onUnit={(next) => {
            setUnit(next);
            setError(undefined);
          }}
          onDay={() => go({ passo: DAY })}
          onSave={save}
        />
      );
  }
}

// ---------------------------------------------------------------------------
// Which ingredient
// ---------------------------------------------------------------------------

function Pick({
  kind,
  items,
  itemsPath,
  back,
  onPick,
  onValue,
}: {
  kind: OutflowKind;
  items: readonly Choice[];
  itemsPath: string;
  back: Back;
  onPick: (itemId: string) => void;
  onValue: () => void;
}) {
  const [search, setSearch] = useState("");
  const wanted = searchKey(search);
  const found = items.filter((one) => searchKey(one.name).includes(wanted));
  const row = (one: Choice) => (
    <RowTitle
      title={one.name}
      line={
        one.group === null
          ? "Falta dizer se é comida ou bebida. Toque para responder."
          : one.isMade && KIND_LABELS.prepared
      }
    />
  );
  return (
    <Frame
      title="Qual insumo?"
      back={back}
      note={KIND_TEXT[kind].label}
      screen="insumo"
    >
      <SearchField value={search} onChange={setSearch} />
      {found.length === 0 ? (
        <p role="status" className="text-muted">
          {kind === "to_bar"
            ? "Nenhuma comida com esse nome."
            : kind === "to_kitchen"
              ? "Nenhuma bebida com esse nome."
              : "Nenhum insumo com esse nome."}
        </p>
      ) : (
        <Rows label="Insumos">
          {found.map((one) =>
            one.group === null ? (
              <Row key={one.id} href={`${itemsPath}/${one.id}?passo=grupo`}>
                {row(one)}
              </Row>
            ) : (
              <Row key={one.id} onClick={() => onPick(one.id)}>
                {row(one)}
              </Row>
            ),
          )}
        </Rows>
      )}
      <BottomBar>
        <Button variant="secondary" onClick={onValue}>
          Lançar só o valor
        </Button>
      </BottomBar>
    </Frame>
  );
}

// ---------------------------------------------------------------------------
// How much
// ---------------------------------------------------------------------------

function Much({
  step,
  back,
  text,
  unit,
  error,
  failure,
  busy,
  day,
  today,
  isOutside,
  onText,
  onUnit,
  onDay,
  onSave,
}: {
  step: Extract<Step, { ask: "quantity" | "value" }>;
  back: Back;
  text: string;
  unit: MeasureUnit | null;
  error?: string;
  failure?: string;
  busy: boolean;
  day: string;
  today: string;
  // Not in the period it was opened from.
  isOutside: boolean;
  onText: (text: string) => void;
  onUnit: (unit: MeasureUnit) => void;
  onDay: () => void;
  onSave: (
    sent: { value: string } | { quantity: string; unit: MeasureUnit },
  ) => Promise<boolean>;
}) {
  const units = step.ask === "quantity" ? unitsOf(step.item.unit) : [];
  const now = unit ?? units[0];
  return (
    <Frame
      title={
        step.ask === "quantity"
          ? amountQuestion(step.kind, step.item.name)
          : costQuestion(step.kind, step.group)
      }
      back={back}
      note={KIND_TEXT[step.kind].label}
      screen={step.ask}
    >
      <AnswerForm
        label="Lançar"
        loading={busy}
        loadingLabel="Lançando…"
        onAnswer={async (form) => {
          const isRead = await onSave(
            step.ask === "quantity"
              ? { quantity: text, unit: now }
              : { value: text },
          );
          if (!isRead) goTo(form, step.ask);
        }}
      >
        {step.ask === "quantity" ? (
          <>
            <Field
              label="Quantidade"
              hideLabel
              hint={
                step.item.isMade
                  ? "Do jeito que estava guardado."
                  : "Do jeito que saiu do estoque, antes de limpar."
              }
              name="quantity"
              inputMode="decimal"
              autoComplete="off"
              autoFocus
              maxLength={MAX_TYPED}
              value={text}
              onChange={onText}
              error={error}
              beside={
                units.length > 1 ? (
                  <Segmented
                    label="Medida"
                    name="unit"
                    options={units.map((one) => ({ value: one, label: one }))}
                    value={now}
                    onChange={(value) => onUnit(value as MeasureUnit)}
                  />
                ) : (
                  <span aria-hidden>un</span>
                )
              }
            />
            <Understood text={understood(text, now)} />
          </>
        ) : (
          <MoneyField
            label="Valor"
            hint={AT_COST}
            name="value"
            autoFocus
            value={text}
            onChange={onText}
            error={error}
          />
        )}
        <div className="flex flex-wrap items-center gap-x-3">
          <p>
            Dia {formatDay(day, today)}
            {day === today && " (hoje)"}
          </p>
          <Button variant="link" onClick={onDay}>
            Mudar o dia
          </Button>
        </div>
        {isOutside && (
          <p className="text-simulated">
            Esse dia é de outro período, e vai contar no custo dele.
          </p>
        )}
        {failure && <StatusLine tone="danger">{failure}</StatusLine>}
      </AnswerForm>
    </Frame>
  );
}

// ---------------------------------------------------------------------------
// Which day
// ---------------------------------------------------------------------------

function Day({
  day,
  today,
  period,
  back,
  onAnswer,
}: {
  day: string;
  today: string;
  period: Period | null;
  back: Back;
  onAnswer: (day: string) => void;
}) {
  const [other, setOther] = useState<string | null>(null);
  const [error, setError] = useState<string>();
  const last = period && period.closing < today ? period.closing : today;
  const near = [last, dayBefore(last)];
  return (
    <Frame
      title="Foi em que dia?"
      back={back}
      screen={other === null ? "dia" : "outro dia"}
    >
      {other === null ? (
        <OptionButtons
          options={[
            ...near.map((one, at) => ({
              label:
                last === today
                  ? `${at === 0 ? "Hoje" : "Ontem"}, ${formatDay(one, today)}`
                  : formatDay(one, today),
              picked: one === day,
              pick: () => onAnswer(one),
            })),
            {
              label: "Outro dia",
              picked: !near.includes(day),
              pick: () => setOther(day),
            },
          ]}
        />
      ) : (
        <AnswerForm
          label="Usar esse dia"
          onAnswer={() => {
            const checked = checkDay(other, today);
            if (checked.ok) onAnswer(checked.value);
            else setError(checked.message);
          }}
        >
          <Field
            label="Dia"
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
    </Frame>
  );
}
