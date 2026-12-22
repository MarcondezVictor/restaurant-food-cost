// A labelled input with its error under it. The error says what to do, in
// Portuguese, never an error code (AGENTS.md section 9.5).
// Uncontrolled (defaultValue) or controlled (value + onChange): a form that
// must keep what is typed while it sends uses the controlled mode.
import { useId } from "react";

type FieldProps = {
  label: string;
  // The question on the screen already says it: only for screen readers.
  hideLabel?: boolean;
  name: string;
  // Sentence under the label that helps fill the field.
  hint?: string;
  // What to do to fix it. The field turns red while it is set.
  error?: string;
  type?: "text" | "email" | "tel" | "search" | "password" | "date";
  inputMode?: "text" | "email" | "tel" | "numeric" | "decimal" | "search";
  // "code": big, centered and spaced, for a 6-digit code.
  display?: "normal" | "code";
  // A picture inside the field, at the left.
  icon?: React.ReactNode;
  // At the right of the field: the unit.
  beside?: React.ReactNode;
  defaultValue?: string;
  value?: string;
  onChange?: (value: string) => void;
  placeholder?: string;
  autoComplete?: string;
  autoCapitalize?: "none" | "sentences" | "words" | "characters";
  autoFocus?: boolean;
  pattern?: string;
  required?: boolean;
  maxLength?: number;
  // The last day a date can be.
  max?: string;
  disabled?: boolean;
};

export function Field({
  label,
  hideLabel = false,
  name,
  hint,
  error,
  type = "text",
  display = "normal",
  icon,
  beside,
  onChange,
  ...input
}: FieldProps) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(" ") || undefined;

  return (
    <div className="flex flex-col gap-2">
      <label
        htmlFor={id}
        className={hideLabel ? "sr-only" : "text-label font-semibold"}
      >
        {label}
      </label>
      {hint && (
        <p
          id={hintId}
          className={`${hideLabel ? "mb-2 text-body" : "text-caption"} text-muted`}
        >
          {hint}
        </p>
      )}
      <div className="relative flex items-center gap-2.5">
        {icon && (
          <span className="pointer-events-none absolute left-3 text-muted">
            {icon}
          </span>
        )}
        <input
          id={id}
          name={name}
          type={type}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          onChange={
            onChange ? (event) => onChange(event.target.value) : undefined
          }
          className={`min-h-13 w-full min-w-0 rounded-control border bg-surface text-fg placeholder:text-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:opacity-60 ${
            display === "code"
              ? "text-center text-section tracking-[0.4em]"
              : "text-body"
          } ${icon ? "pr-3 pl-11" : "px-3"} ${error ? "border-missing" : "border-control"}`}
          {...input}
        />
        {beside}
      </div>
      {error && (
        <p id={errorId} role="alert" className="text-body text-missing">
          {error}
        </p>
      )}
    </div>
  );
}
