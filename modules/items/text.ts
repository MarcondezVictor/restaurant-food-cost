// Names, numbers and words of the items screens. Pure: only relative
// imports, so `node --test` loads it.
import {
  compare,
  divide,
  multiply,
  toDecimal,
  toFraction,
} from "./fraction.ts";
import type { Fraction } from "./fraction.ts";
import { MEASURES } from "./rules.ts";
import type { BaseUnit, MeasureUnit } from "./types.ts";

// ---------------------------------------------------------------------------
// Names
// ---------------------------------------------------------------------------

export const MAX_ITEM_NAME = 120;
export const MAX_PACKAGE_NAME = 60;

// Every run of white space (tabs and line breaks too) becomes one space, and
// the ends are trimmed. For every name, typed or imported.
export function cleanName(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

// The same name for the person: capital letters and white space do not count.
export function isSameName(a: string, b: string): boolean {
  return cleanName(a).toLowerCase() === cleanName(b).toLowerCase();
}

// For the search: accents do not count either ("pao" finds "Pão").
export function searchKey(text: string): string {
  return cleanName(text).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

// "Pão", "Pão e Alface", "Pão, Alface e mais 3".
export function namesLine(names: readonly string[]): string {
  if (names.length <= 2) return names.join(" e ");
  return `${names[0]}, ${names[1]} e mais ${names.length - 2}`;
}

// ---------------------------------------------------------------------------
// Numbers as people type them
// ---------------------------------------------------------------------------

// "1.500" is 1500 and "1,5" is 1.5. Some phones have a dot and no comma, so
// a dot separates thousands only when groups of exactly three digits follow
// it and the number does not start with zero: "0.350" is 0.35, "1.5" is 1.5.
// Returns a plain decimal ("0.350"), or null when it is not a number.
export function parseTyped(text: string): string | null {
  const typed = text.trim();
  if (/^(\d+|[1-9]\d{0,2}(\.\d{3})+)(,\d*)?$/.test(typed)) {
    const [whole, decimals] = typed.replaceAll(".", "").split(",");
    return decimals ? `${whole}.${decimals}` : whole;
  }
  if (/^,\d+$/.test(typed)) return `0.${typed.slice(1)}`;
  if (/^\d*\.\d+$/.test(typed)) return typed.replace(/^\./, "0.");
  if (/^\d+\.$/.test(typed)) return typed.slice(0, -1);
  return null;
}

// "1.500", "0,35", "333,333333": at most 6 decimals, no zeros at the end.
export function formatNumber(value: Fraction): string {
  const [whole, decimals] = toDecimal(value, 6).split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+$)/g, ".");
  const rest = decimals.replace(/0+$/, "");
  return rest ? `${grouped},${rest}` : grouped;
}

// ---------------------------------------------------------------------------
// Amounts
// ---------------------------------------------------------------------------

const ONE: Fraction = MEASURES.un.factor;
const THOUSAND: Fraction = MEASURES.kg.factor;
const LARGE = { g: "kg", ml: "L" } as const;

// An amount in base units, in the size people say: "350 g", "5 kg",
// "1 unidade", "360 unidades".
export function formatAmount(value: Fraction, unit: BaseUnit): string {
  if (unit === "un") {
    const noun = compare(value, ONE) === 0 ? "unidade" : "unidades";
    return `${formatNumber(value)} ${noun}`;
  }
  return compare(value, THOUSAND) < 0
    ? `${formatNumber(value)} ${unit}`
    : `${formatNumber(divide(value, THOUSAND))} ${LARGE[unit]}`;
}

// Two weights from the same scale. When one can only be a decimal with a dot
// ("0.900"), the dot of the other is a decimal too: "1.500" is 1.5 there.
export function parsePair(
  one: string,
  other: string,
): [string | null, string | null] {
  const isDotDecimal = (text: string) =>
    /^\d*\.\d+$/.test(text.trim()) && parseTyped(text)!.includes(".");
  const read = (text: string, pair: string) =>
    isDotDecimal(pair) && /^\d+\.\d+$/.test(text.trim())
      ? text.trim()
      : parseTyped(text);
  return [read(one, other), read(other, one)];
}

