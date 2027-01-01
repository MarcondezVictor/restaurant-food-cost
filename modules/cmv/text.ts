// The food cost in kitchen language: the sentences of each number, of what is
// missing, and of what was entered. The numbers come from the database (README,
// section 4). Pure: only relative imports, so `node --test` loads it.
import { compare, toDecimal, toFraction } from "../items/fraction.ts";
import { formatAmount, lowerFirst } from "../items/text.ts";
import { itemsCount } from "../inventory/text.ts";
import { signedMoney } from "../inventory/usage.ts";
import { whyPhrase } from "../inventory/value.ts";
import { ZERO } from "../purchases/rules.ts";
import { formatDay, formatMoney, listOf } from "../purchases/text.ts";
import { isTransfer, sourceOf } from "./entry.ts";
import { beverageOf, dayAfter, type PercentGap } from "./rules.ts";
import type {
  CostGroup,
  CostItem,
  Crossing,
  FoodCost,
  GroupCost,
  NewOutflow,
  Outflow,
  OutflowKind,
  Period,
  Reasons,
  Sales,
  Side,
} from "./types.ts";

export type View = "total" | CostGroup;

const sign = (value: string) => compare(toFraction(value)!, ZERO);
export const isNone = (value: string) => sign(value) === 0;

// ---------------------------------------------------------------------------
// What is entered
// ---------------------------------------------------------------------------

export const KIND_TEXT: Record<OutflowKind, { label: string; line: string }> = {
  staff_meal: {
    label: "Comida da equipe",
    line: "O que a equipe comeu e bebeu: cozinha, salão, gerentes e músicos.",
  },
  courtesy: {
    label: "Cortesia",
    line: "O que o cliente comeu ou bebeu de graça.",
  },
  to_bar: {
    label: "Da cozinha para o bar",
    line: "Comida que foi para a bebida, como limão no suco.",
  },
  to_kitchen: {
    label: "Do bar para a cozinha",
    line: "Bebida que foi para a comida, como vinho no molho.",
  },
};

export const OUTFLOWS = "Comida da equipe, cortesia e trocas";
export const NOT_WASTE = "O que estragou não entra aqui.";
export const AT_COST = "Quanto custou para a casa, não o preço do cardápio.";

const WHERE: Partial<Record<OutflowKind, string>> = {
  to_bar: "foi para o bar",
  to_kitchen: "foi para a cozinha",
};

export const amountQuestion = (kind: OutflowKind, name: string) =>
  `Quanto de ${lowerFirst(name)} ${WHERE[kind] ?? "saiu do estoque"}?`;

export const costQuestion = (kind: OutflowKind, group: CostGroup | null) =>
  isTransfer(kind)
    ? `Quanto custou o que ${WHERE[kind]}?`
    : `Quanto custou a ${group === "beverage" ? "bebida" : "comida"}?`;

// "12 unidades de Ovo", "Bebida", "Só o valor".
export function outflowLine({ item, from, kind }: Outflow): string {
  if (item)
    return `${formatAmount(toFraction(item.quantity)!, item.unit)} de ${lowerFirst(item.name)}`;
  if (isTransfer(kind)) return "Só o valor";
  return from === "beverage" ? "Bebida" : "Comida";
}

// After saving. `name`: of the ingredient.
export function enteredMessage(one: NewOutflow, name: string | null): string {
  const what =
    "value" in one
      ? formatMoney(one.value)
      : `${formatAmount(toFraction(one.quantity)!, one.unit)} de ${lowerFirst(name!)}`;
  return `Lançado: ${lowerFirst(KIND_TEXT[one.kind].label)}, ${what}.`;
}

export const outflowsCount = (count: number) =>
  count === 1 ? "1 lançamento" : `${count} lançamentos`;

// With the period answered, a hole there would not be noticed.
export const takenOutMessage = (isConfirmed: boolean) =>
  isConfirmed
    ? "Lançamento tirado. Esse período continua como “já lançou tudo”."
    : "Lançamento tirado.";

// ---------------------------------------------------------------------------
// The number
// ---------------------------------------------------------------------------

export const VIEWS: Record<View, { label: string; what: string }> = {
  total: { label: "Total", what: "a comida e a bebida" },
  food: { label: "Comida", what: "a comida" },
  beverage: { label: "Bebida", what: "a bebida" },
};

export const soldMeaning = (view: View, from: string, to: string) =>
  `Quanto custou ${VIEWS[view].what} que saiu para venda, de ${from} a ${to}. O que estragou ou se perdeu ainda está aqui dentro.`;

// "Falta o valor de 2 insumos. Sem eles, o que saiu do estoque soma R$ 807,34."
export function missingPhrase({
  consumed,
  known,
  noValue,
}: Pick<GroupCost, "consumed" | "known" | "noValue">): string {
  if (consumed !== null || noValue === 0)
    return "Falta o custo de um insumo que você lançou.";
  const said = `Falta o valor de ${itemsCount(noValue)}.`;
  return isNone(known)
    ? said
    : `${said} Sem ${noValue === 1 ? "ele" : "eles"}, o que saiu do estoque soma ${signedMoney(known)}.`;
}

