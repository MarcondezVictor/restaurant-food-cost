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
      label: `Tinha em ${from}`,
      line: "O que foi contado nesse dia.",
      value: cost.opening,
    },
    {
      sign: "+",
      label: "Entrou",
      line: "As compras, com frete e impostos.",
      value: cost.bought,
    },
    {
      sign: "−",
      label: `Ficou em ${to}`,
      line: "O que foi contado nesse dia.",
      value: cost.closing,
    },
  ];
  const notSold: Line[] = [
    {
      sign: "−",
      label: KIND_TEXT.staff_meal.label,
      line: "O que a equipe comeu e bebeu.",
      value: cost.staff,
    },
    {
      sign: "−",
      label: KIND_TEXT.courtesy.label,
      line: "O que saiu de graça para o cliente.",
      value: cost.courtesy,
    },
    ...(crossed
      ? [
          {
            sign: crossed.isIn ? ("+" as const) : ("−" as const),
            label: crossed.label,
            line: "Troca entre a cozinha e o bar.",
            value: crossed.value,
          },
        ]
      : []),
  ];
  return (
    <ul
      aria-label="A conta"
      className="flex flex-col divide-y divide-border rounded-card border border-border bg-surface"
    >
      {stock.map((one) => (
        <SumLine key={one.label} {...one} />
      ))}
      <SumLine
        sign="="
        label="Saiu do estoque"
        line="Vendido ou não."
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
          <span className="text-muted">Sem valor</span>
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
