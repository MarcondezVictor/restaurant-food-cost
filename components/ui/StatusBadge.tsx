// Shows a data status in kitchen language (Real, Informado, Estimado,
// Falta): a dot and the word. The word carries the meaning, the color only
// helps (never color alone). Its colors are tested for contrast in
// tests/design-tokens.test.mjs.
import { STATUS_CLASSES, STATUS_LABELS, type DataStatus } from "./rules.ts";

export function StatusBadge({ status }: { status: DataStatus }) {
  const { text, dot } = STATUS_CLASSES[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 text-label font-semibold ${text}`}
    >
      <span aria-hidden="true" className={`size-2 rounded-full ${dot}`} />
      {STATUS_LABELS[status]}
    </span>
  );
}
