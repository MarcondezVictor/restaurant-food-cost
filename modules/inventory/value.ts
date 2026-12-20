// What a closed count is worth, in kitchen language: the sentences of the
// total and of each item, and where each answer is given. The numbers come
// from the database (README, section 5). Pure: only relative imports, so
// `node --test` loads it.
import { compare, toFraction } from "../items/fraction.ts";
import { GROUPS } from "../items/summary.ts";
import { formatAmount, lowerFirst } from "../items/text.ts";
import type { BaseUnit, ItemGroup } from "../items/types.ts";
import { ZERO } from "../purchases/rules.ts";
import { costPhrase, formatMoney } from "../purchases/text.ts";
import { recipeGap } from "../recipes/text.ts";
import { itemsCount } from "./text.ts";
import type {
  CostChanges,
  GroupValue,
  ItemChange,
  ItemValue,
  StockTotal,
  ValueReason,
  ValueWhy,
} from "./types.ts";

const isZero = (value: string) => compare(toFraction(value)!, ZERO) === 0;

// ---------------------------------------------------------------------------
// The total
// ---------------------------------------------------------------------------

// What is out of the total, with what the rest adds up to: one sentence, also
// when something was not counted and something else has no value.
export function partialPhrase({
  notCounted,
  noValue,
  known,
  estimated,
}: Pick<StockTotal, "notCounted" | "noValue" | "known" | "estimated">): string {
  const counted =
    notCounted > 0 &&
    `${itemsCount(notCounted)} ${notCounted === 1 ? "não foi contado" : "não foram contados"}`;
  const worth =
    noValue > 0 &&
    `${counted ? noValue : itemsCount(noValue)} ainda ${noValue === 1 ? "está" : "estão"} sem valor`;
  const out = [counted, worth].filter(Boolean).join(" e ");
  if (isZero(known)) return `${out}.`;
  const without = notCounted + noValue === 1 ? "Sem ele" : "Sem eles";
  return `${out}. ${without}, o estoque soma ${formatMoney(known)}${estimated > 0 ? ", uma parte estimada" : ""}.`;
}

// After "Estimado: ".
export const estimatedPhrase = (estimated: number) =>
  estimated === 1
    ? "o valor de 1 insumo não é certo. Veja por insumo o motivo."
    : `o valor de ${estimated} insumos não é certo. Veja por insumo o motivo.`;

const ORDER: readonly (ItemGroup | null)[] = [
  "food",
  "beverage",
  "other",
  null,
];

export const inOrder = (groups: readonly GroupValue[]) =>
  [...groups].sort((a, b) => ORDER.indexOf(a.group) - ORDER.indexOf(b.group));

export const groupName = (group: ItemGroup | null): string =>
  group === null
    ? "Sem grupo"
    : group === "other"
      ? "Outros"
      : GROUPS[group].label;

// ---------------------------------------------------------------------------
// What changed after it closed
// ---------------------------------------------------------------------------

// `count`: "esta contagem", "a contagem de 31/10".
export const changedPhrase = (changed: number, count = "esta contagem") =>
  `O custo de ${itemsCount(changed)} mudou depois que ${count} fechou.`;

const sameMoney = (one: string, other: string) =>
  formatMoney(one) === formatMoney(other);

// After a correction or an update: what it was worth when it closed. null: the
// same as now.
export function closingPhrase({
  value,
  known,
  closing,
}: Pick<StockTotal, "value" | "known" | "closing">): string | null {
  if (!closing) return null;
  if (closing.value !== null)
    return value !== null && sameMoney(value, closing.value)
      ? null
      : `Quando fechou: ${formatMoney(closing.value)}.`;
  return value === null && sameMoney(known, closing.known)
    ? null
    : `Quando fechou, o que dava para somar era ${formatMoney(closing.known)}.`;
}

// What the update does to the total. With something out of it before or after,
// only what could be added up is compared, and it says so.
export function updatePhrase(
  now: Pick<StockTotal, "value" | "known">,
  next: CostChanges["total"],
): string {
  if (now.value !== null && next.value !== null)
    return sameMoney(now.value, next.value)
      ? `O estoque continua em ${formatMoney(now.value)}.`
      : `O estoque vai de ${formatMoney(now.value)} para ${formatMoney(next.value)}.`;
  if (sameMoney(now.known, next.known))
    return `O que dá para somar continua em ${formatMoney(now.known)}.`;
  return `O que dá para somar vai de ${formatMoney(now.known)} para ${formatMoney(next.known)}.`;
}

// What is stored after the update.
export function updatedMessage({
  value,
  known,
}: Pick<StockTotal, "value" | "known">): string {
  return value === null
    ? `Valor atualizado. O que dá para somar é ${formatMoney(known)}.`
    : `Valor atualizado. O estoque vale ${formatMoney(value)}.`;
}

const costOf = (cost: string, unit: BaseUnit) =>
  costPhrase(toFraction(cost)!, unit);

// One item in the list, next to the cost that is still stored.
export function changePhrase(
  { unitCost }: Pick<ItemValue, "unitCost">,
  next: Pick<ItemChange, "unitCost" | "status">,
  unit: BaseUnit,
): string {
  if (next.unitCost === null)
    return "Mudou depois que fechou: hoje não dá para saber o custo.";
  const cost = costOf(next.unitCost, unit);
  if (unitCost === null) return `Já dá para saber o custo: ${cost}.`;
  return cost === costOf(unitCost, unit)
    ? `Mudou depois que fechou: o custo agora é ${next.status === "simulated" ? "estimado" : "certo"}.`
    : `Mudou depois que fechou: agora ${cost}.`;
}

