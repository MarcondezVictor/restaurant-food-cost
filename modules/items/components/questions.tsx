"use client";

// The kinds of question the wizard asks: pick one option, type a number,
// type a package name. Each one is mounted again for every step.
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { ChoiceList } from "@/components/ui/ChoiceList";
import { Field } from "@/components/ui/Field";
import { understood } from "../text.ts";
import type { MeasureUnit } from "../types.ts";
import { MAX_TYPED, type Checked, type NumberAnswer } from "../wizard.ts";

// An option answers and opens the next question at once, so the second tap
// of a double tap would land on the question that just appeared. Buttons
// wait this long before they answer.
const ARMED_AFTER_MS = 300;

export function useArmed(): boolean {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setArmed(true), ARMED_AFTER_MS);
    return () => clearTimeout(timer);
  }, []);
  return armed;
}

export type Option = { label: string; picked: boolean; pick: () => void };

// One tap answers. The option answered before is light on dark, like a chip.
export function OptionButtons({ options }: { options: readonly Option[] }) {
  const armed = useArmed();
  return (
    <div className="flex flex-col gap-3">
      {options.map((option) => (
        <button
          key={option.label}
          type="button"
          aria-pressed={option.picked}
          aria-disabled={!armed || undefined}
          onClick={() => {
            if (armed) option.pick();
          }}
          className="min-h-tap w-full rounded-control border border-control px-4 py-2 text-left text-body break-words text-fg aria-pressed:border-fg aria-pressed:bg-fg aria-pressed:font-semibold aria-pressed:text-bg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fg"
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

// "É um chute": off at the start (the question says where to look).
function GuessSwitch({
  on,
  onChange,
}: {
  on: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={() => onChange(!on)}
      className="inline-flex min-h-tap items-center self-start rounded-control border border-control px-4 text-body text-fg aria-pressed:border-fg aria-pressed:bg-fg aria-pressed:font-semibold aria-pressed:text-bg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fg"
    >
      É um chute
    </button>
  );
}

// What the app read in a typed number. Keeps its height while empty, so the
// buttons do not move while the person types.
export function Understood({ text }: { text: string }) {
  return (
    <p aria-live="polite" className="min-h-6 text-body break-words text-muted">
      {text}
    </p>
  );
}

export type TypedNumber = { text: string; unit: MeasureUnit; guess: boolean };

// Everything but the field waits for useArmed(): a second tap here could save
// "Não sei", mark a guess or change the unit without the person noticing.
export function NumberQuestion({
  label,
  hint,
  units,
  percent = false,
  before,
  check,
  onAnswer,
  onUnknown,
}: {
  label: string;
  hint: string;
  units: readonly MeasureUnit[];
  // A percentage: no unit to pick.
  percent?: boolean;
  // The answer given before, if any.
  before: NumberAnswer | null;
  check: (text: string, unit: MeasureUnit) => Checked<unknown>;
  // May return a promise: taps are ignored until it settles.
  onAnswer: (typed: TypedNumber) => unknown;
  // Without it there is no "Não sei" here.
  onUnknown?: () => unknown;
}) {
  const armed = useArmed();
  const known = before?.known ? before : null;
  const [text, setText] = useState(known?.text ?? "");
  const [unit, setUnit] = useState(
    known && units.includes(known.unit) ? known.unit : units[0],
  );
  const [guess, setGuess] = useState(known?.guess ?? false);
  const [error, setError] = useState<string>();

  function answer() {
    const checked = check(text, unit);
    if (checked.ok) return onAnswer({ text: text.trim(), unit, guess });
    setError(checked.message);
  }

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        answer();
      }}
      className="flex flex-col gap-4"
    >
      <Field
        label={label}
        hint={hint}
        name="number"
        inputMode="decimal"
        autoComplete="off"
        autoFocus
        maxLength={MAX_TYPED}
        value={text}
        onChange={(value) => {
          setText(value);
          setError(undefined);
        }}
        error={error}
      />
      <Understood text={understood(text, percent ? "%" : unit)} />
      <fieldset disabled={!armed} className="flex min-w-0 flex-col gap-4">
        {units.length > 1 && (
          <ChoiceList
            label="Medida"
            name="unit"
            options={units.map((one) => ({ value: one, label: one }))}
            value={unit}
            onChange={(value) => setUnit(value as MeasureUnit)}
          />
        )}
        <GuessSwitch on={guess} onChange={setGuess} />
        <Button onClick={answer}>Continuar</Button>
        {onUnknown && (
          <Button variant="secondary" onClick={onUnknown}>
            Não sei
          </Button>
        )}
      </fieldset>
    </form>
  );
}

// "Outra…": the name of a package that is not in the list.
export function PackageNameQuestion({
  before,
  check,
  onAnswer,
}: {
  before: string;
  check: (text: string) => Checked<string>;
  onAnswer: (name: string) => void;
}) {
  const [text, setText] = useState(before);
  const [error, setError] = useState<string>();

  function answer() {
    const checked = check(text);
    if (checked.ok) onAnswer(checked.value);
    else setError(checked.message);
  }

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        answer();
      }}
      className="flex flex-col gap-4"
    >
      <Field
        label="Nome da embalagem"
        name="package"
        autoComplete="off"
        autoCapitalize="sentences"
        autoFocus
        value={text}
        onChange={(value) => {
          setText(value);
          setError(undefined);
        }}
        error={error}
      />
      <Button onClick={answer}>Continuar</Button>
    </form>
  );
}
