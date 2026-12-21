// What left the stock between two counts, in kitchen language: the order of the
// list, the sentences, the comparison with the period before and the file for
// Excel. The numbers come from the database (README, section 5). Pure: only
// relative imports, so `node --test` loads it.
import { STATUS_LABELS } from "../../components/ui/rules.ts";
import {
  compare,
  divide,
  multiply,
  toDecimal,
  toFraction,
  type Fraction,
} from "../items/fraction.ts";
import { MEASURES } from "../items/rules.ts";
import { formatAmount } from "../items/text.ts";
import type { BaseUnit } from "../items/types.ts";
import { minus, ZERO } from "../purchases/rules.ts";
import { formatMoney, fullDay } from "../purchases/text.ts";
import type { ItemUsage, StockUsage } from "./types.ts";
import { groupName } from "./value.ts";

const read = (value: string) => toFraction(value)!;
const isNegative = (value: Fraction) => compare(value, ZERO) < 0;
const isZero = (value: Fraction) => compare(value, ZERO) === 0;
const size = (value: Fraction) =>
  isNegative(value) ? minus(ZERO, value) : value;

export const TOP = 20;

// ---------------------------------------------------------------------------
// The period
// ---------------------------------------------------------------------------

export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

export const daysCount = (days: number) =>
  days === 1 ? "1 dia" : `${days} dias`;

// ---------------------------------------------------------------------------
// The list
// ---------------------------------------------------------------------------

// A bought item that ended with more than it had plus what came in: an invoice
// is missing, or a count is wrong. The number says it, and not the reason: a
// line in doubt hides it, and a late invoice solves it before the cost changes.
export const isTooMuch = ({ kind, used }: Pick<ItemUsage, "kind" | "used">) =>
  kind === "purchased" && used !== null && isNegative(read(used));

// `check`: too much, the largest first. `known`: from the most expensive to the
// cheapest. `missing`: with no quantity, or no money, by name.
export function splitUsage(items: readonly ItemUsage[]) {
  const worth = (one: ItemUsage) => read(one.value ?? "0");
  const byName = (a: ItemUsage, b: ItemUsage) =>
    a.name.localeCompare(b.name, "pt-BR");
  const check = items
    .filter(isTooMuch)
    .sort((a, b) => compare(worth(a), worth(b)) || byName(a, b));
  const rest = items.filter((one) => !isTooMuch(one));
  return {
    check,
    known: rest
      .filter((one) => one.used !== null && one.value !== null)
      .sort((a, b) => compare(worth(b), worth(a)) || byName(a, b)),
    missing: rest
      .filter((one) => one.used === null || one.value === null)
      .sort(byName),
  };
}

// ---------------------------------------------------------------------------
// One item
// ---------------------------------------------------------------------------

// "−R$ 24,00": more of a preparation than before.
export const signedMoney = (value: string) =>
  isNegative(read(value))
    ? `−${formatMoney(size(read(value)))}`
    : formatMoney(value);

// "42 kg", "6 unidades a mais do que podia ter", "2 kg a mais no estoque".
export function usedPhrase({
  kind,
  used,
  unit,
}: Pick<ItemUsage, "kind" | "used" | "unit">): string | null {
  if (used === null) return null;
  const value = read(used);
  const amount = formatAmount(size(value), unit);
  if (kind === "prepared")
    return isZero(value)
      ? "O estoque não mudou"
      : `${amount} a ${isNegative(value) ? "mais" : "menos"} no estoque`;
  if (isZero(value)) return "Não saiu nada";
  return isNegative(value) ? `${amount} a mais do que podia ter` : amount;
}

// Why there is no quantity, or no money. The days come already formatted.
export function missingPhrase(
  {
    opening,
    closing,
    used,
    why,
  }: Pick<ItemUsage, "opening" | "closing" | "used" | "why">,
  { from, to }: { from: string; to: string },
): string {
  if (used !== null) return "Falta o custo.";
  if (opening === null && closing === null)
    return `Falta a quantidade de ${from} e a de ${to}.`;
  if (opening !== null && closing !== null)
    return "Falta a medida de uma compra.";
  const day = closing === null ? to : from;
  return why?.reason === "count_size"
    ? `Falta o tamanho da embalagem contada em ${day}.`
    : `Não foi contado em ${day}.`;
}

// For one day of the period: "4,43 kg", "350 g", "1,5 unidades". Two decimals
// of the size people say are enough to compare.
function perDay(value: Fraction, days: number, unit: BaseUnit): string {
  const one = divide(value, toFraction(days)!);
  const isLarge = unit !== "un" && compare(one, MEASURES.kg.factor) >= 0;
  const step = isLarge ? toFraction(10)! : MEASURES.un.factor;
  const cut = multiply(
    read(toDecimal(divide(one, step), unit === "un" ? 1 : 0)),
    step,
  );
  return isZero(cut) && !isZero(one)
    ? unit === "un"
      ? "menos de 0,1 unidade"
      : `menos de 1 ${unit}`
    : formatAmount(cut, unit);
}