// "Entendi" for each weight. They have no unit: any one, the same in both.
export function understoodPair(one: string, other: string): [string, string] {
  const show = (decimal: string | null) => {
    const value = decimal === null ? null : toFraction(decimal);
    return value ? `Entendi: ${formatNumber(value)}` : "";
  };
  const [first, second] = parsePair(one, other);
  return [show(first), show(second)];
}

// What the app understood, shown under the field while the person types.
// Weight and volume are shown in both sizes, because "1.500 kg" typed by
// mistake looks right until the grams appear next to it.
export function understood(text: string, unit: MeasureUnit | "%"): string {
  const decimal = parseTyped(text);
  const value = decimal === null ? null : toFraction(decimal);
  if (!value) return "";
  if (unit === "%") return `Entendi: ${formatNumber(value)}%`;
  const { base, factor } = MEASURES[unit];
  if (base === "un") return `Entendi: ${formatNumber(value)}`;
  const inBase = multiply(value, factor);
  const small = `${formatNumber(inBase)} ${base}`;
  const large = `${formatNumber(divide(inBase, THOUSAND))} ${LARGE[base]}`;
  return unit === base
    ? `Entendi: ${small} = ${large}`
    : `Entendi: ${large} = ${small}`;
}

// ---------------------------------------------------------------------------
// Packages: plural and gender of the ones the app knows
// ---------------------------------------------------------------------------

type Noun = { name: string; plural: string; many: "Quantas" | "Quantos" };

const NOUNS: readonly Noun[] = [
  { name: "Caixa", plural: "caixas", many: "Quantas" },
  { name: "Fardo", plural: "fardos", many: "Quantos" },
  { name: "Pacote", plural: "pacotes", many: "Quantos" },
  { name: "Saco", plural: "sacos", many: "Quantos" },
  { name: "Bandeja", plural: "bandejas", many: "Quantas" },
  { name: "Garrafa", plural: "garrafas", many: "Quantas" },
  { name: "Lata", plural: "latas", many: "Quantas" },
  { name: "Pote", plural: "potes", many: "Quantos" },
  { name: "Balde", plural: "baldes", many: "Quantos" },
  { name: "Concha", plural: "conchas", many: "Quantas" },
];

// The options of the package questions, by kind of item.
export const PACKAGE_OPTIONS = {
  purchased: ["Caixa", "Fardo", "Pacote", "Saco", "Bandeja", "Garrafa", "Lata"],
  prepared: ["Pote", "Balde", "Bandeja", "Saco"],
} as const;

// Also for "Caixa de 20": a known package and which one it is. null for any
// other name the person typed: the app does not know its plural or gender, so
// the sentences around it stay neutral.
export function nounOf(name: string): Noun | null {
  const [, first, which] = /^(\S+)( de .+)?$/.exec(cleanName(name)) ?? [];
  const noun = first && NOUNS.find((one) => isSameName(one.name, first));
  if (!noun) return null;
  return which
    ? { ...noun, name: noun.name + which, plural: noun.plural + which }
    : noun;
}

// "caixa", "caixa de 20", or the typed name in quotes.
export function oneOf(name: string): string {
  const noun = nounOf(name);
  return noun ? lowerFirst(noun.name) : `“${name}”`;
}

export function lowerFirst(text: string): string {
  return text[0].toLowerCase() + text.slice(1);
}

// "bandejas", or the typed name in quotes.
export function manyOf(name: string): string {
  return nounOf(name)?.plural ?? `“${name}”`;
}

// "12 bandejas", "1 bandeja", "12 × “Engradado”".
export function countOf(value: Fraction, name: string): string {
  const noun = nounOf(name);
  if (!noun) return `${formatNumber(value)} × “${name}”`;
  const word = compare(value, ONE) === 0 ? lowerFirst(noun.name) : noun.plural;
  return `${formatNumber(value)} ${word}`;
}
