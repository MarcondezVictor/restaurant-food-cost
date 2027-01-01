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

// For the search: accents do not count either ("creme" finds "Crème").
export function searchKey(text: string): string {
  return cleanName(text).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

// "Bread", "Bread and Lettuce", "Bread, Lettuce and 3 more".
export function namesLine(names: readonly string[]): string {
  if (names.length <= 2) return names.join(" and ");
  return `${names[0]}, ${names[1]} and ${names.length - 2} more`;
}

// ---------------------------------------------------------------------------
// Numbers as people type them
// ---------------------------------------------------------------------------

// English format (docs/glossary.md): the dot is the decimal point, and a
// comma only separates thousands, in groups of exactly three digits after a
// first group that does not start with zero: "1,500" is 1500, "0.350" is
// 0.35. Any other comma ("1,5", "0,350") is not read at all, so it never
// becomes another number. Returns a plain decimal ("0.350"), or null when it
// is not a number.
export function parseTyped(text: string): string | null {
  const typed = text.trim();
  if (!/^(\d+|[1-9]\d{0,2}(,\d{3})+)?(\.\d*)?$/.test(typed)) return null;
  if (!/\d/.test(typed)) return null;
  const plain = typed.replaceAll(",", "").replace(/\.$/, "");
  return plain.startsWith(".") ? `0${plain}` : plain;
}

// "1,500", "0.35", "333.333333": at most 6 decimals, no zeros at the end.
// What it shows, parseTyped reads back as the same number.
export function formatNumber(value: Fraction): string {
  const [whole, decimals] = toDecimal(value, 6).split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+$)/g, ",");
  const rest = decimals.replace(/0+$/, "");
  return rest ? `${grouped}.${rest}` : grouped;
}

// ---------------------------------------------------------------------------
// Amounts
// ---------------------------------------------------------------------------

const ONE: Fraction = MEASURES.un.factor;
const THOUSAND: Fraction = MEASURES.kg.factor;
const LARGE = { g: "kg", ml: "L" } as const;

// An amount in base units, in the size people say: "350 g", "5 kg",
// "1 unit", "360 units".
export function formatAmount(value: Fraction, unit: BaseUnit): string {
  if (unit === "un") {
    const noun = compare(value, ONE) === 0 ? "unit" : "units";
    return `${formatNumber(value)} ${noun}`;
  }
  return compare(value, THOUSAND) < 0
    ? `${formatNumber(value)} ${unit}`
    : `${formatNumber(divide(value, THOUSAND))} ${LARGE[unit]}`;
}

// What the app read in a typed number, with no unit.
function readAs(text: string): string {
  const decimal = parseTyped(text);
  const value = decimal === null ? null : toFraction(decimal);
  return value ? `Read as ${formatNumber(value)}` : "";
}

// What was read in each weight. They have no unit: any one, the same in both.
export function understoodPair(one: string, other: string): [string, string] {
  return [readAs(one), readAs(other)];
}

// What the app understood, shown under the field while the person types.
// Weight and volume are shown in both sizes, because "1,500 kg" typed by
// mistake looks right until the grams appear next to it.
export function understood(text: string, unit: MeasureUnit | "%"): string {
  const decimal = parseTyped(text);
  const value = decimal === null ? null : toFraction(decimal);
  if (!value) return "";
  if (unit === "%") return `Read as ${formatNumber(value)}%`;
  const { base, factor } = MEASURES[unit];
  if (base === "un") return readAs(text);
  const inBase = multiply(value, factor);
  const small = `${formatNumber(inBase)} ${base}`;
  const large = `${formatNumber(divide(inBase, THOUSAND))} ${LARGE[base]}`;
  return unit === base
    ? `Read as ${small} = ${large}`
    : `Read as ${large} = ${small}`;
}

// ---------------------------------------------------------------------------
// Packages: the plural of the ones the app knows
// ---------------------------------------------------------------------------

type Noun = { name: string; plural: string };

const NOUNS: readonly Noun[] = [
  { name: "Box", plural: "boxes" },
  { name: "Case", plural: "cases" },
  { name: "Pack", plural: "packs" },
  { name: "Bag", plural: "bags" },
  { name: "Tray", plural: "trays" },
  { name: "Bottle", plural: "bottles" },
  { name: "Can", plural: "cans" },
  { name: "Tub", plural: "tubs" },
  { name: "Bucket", plural: "buckets" },
  { name: "Ladle", plural: "ladles" },
];

// The options of the package questions, by kind of item.
export const PACKAGE_OPTIONS = {
  purchased: ["Box", "Case", "Pack", "Bag", "Tray", "Bottle", "Can"],
  prepared: ["Tub", "Bucket", "Tray", "Bag"],
} as const;

// Also for "Box of 20": a known package and which one it is. null for any
// other name the person typed: the app does not know its plural, so the
// sentences around it put the name in quotes.
export function nounOf(name: string): Noun | null {
  const [, first, which] = /^(\S+)( of .+)?$/.exec(cleanName(name)) ?? [];
  const noun = first && NOUNS.find((one) => isSameName(one.name, first));
  if (!noun) return null;
  return which
    ? { ...noun, name: noun.name + which, plural: noun.plural + which }
    : noun;
}

// "box", "box of 20", or the typed name in quotes.
export function oneOf(name: string): string {
  const noun = nounOf(name);
  return noun ? lowerFirst(noun.name) : `“${name}”`;
}

export function lowerFirst(text: string): string {
  return text[0].toLowerCase() + text.slice(1);
}

// "trays", or the typed name in quotes.
export function manyOf(name: string): string {
  return nounOf(name)?.plural ?? `“${name}”`;
}

// "12 trays", "1 tray", "12 × “Crate”".
export function countOf(value: Fraction, name: string): string {
  const noun = nounOf(name);
  if (!noun) return `${formatNumber(value)} × “${name}”`;
  const word = compare(value, ONE) === 0 ? lowerFirst(noun.name) : noun.plural;
  return `${formatNumber(value)} ${word}`;
}