// A preparation whose recipe is another one now.
export function recipePhrase(
  { unitCost }: Pick<ItemValue, "unitCost">,
  today: NonNullable<ItemChange["today"]>,
  unit: BaseUnit,
): string {
  const cost = costOf(today.unitCost, unit);
  return unitCost !== null && cost === costOf(unitCost, unit)
    ? `Hoje daria o mesmo, ${cost}, ${today.status === "simulated" ? "mas estimado" : "e sem estimativa"}.`
    : `Hoje daria ${cost}.`;
}

// ---------------------------------------------------------------------------
// By item
// ---------------------------------------------------------------------------

export const ranOut = ({ quantity }: Pick<ItemValue, "quantity">) =>
  quantity !== null && isZero(quantity);

// Worth something, or nobody knows, and in no group: food and beverage are
// uncertain because of it.
export const needsGroup = ({ group, value }: ItemValue) =>
  group === null && (value === null || !isZero(value));

// With no value first, then the estimates, then the rest. In each one, from
// the most expensive to the cheapest.
export function byWeight<T extends ItemValue>(values: readonly T[]): T[] {
  const level = (one: T) =>
    one.value === null
      ? 0
      : one.status === "simulated" || needsGroup(one)
        ? 1
        : 2;
  return [...values].sort(
    (a, b) =>
      level(a) - level(b) ||
      compare(toFraction(b.value ?? "0")!, toFraction(a.value ?? "0")!),
  );
}

// "42 kg × R$ 62,00 por quilo", "Acabou". null: not counted, or in a package
// of unknown size.
export function valueLine(
  { quantity, unitCost }: Pick<ItemValue, "quantity" | "unitCost">,
  unit: BaseUnit,
): string | null {
  if (quantity === null) return null;
  if (isZero(quantity)) return "Acabou";
  const amount = formatAmount(toFraction(quantity)!, unit);
  return unitCost === null
    ? amount
    : `${amount} × ${costPhrase(toFraction(unitCost)!, unit)}`;
}

// Why it has no value or is an estimate, and what a tap does about it. A
// guessed size never says "responder": the quantity was stored with it, so a
// new answer does not change it. Counting again does.
export function whyPhrase(
  { itemId, status }: Pick<ItemValue, "itemId" | "status">,
  why: ValueWhy,
): string {
  const { reason, ofCount, item, size } = why;
  const isOther = item.id !== itemId;
  const of = isOther ? ` de “${item.name}”` : "";
  const answer = "Toque para responder.";
  const say = (): [sentence: string, tap: string] => {
    switch (reason) {
      case "not_counted":
        return ["Não foi contado.", "Toque para contar."];
      case "count_size":
        return ["Falta o tamanho da embalagem contada.", answer];
      case "purchase_size":
        return [
          size
            ? `${size.replace(/\.$/, "")}${of}.`
            : `Falta a medida de uma compra${of}.`,
          answer,
        ];
      case "in_doubt":
        return [`Uma compra${of} tem uma dúvida sem resposta.`, answer];
      case "no_purchase":
        return [`Falta uma nota${of}.`, "Toque para lançar."];
      case "no_recipe":
        return [`Falta a receita${of}.`, answer];
      case "no_yield":
        return [`Falta dizer quanto rende a receita${of}.`, answer];
      case "yield_size":
        return [
          `Falta o tamanho da embalagem em que a receita${of} rende.`,
          "Toque para ver.",
        ];
      case "recipe_quantity":
        return [
          `Falta dizer quanto vai de um ingrediente na receita${of}.`,
          "Toque para ver.",
        ];
      case "loss":
        return [`Falta saber quanto${of} vai para o lixo.`, answer];
      case "more_than_bought":
        return [
          `Tem mais${of} do que entrou. Falta lançar uma nota?`,
          "Toque para lançar.",
        ];
      case "later_price":
        return [
          `Falta uma nota antiga${of}. Usei o preço da primeira compra depois.`,
          "Toque para lançar.",
        ];
      case "guess":
        return ofCount
          ? [
              "A quantidade contada é um chute.",
              "Toque para corrigir a contagem.",
            ]
          : [
              item.kind === "prepared"
                ? `A receita${of} usa um chute.`
                : `O custo${of} usa um chute.`,
              "Toque para ver.",
            ];
    }
  };
  const [sentence, tap] = say();
  return `${status === "simulated" ? `Estimado: ${lowerFirst(sentence)}` : sentence} ${tap}`;
}

// Where the answer is given. `step`: the question of the item about a purchase
// with no size. `invoice`: the one in doubt, inside Compras.
export function pathOf(
  base: string,
  reason: ValueReason,
  itemId: string,
  { step, invoice }: { step: string | null; invoice: string | null },
): string {
  const item = `${base}/insumos/${itemId}`;
  switch (reason) {
    case "purchase_size":
      return step ? `${item}?passo=${step}` : item;
    case "in_doubt":
      return invoice ? `${base}/compras/${invoice}` : item;
    case "no_purchase":
    case "more_than_bought":
    case "later_price":
      return `${base}/compras/lancar`;
    case "no_recipe":
      return item + recipeGap(null)!.path;
    case "no_yield":
      return item + recipeGap({ hasYield: false })!.path;
    case "loss":
      return `${item}?passo=perda`;
    default:
      // The screen of the item says what is missing, or what is a guess.
      return item;
  }
}
