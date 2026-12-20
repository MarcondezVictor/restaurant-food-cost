// Labels and sentences of the count screens, in kitchen language. Pure: only
// relative imports, so `node --test` loads it.
import { compare, divide, toFraction } from "../items/fraction.ts";
import { MEASURES } from "../items/rules.ts";
import {
  cleanName,
  countOf,
  formatAmount,
  manyOf,
  nounOf,
  oneOf,
  understood,
} from "../items/text.ts";
import type { BaseUnit, LinkedItem, MeasureUnit } from "../items/types.ts";
import { plain, ZERO } from "../purchases/rules.ts";
import { formatDay } from "../purchases/text.ts";
import { countedInBase, LOOSE } from "./rules.ts";
import type { CountAnswer, ListedCount, OutdatedPackage } from "./types.ts";

export const NO_PLACE = "Ainda sem lugar";

export const itemsCount = (count: number) =>
  count === 1 ? "1 insumo" : `${count} insumos`;

// ---------------------------------------------------------------------------
// Places
// ---------------------------------------------------------------------------

export const MAX_PLACE_NAME = 60;

export function checkPlaceName(
  typed: string,
): { ok: true; value: string } | { ok: false; message: string } {
  const value = cleanName(typed);
  if (value === "") return { ok: false, message: "Escreva o nome do lugar." };
  return value.length > MAX_PLACE_NAME
    ? {
        ok: false,
        message: `O nome pode ter até ${MAX_PLACE_NAME} letras. Use um menor.`,
      }
    : { ok: true, value };
}

// "Ainda não contado", "2 de 5"
export function placeLine(counted: number, total: number): string {
  if (total === 0) return "Ainda vazio";
  return counted === 0 ? "Ainda não contado" : `${counted} de ${total}`;
}

// ---------------------------------------------------------------------------
// Counts
// ---------------------------------------------------------------------------

export function resultLine({ notCounted }: Pick<ListedCount, "notCounted">) {
  if (notCounted === 0) return "Completa";
  return `Parcial, ${notCounted === 1 ? "faltou 1" : `faltaram ${notCounted}`}`;
}

export const openLine = (count: ListedCount, today: string) =>
  `Fim de ${formatDay(count.date, today)} · ${progressLine(count.counted, count.counted + count.notCounted)}`;

export const progressLine = (counted: number, total: number) =>
  `${counted} de ${total} ${total === 1 ? "contado" : "contados"}`;

export function finishedMessage(notCounted: number): string {
  if (notCounted === 0) return "Contagem terminada. Você contou tudo.";
  return `Contagem terminada. Ficou parcial: ${notCounted === 1 ? "faltou" : "faltaram"} ${itemsCount(notCounted)}.`;
}

// ---------------------------------------------------------------------------
// One answer
// ---------------------------------------------------------------------------

type Packages = LinkedItem["packages"];

// From the outside in: a box before the trays that come inside of it.
function depth(id: string, packages: Packages): number {
  let levels = 0;
  let inside = packages.find((one) => one.id === id)?.ofPackageId ?? null;
  while (inside !== null && levels <= packages.length) {
    levels += 1;
    const next = inside;
    inside = packages.find((one) => one.id === next)?.ofPackageId ?? null;
  }
  return levels;
}

export const outsideIn = (packages: Packages): Packages =>
  [...packages].sort(
    (a, b) =>
      depth(b.id, packages) - depth(a.id, packages) ||
      a.name.localeCompare(b.name, "pt-BR"),
  );

// "3 garrafas + 500 ml", "Acabou"
export function answerText(
  answer: CountAnswer,
  { packages, baseUnit }: Pick<LinkedItem, "packages" | "baseUnit">,
): string {
  const closed = outsideIn(packages).flatMap((one) =>
    Object.hasOwn(answer, one.id)
      ? [{ value: toFraction(answer[one.id])!, name: one.name }]
      : [],
  );
  const loose = toFraction(answer[LOOSE] ?? "0")!;
  const parts = closed
    .filter((one) => compare(one.value, ZERO) > 0)
    .map((one) => countOf(one.value, one.name));
  if (compare(loose, ZERO) > 0) parts.push(formatAmount(loose, baseUnit));
  return parts.length === 0 ? "Acabou" : parts.join(" + ");
}

