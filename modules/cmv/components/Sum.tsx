// The sum of the food cost, one number on each line with what it is.
import { StatusBadge } from "@/components/ui/StatusBadge";
import { signedMoney } from "@/modules/inventory/usage";
import { isNone, KIND_TEXT, transferLine, type View } from "../text.ts";
import type { GroupCost } from "../types.ts";

type Line = {
  sign: "" | "+" | "−" | "=";
  label: string;
  line: string;
  value: string | null;
};

export function Sum({
  cost,
  view,
  from,
  to,
}: {
  cost: GroupCost;
  view: View;
  from: string;
  to: string;
}) {
  const crossed = transferLine(view, cost.transfer);
  const isUnsure =
    cost.consumedStatus === "simulated" || cost.consumedStatus === "missing";
  const stock: Line[] = [
    {
      sign: "",
      label: `Stock on ${from}`,
      line: "What was counted that day.",
      value: cost.opening,
    },
    {
      sign: "+",
      label: "Purchases",
      line: "With freight and taxes.",
      value: cost.bought,
    },
    {
      sign: "−",
      label: `Stock on ${to}`,
      line: "What was counted that day.",
      value: cost.closing,
    },
  ];
  const notSold: Line[] = [
    {
      sign: "−",
      label: KIND_TEXT.staff_meal.label,
      line: "What the team ate and drank.",
      value: cost.staff,
    },
    {
      sign: "−",
      label: KIND_TEXT.courtesy.label,
      line: "What a guest had for free.",
      value: cost.courtesy,
    },
    ...(crossed
      ? [
          {
            sign: crossed.isIn ? ("+" as const) : ("−" as const),
            label: crossed.label,
            line: "A transfer between kitchen and bar.",
            value: crossed.value,
          },
        ]
      : []),
  ];
  return (
    <ul
      aria-label="The numbers"
      className="flex flex-col divide-y divide-border rounded-card border border-border bg-surface"
    >
      {stock.map((one) => (
        <SumLine key={one.label} {...one} />
      ))}
      <SumLine
        sign="="
        label="Used"
        line="Sold or not."
        value={cost.consumed}
        isResult
        end={isUnsure && <StatusBadge status={cost.consumedStatus} />}
      />
      {notSold.map((one) => (
        <SumLine key={one.label} {...one} />
      ))}
    </ul>
  );
}

function SumLine({
  sign,
  label,
  line,
  value,
  isResult = false,
  end,
}: Line & { isResult?: boolean; end?: React.ReactNode }) {
  return (
    <li className="flex min-h-tap items-center justify-between gap-3 px-4 py-1.5">
      <div className="flex min-w-0 flex-col">
        <span className={isResult ? "font-semibold" : undefined}>{label}</span>
        <span className="text-caption text-muted">{line}</span>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1">
        {value === null ? (
          <span className="text-muted">No value</span>
        ) : (
          <span className={isResult ? "font-semibold" : undefined}>
            {sign && !isNone(value) && `${sign} `}
            {signedMoney(value)}
          </span>
        )}
        {end}
      </div>
    </li>
  );
}
