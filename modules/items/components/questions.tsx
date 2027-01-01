"use client";

// The kinds of question the wizard asks: pick one option, type a number,
// type a package name. Each one is mounted again for every step.
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { BottomBar } from "@/components/ui/BottomBar";
import { Checkbox } from "@/components/ui/Checkbox";
import { Field } from "@/components/ui/Field";
import { Segmented } from "@/components/ui/Segmented";
import { NOT_SURE } from "../summary.ts";
import { understood } from "../text.ts";
import type { MeasureUnit } from "../types.ts";
import { MAX_TYPED, type Checked, type NumberAnswer } from "../wizard.ts";
import { useMessage } from "./Frame.tsx";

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

export type Option = {
  label: string;
  picked: boolean;
  pick: () => void;
  // Under the label: "12 trays".
  line?: string | null;
  // Shown, but it cannot be picked. `line` says why.
  off?: boolean;
};

// One tap answers. The option answered before is light on dark, like a chip.
export function OptionButtons({ options }: { options: readonly Option[] }) {
  const armed = useArmed();
  const message = useMessage();
  return (
    <div className="flex flex-col gap-3">
      {options.map((option) => (
        <button
          key={option.label}
          type="button"
          aria-pressed={option.picked}
          data-off={option.off || undefined}
          aria-disabled={!armed || option.off || undefined}
          onClick={() => {
            if (armed && !option.off) option.pick();
          }}
          className="flex min-h-13 w-full flex-col justify-center rounded-control border border-control px-4 py-2 text-left text-body break-words text-fg data-off:border-border data-off:text-muted aria-pressed:border-fg aria-pressed:bg-fg aria-pressed:font-semibold aria-pressed:text-bg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        >
          {option.label}
          {option.line && (
            <span
              className={`text-caption ${option.picked ? "font-normal" : "text-muted"}`}
            >
              {option.line}
            </span>
          )}
        </button>
      ))}
      {message}
    </div>
  );
}

// A question that is typed: its fields, and the buttons at the bottom of the
// screen. `more` comes after the main one.
export function TypedQuestion({
  onAnswer,
  label = "Continue",
  disabled,
  more,
  children,
}: {
  onAnswer: () => unknown;
  label?: string;
  disabled?: boolean;
  more?: React.ReactNode;
  children: React.ReactNode;
}) {
  const message = useMessage();
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void onAnswer();
      }}
      className="flex flex-1 flex-col gap-4"
    >
      {children}
      <BottomBar>
        {message}
        <Button onClick={onAnswer} disabled={disabled}>
          {label}
        </Button>
        {more}
      </BottomBar>
    </form>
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
// "Not sure", mark a guess or change the unit without the person noticing.
export function NumberQuestion({
  label,
  hint,
  units,
  percent = false,
  before,
  check,
  save,
  read = understood,
  onAnswer,
  onUnknown,
  children,
}: {
  label: string;
  hint: string;
  // May change while the question is open: the first one takes over when the
  // one that was picked is gone.
  units: readonly MeasureUnit[];
  // A percentage: no unit to pick.
  percent?: boolean;
  // The answer given before, if any.
  before: NumberAnswer | null;
  check: (text: string, unit: MeasureUnit) => Checked<unknown>;
  // What the main button says, when it is not "Continue".
  save?: string;
  // What the app understood, when it is more than the number.
  read?: (text: string, unit: MeasureUnit | "%") => string;
  // May return a promise: taps are ignored until it settles.
  onAnswer: (typed: TypedNumber) => unknown;
  // Without it there is no "Not sure" here.
  onUnknown?: () => unknown;
  // One more thing to say about this number.
  children?: React.ReactNode;
}) {
  const armed = useArmed();
  const known = before?.known ? before : null;
  const [text, setText] = useState(known?.text ?? "");
  const [picked, setUnit] = useState(known?.unit ?? units[0]);
  const unit = units.includes(picked) ? picked : units[0];
  const [guess, setGuess] = useState(known?.guess ?? false);
  const [error, setError] = useState<string>();

  function answer() {
    const checked = check(text, unit);
    if (checked.ok) return onAnswer({ text: text.trim(), unit, guess });
    setError(checked.message);
  }

  return (
    <TypedQuestion
      onAnswer={answer}
      label={save}
      disabled={!armed}
      more={
        onUnknown && (
          <Button variant="secondary" disabled={!armed} onClick={onUnknown}>
            {NOT_SURE}
          </Button>
        )
      }
    >
      <Field
        label={label}
        hideLabel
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
        beside={
          units.length > 1 ? (
            <Segmented
              label="Measure"
              name="unit"
              options={units.map((one) => ({ value: one, label: one }))}
              value={unit}
              onChange={(value) => setUnit(value as MeasureUnit)}
              disabled={!armed}
            />
          ) : (
            percent && <span aria-hidden>%</span>
          )
        }
      />
      <Understood text={read(text, percent ? "%" : unit)} />
      {/* Off at the start: the question says where to look. */}
      <Checkbox
        label="It is a guess"
        checked={guess}
        onChange={setGuess}
        disabled={!armed}
      />
      {children}
    </TypedQuestion>
  );
}

// The name of a package: one that is not in the list ("Other…"), or one that
// the app could not name (`hint` says why).
export function PackageNameQuestion({
  before = "",
  hint,
  check,
  onAnswer,
}: {
  before?: string;
  hint?: string;
  check: (text: string) => Checked<string>;
  // May return a promise: taps are ignored until it settles.
  onAnswer: (name: string) => unknown;
}) {
  const [text, setText] = useState(before);
  const [error, setError] = useState<string>();

  function answer() {
    const checked = check(text);
    if (checked.ok) return onAnswer(checked.value);
    setError(checked.message);
  }

  return (
    <TypedQuestion onAnswer={answer}>
      {hint && <p className="text-muted">{hint}</p>}
      <Field
        label="Package name"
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
    </TypedQuestion>
  );
}