// The label of the field for closed packages: "Caixas fechadas".
export function closedLabel(name: string): string {
  const noun = nounOf(name);
  if (!noun) return `“${name}”, sem abrir`;
  const plural = noun.plural[0].toUpperCase() + noun.plural.slice(1);
  return `${plural} ${noun.many === "Quantas" ? "fechadas" : "fechados"}`;
}

const HOW_MANY: Record<MeasureUnit, string> = {
  kg: "Quantos quilos",
  g: "Quantos gramas",
  L: "Quantos litros",
  ml: "Quantos ml",
  un: "Quantas unidades",
};

// With a field for packages above it, only what is open or loose goes here.
export function looseLabel(unit: MeasureUnit, hasPackages: boolean): string {
  if (!hasPackages) return HOW_MANY[unit];
  return unit === "un" ? "Unidades soltas" : "Aberto ou solto";
}

// The first one is the one people say.
export const unitsOf = (unit: BaseUnit, hasPackages: boolean): MeasureUnit[] =>
  unit === "un"
    ? ["un"]
    : unit === "g"
      ? hasPackages
        ? ["g", "kg"]
        : ["kg", "g"]
      : hasPackages
        ? ["ml", "L"]
        : ["L", "ml"];

// A stored quantity as a person would type it: 1500 g is "1,5" kg.
export function typedAs(
  quantity: string | undefined,
  units: readonly MeasureUnit[],
): { text: string; unit: MeasureUnit } {
  const value = quantity === undefined ? null : toFraction(quantity);
  if (!value) return { text: "", unit: units[0] };
  const large = units.find((one) => one === "kg" || one === "L");
  const unit =
    large && compare(value, MEASURES.kg.factor) >= 0
      ? large
      : units.find((one) => one !== large)!;
  return {
    text: plain(divide(value, MEASURES[unit].factor)).replace(".", ","),
    unit,
  };
}

// The package nobody knows the size of, on the way down to the base unit.
export function unknownPackage(
  packageId: string,
  packages: Packages,
): Packages[number] | null {
  let id: string | null = packageId;
  for (let step = 0; id !== null && step <= packages.length; step += 1) {
    const one = packages.find((other) => other.id === id);
    if (!one) return null;
    if (one.quantity.value === null) return one;
    id = one.ofPackageId;
  }
  return null;
}

export function unknownIn(
  answer: CountAnswer,
  packages: Packages,
): Packages[number] | null {
  for (const [key, quantity] of Object.entries(answer)) {
    if (key === LOOSE || compare(toFraction(quantity)!, ZERO) === 0) continue;
    const unknown = unknownPackage(key, packages);
    if (unknown) return unknown;
  }
  return null;
}

export const unknownSize = (name: string) =>
  `Falta saber quanto vem em 1 ${oneOf(name)}.`;

// What the app read in the fields, with everything in one amount.
export function understoodAnswer(
  answer: CountAnswer,
  item: Pick<LinkedItem, "packages" | "baseUnit">,
  loose: { text: string; unit: MeasureUnit },
): string {
  const text = answerText(answer, item);
  if (text === "Acabou") return "Entendi: acabou.";
  if (Object.keys(answer).every((key) => key === LOOSE))
    return `${understood(loose.text, loose.unit)}.`;
  const total = countedInBase(answer, item.packages)?.value;
  return total
    ? `Entendi: ${text} = ${formatAmount(total, item.baseUnit)}.`
    : `Entendi: ${text}.`;
}

// A package that had another size when it was counted.
export function outdatedPhrase(
  { packageId, then, now }: OutdatedPackage,
  { packages, baseUnit }: Pick<LinkedItem, "packages" | "baseUnit">,
) {
  const name = packages.find((one) => one.id === packageId)!.name;
  const amount = (value: string) => formatAmount(toFraction(value)!, baseUnit);
  return {
    name: oneOf(name),
    many: manyOf(name),
    then: amount(then),
    now: amount(now),
  };
}
