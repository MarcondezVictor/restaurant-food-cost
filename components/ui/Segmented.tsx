// Two to four short options joined in one control, to sit beside a field
// ("kg | g"). Native radio inputs, like ChoiceList.
import type { Choice } from "./ChoiceList.tsx";

export function Segmented({
  label,
  name,
  options,
  value,
  onChange,
  disabled,
}: {
  // Read by screen readers; the options speak for themselves on the screen.
  label: string;
  name: string;
  options: readonly Choice[];
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  return (
    <fieldset disabled={disabled} className="min-w-0 shrink-0">
      <legend className="sr-only">{label}</legend>
      <div className="flex overflow-hidden rounded-control border border-control">
        {options.map((option) => (
          <label
            key={option.value}
            className="relative inline-flex min-h-12.5 min-w-12 cursor-pointer items-center justify-center px-3 text-body text-fg has-[:checked]:bg-fg has-[:checked]:font-semibold has-[:checked]:text-bg has-[:focus-visible]:outline-2 has-[:focus-visible]:-outline-offset-4 has-[:focus-visible]:outline-control"
          >
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={option.value === value}
              onChange={() => onChange(option.value)}
              // Covers the whole option, invisible, as in ChoiceList.
              className="absolute inset-0 m-0 cursor-pointer opacity-0"
            />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
