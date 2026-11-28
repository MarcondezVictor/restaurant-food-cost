// Shows a data status in kitchen language (Real, Informado, Estimado,
// Falta). The word carries the meaning, the color only helps (never color
// alone). Its colors are tested for contrast in tests/design-tokens.test.mjs.
import {
  STATUS_LABELS,
  STATUS_TONE_CLASSES,
  STATUS_TONES,
  type DataStatus,
} from "./rules.ts";

export function StatusBadge({ status }: { status: DataStatus }) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 text-caption font-semibold ${STATUS_TONE_CLASSES[STATUS_TONES[status]]}`}
    >
      {STATUS_LABELS[status]}
    </span>
  );
}