// What crossed is of both groups.
export const isOf = (
  view: View,
  { kind, from }: Pick<Outflow, "kind" | "from">,
) => view === "total" || isTransfer(kind) || from === view;

// More went out without a sale than what left the stock.
export const isTooMuch = (
  cost: Pick<FoodCost, "total" | "groups" | "outflows">,
  view: View,
): boolean => {
  const one = view === "total" ? cost.total : cost.groups[view];
  return (
    (one?.sold != null && sign(one.sold) < 0) ||
    cost.outflows.some((other) => other.isTooMuch && isOf(view, other))
  );
};

// After "Estimado: ". What a person can do now comes first. On the food cost
// screen each one is asked below the number; elsewhere (`isBelow` false) the
// sentence ends without pointing there.
export function soldReason(cost: Reasons, view: View, isBelow = true): string {
  const below = (where: string) => (isBelow ? ` ${where}` : "");
  if (isTooMuch(cost, view))
    return "saiu mais sem venda do que o estoque perdeu. Confira os lançamentos.";
  if (view !== "total" && cost.crossings.some((one) => one.isCertain))
    return `falta lançar uma troca entre a cozinha e o bar.${below("Veja abaixo.")}`;
  if (!cost.isConfirmed)
    return `falta dizer se tudo foi lançado.${below("Responda abaixo.")}`;
  const open = cost.items.filter(({ gap }) => gap.kind === "no_group").length;
  if (open > 0)
    return `falta dizer se ${itemsCount(open)} ${open === 1 ? "é" : "são"} comida ou bebida.${below("Veja abaixo.")}`;
  const one = view === "total" ? cost.total : cost.groups[view];
  return one && one.estimated > 0
    ? `o valor de ${itemsCount(one.estimated)} não é certo.${below("Veja abaixo o motivo.")}`
    : "o custo de um insumo lançado não é certo.";
}

// ---------------------------------------------------------------------------
// The home
// ---------------------------------------------------------------------------

// With no period, what is missing and what to do.
export const noPeriodPhrase = (hasClosed: boolean) =>
  hasClosed
    ? "Feche a próxima contagem para ver o custo. Ele aparece entre duas contagens fechadas."
    : "Conte o estoque para começar. O custo aparece entre duas contagens fechadas.";

export const GROUP_LABEL: Record<CostGroup | "none", string> = {
  food: "Comida",
  beverage: "Bebida",
  none: "Sem grupo",
};

// The lines of the card, by the group of what was sold. null: the total is
// the only one, so the card already says it. What has no group shows only
// when something of it was sold: an item with none left is not news.
export function groupLines(
  cost: Pick<FoodCost, "groups" | "noGroup">,
): { key: string; label: string; cost: GroupCost }[] | null {
  const { noGroup } = cost;
  const lines = [
    ...(["food", "beverage"] as const).flatMap((group) => {
      const one = cost.groups[group];
      return one ? { key: group, label: GROUP_LABEL[group], cost: one } : [];
    }),
    ...(noGroup && !(noGroup.sold !== null && isNone(noGroup.sold))
      ? [{ key: "none", label: GROUP_LABEL.none, cost: noGroup }]
      : []),
  ];
  return lines.length > 1 ? lines : null;
}

export const topMeaning = (from: string, to: string) =>
  `Quanto saiu do estoque de ${from} a ${to}, em dinheiro: os insumos que mais pesaram. A comida da equipe e as cortesias ainda estão aqui dentro.`;

// Under the table: what has no value could be the biggest one.
export const noValueLine = (count: number) =>
  count === 1
    ? "1 insumo sem valor ficou de fora. Toque para ver."
    : `${count} insumos sem valor ficaram de fora. Toque para ver.`;

// What moved between the two groups, in one of them. null: nothing.
export function transferLine(
  view: View,
  transfer: string | null,
): { label: string; isIn: boolean; value: string | null } | null {
  if (view === "total" || (transfer !== null && isNone(transfer))) return null;
  if (transfer === null)
    return {
      label: "Trocas entre cozinha e bar",
      isIn: true,
      value: null,
    };
  const isIn = sign(transfer) > 0;
  const other = view === "food" ? "bar" : "cozinha";
  return {
    label: isIn
      ? `Veio ${other === "bar" ? "do bar" : "da cozinha"}`
      : `Foi para ${other === "bar" ? "o bar" : "a cozinha"}`,
    isIn,
    value: isIn ? transfer : transfer.replace("-", ""),
  };
}

export const notItemsPhrase = (value: string): string | null =>
  sign(value) > 0
    ? `${formatMoney(value)} em compras que não são insumos ficaram de fora.`
    : null;

export const NOT_THE_LIST =
  "Pode não bater com a soma de “O que saiu do estoque”: aqui conta também o dinheiro do que a casa fez e ainda está guardado, e uma nota que entrou depois da contagem.";

// ---------------------------------------------------------------------------
// What is missing or uncertain
// ---------------------------------------------------------------------------

export const dayOfSide = (period: Period, side: Side) =>
  side === "opening" ? period.opening : period.closing;