// Next to the period before. With the same number of days, the change is in the
// total, and with another number it is per day. `before`: the day the period
// before started, formatted. null: there was none. `isShort`: one line of the
// list, where the total of a longer period says little.
export function comparePhrase(
  one: Pick<ItemUsage, "kind" | "used" | "unit" | "value" | "before">,
  { days, daysBefore, before }: Period,
  isShort = false,
): string | null {
  const { used, unit, value } = one;
  if (used === null || one.before === null || daysBefore === null) return null;
  if (isTooMuch(one)) return null;
  const last = one.before;
  if (last.used === null)
    // The count that starts this period is known, so it was the other one.
    return last.reason === "purchase_size"
      ? "Sem comparação: falta o tamanho de uma compra do período antes."
      : last.reason === "count_size"
        ? `Sem comparação: falta o tamanho da embalagem contada em ${before}.`
        : `Sem comparação: não foi contado em ${before}.`;
  const when =
    days === 7 && daysBefore === 7 ? "Na semana antes" : "No período antes";
  const now = read(used);
  const was = read(last.used);
  if (one.kind === "prepared")
    return `${when}: ${lower(usedPhrase({ ...one, used: last.used })!)}.`;
  if (isNegative(was))
    return "Sem comparação: no período antes, a conta não fechou.";
  const money = last.value === null ? "" : ` (${formatMoney(last.value)})`;
  const amount = isZero(was) ? "não saiu nada" : formatAmount(was, unit);
  if (days !== daysBefore) {
    const daily = `Por dia: ${perDay(now, days, unit)} agora, ${perDay(was, daysBefore, unit)} antes.`;
    return isShort
      ? daily
      : `${when}: ${amount} em ${daysCount(daysBefore)}${money}. ${daily}`;
  }
  return `${when}: ${amount}${money}. ${changePhrase(
    minus(now, was),
    value === null || last.value === null
      ? null
      : minus(read(value), read(last.value)),
    unit,
  )}`;
}

export type Period = {
  days: number;
  daysBefore: number | null;
  before: string | null;
};

const lower = (text: string) => text[0].toLowerCase() + text.slice(1);

// "Saíram 7 kg e R$ 763,00 a mais.", "Saíram 2 kg a menos, mas custou R$ 10,00
// a mais."
function changePhrase(
  amount: Fraction,
  money: Fraction | null,
  unit: BaseUnit,
): string {
  const way = (value: Fraction) => (isNegative(value) ? "a menos" : "a mais");
  const cents = money && !isZero(read(toDecimal(money, 2))) ? money : null;
  if (isZero(amount))
    return cents
      ? `Saiu o mesmo, e custou ${formatMoney(size(cents))} ${way(cents)}.`
      : "Saiu o mesmo.";
  const much = formatAmount(size(amount), unit);
  const said = `${much.startsWith("1 ") ? "Saiu" : "Saíram"} ${much}`;
  if (!cents) return `${said} ${way(amount)}.`;
  const cost = formatMoney(size(cents));
  return isNegative(amount) === isNegative(cents)
    ? `Saíram ${much} e ${cost} ${way(amount)}.`
    : `${said} ${way(amount)}, mas custou ${cost} ${way(cents)}.`;
}

// ---------------------------------------------------------------------------
// The file for Excel
// ---------------------------------------------------------------------------

const BOM = "\uFEFF";
const UNIT = { g: "kg", ml: "L", un: "un" } as const;

// Up to 6 decimals, with a comma and no dots: Excel in Portuguese reads it as a
// number. Empty: nobody knows.
function cell(value: string | null, times = toFraction(1)!): string {
  if (value === null) return "";
  const [whole, decimals] = toDecimal(multiply(read(value), times), 6).split(
    ".",
  );
  const rest = decimals.replace(/0+$/, "");
  return rest ? `${whole},${rest}` : whole;
}

// A name that starts like a formula would run as one.
function text(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[";\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

export const usageFileName = ({ from, to }: StockUsage) =>
  `saiu-do-estoque-${from.date}-a-${to}.csv`;

// Every item, in the order of the screen.
export function usageFile(usage: StockUsage): string {
  const { from, to, before, items } = usage;
  const { check, known, missing } = splitUsage(items);
  const old = before ? ` de ${fullDay(before)} a ${fullDay(from.date)}` : "";
  const head = [
    "Insumo",
    "Grupo",
    "Unidade",
    `Tinha em ${fullDay(from.date)}`,
    "Entrou",
    `Ficou em ${fullDay(to)}`,
    "Saiu",
    "Custo médio (R$)",
    "Valor que saiu (R$)",
    "Situação",
    ...(before
      ? [`Saiu${old}`, `Valor que saiu${old} (R$)`, `Situação${old}`]
      : []),
  ].map(text);
  const thousandth = divide(toFraction(1)!, MEASURES.kg.factor);
  const rows = [...check, ...known, ...missing].map((one) => {
    const isUnit = one.unit === "un";
    const amount = (value: string | null) =>
      cell(value, isUnit ? undefined : thousandth);
    return [
      text(one.name),
      groupName(one.group),
      UNIT[one.unit],
      amount(one.opening),
      amount(one.bought),
      amount(one.closing),
      amount(one.used),
      cell(one.unitCost, isUnit ? undefined : MEASURES.kg.factor),
      cell(one.value),
      STATUS_LABELS[one.status],
      ...(before
        ? [
            amount(one.before?.used ?? null),
            cell(one.before?.value ?? null),
            STATUS_LABELS[one.before?.status ?? "missing"],
          ]
        : []),
    ];
  });
  return BOM + [head, ...rows].map((row) => `${row.join(";")}\r\n`).join("");
}
