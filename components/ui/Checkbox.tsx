// One yes-or-no note, off at the start. Native checkbox: the whole line is
// the target.
export function Checkbox({
  label,
  checked,
  onChange,
  disabled,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label className="group relative inline-flex min-h-tap cursor-pointer items-center gap-3 self-start rounded-control pr-2 text-body text-fg has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand">
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        // Covers the whole line, invisible, as in ChoiceList.
        className="absolute inset-0 m-0 cursor-pointer opacity-0"
      />
      <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-control border-2 border-control group-has-[:checked]:border-fg group-has-[:checked]:bg-fg">
        <svg
          viewBox="0 0 24 24"
          width="20"
          height="20"
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className="hidden text-bg group-has-[:checked]:block"
        >
          <path d="m5 13 4.5 4.5L19 7" />
        </svg>
      </span>
      {label}
    </label>
  );
}