// "Tinha" on the first day, "ficou" on the last one.
export const NO_LINE: Record<
  Side,
  { step: string; ask: string; yes: string; no: string; why: string }
> = {
  opening: {
    step: "tinha",
    ask: "Tinha",
    yes: "Tinha",
    no: "Não tinha",
    why: "foi cadastrado depois dela, ou estava fora da lista",
  },
  closing: {
    step: "ficou",
    ask: "Ficou",
    yes: "Ficou",
    no: "Não ficou",
    why: "saiu da lista antes dela",
  },
};

export function gapPhrase(
  { itemId, isMissing, gap }: CostItem,
  period: Period,
  today: string,
): string {
  switch (gap.kind) {
    case "no_line": {
      const day = formatDay(dayOfSide(period, gap.side), today);
      return `Não estava na contagem de ${day}. Toque para dizer se ${gap.side === "opening" ? "tinha" : "ficou"}.`;
    }
    case "count": {
      const day = formatDay(dayOfSide(period, gap.side), today);
      return gap.isSize
        ? `Falta o tamanho da embalagem contada em ${day}. Toque para responder.`
        : `Não foi contado em ${day}. Toque para contar.`;
    }
    case "no_group":
      return "Falta dizer se é comida ou bebida. Toque para responder.";
    case "why":
      return gap.why
        ? whyPhrase(
            { itemId, status: isMissing ? "missing" : "simulated" },
            gap.why,
          )
        : "Falta o custo. Toque para ver.";
  }
}

// ---------------------------------------------------------------------------
// A transfer that was not entered
// ---------------------------------------------------------------------------

const IS: Record<CostGroup, string> = { food: "comida", beverage: "bebida" };

// "Suco de limão é bebida e leva Limão, que é comida."
export function crossingPhrase({ name, into, kind }: Crossing): string {
  const from = sourceOf(kind)!;
  const to = from === "food" ? "beverage" : "food";
  const many = into.length > 1;
  return `${listOf(into)} ${many ? "são" : "é"} ${IS[to]} e ${many ? "levam" : "leva"} ${name}, que é ${IS[from]}.`;
}

// Nobody knows if some was made in the period.
export const maybePhrase = (one: Crossing) =>
  `${crossingPhrase(one)} Se foi feito neste período, lance o que ${WHERE[one.kind]}.`;

// ---------------------------------------------------------------------------
// The sales, and the food cost as a percentage of them (issue 113)
// ---------------------------------------------------------------------------

export const CMV = "CMV";

// "28,4%": one decimal, stored in full.
export const formatPercent = (percent: string, decimals = 1) =>
  `${toDecimal(toFraction(percent)!, decimals).replace(".", ",")}%`;

// The days to add up in the POS: from the day after the opening count to the
// day of the closing count.
export const salesDays = (period: Period, today: string) =>
  `${formatDay(dayAfter(period.opening), today)} a ${formatDay(period.closing, today)}`;

export const salesQuestion = (period: Period, today: string) =>
  `Quanto a casa vendeu de ${salesDays(period, today)}?`;
export const SALES_OUT = "Sem a taxa de serviço e sem couvert.";
export const SPLIT_QUESTION = "Quer separar comida e bebida?";
export const FOOD_QUESTION = "Quanto foi de comida?";

export const restLine = (beverage: string) =>
  `Bebida: ${formatMoney(beverage)}, o resto.`;

export const aboveSalesPhrase = (percent: string) =>
  `O custo deu mais que as vendas (${formatPercent(percent, 0)}). Confira se digitou o total certo.`;

const SALES_OF: Record<View, string> = {
  total: "Vendas",
  food: "Vendas de comida",
  beverage: "Vendas de bebida",
};

// Under the percentage: what it was divided by.
export const salesMeaning = (view: View, sales: string) =>
  `${SALES_OF[view]}: ${formatMoney(sales)}.`;

// Where there is no percentage, what is missing.
export function percentGapPhrase(gap: PercentGap, view: View): string {
  switch (gap) {
    case "no_sales":
      return "Falta digitar as vendas.";
    case "not_split":
      return "Separe as vendas para ver.";
    case "no_sales_here":
      return `Não teve venda de ${view === "beverage" ? "bebida" : "comida"} no período.`;
    case "no_sold":
      return "Falta o custo do período.";
  }
}

// The row of the period that opens the sales.
export function salesLine(sales: Sales | null): string {
  if (sales === null) return "Falta digitar. Toque para digitar.";
  if (sales.food === null)
    return `${formatMoney(sales.total)}, sem separar comida e bebida.`;
  return `${formatMoney(sales.total)}: comida ${formatMoney(sales.food)} e bebida ${formatMoney(beverageOf(sales.total, sales.food))}.`;
}

// The period changed while the sales were typed: they are asked again.
export const daysChangedMessage = (period: Period, today: string) =>
  `Os dias mudaram enquanto você digitava: agora são de ${salesDays(period, today)}. Confira as vendas desses dias.`;

export const SALES_SAVED = "Vendas salvas.";
export const SALES_UNDONE = "Vendas desfeitas.";
