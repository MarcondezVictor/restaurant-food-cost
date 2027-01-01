// Changing one answer of a saved item. Pure: only relative imports.
//
// An answer is one or more columns of one row, so saving it is one update,
// and it can ask for the values the person saw ("write this only where that
// is still there"). The undo is the same update the other way round.
import { DATA_STATUSES } from "../../lib/data-status.ts";
import { compare, toFraction } from "./fraction.ts";
import type { StoredItem } from "./stored.ts";
import {
  countAnswer,
  groupAnswer,
  lossAnswer,
  NOT_SURE,
  quantityAnswer,
  quantityPhrase,
  questionOf,
  RECIPE_LABELS,
  sizeAnswer,
} from "./summary.ts";
import {
  cleanName,
  countOf,
  formatAmount,
  formatNumber,
  isSameName,
  lowerFirst,
  nounOf,
  oneOf,
} from "./text.ts";
import type { BaseUnit, MeasureUnit } from "./types.ts";
import {
  checkItemName,
  checkPackageName,
  emptyAnswers,
  isGroup,
  readLoss,
  readNumber,
  SIZE_UNITS,
  storeLoss,
  storeNumber,
  unitsInside,
  type Answers,
  type Checked,
  type LossAnswer,
  type NumberAnswer,
  type Step,
  type StoredNumber,
} from "./wizard.ts";

// The question, as in the address bar. "quanto-" carries the package id.
export type Target =
  | "nome"
  | "grupo"
  | "receita"
  | "peso"
  | "contagem"
  | "perda"
  | `quanto-${string}`;

// Column → value. Numbers are text, so no digit is lost.
export type Columns = Record<string, string | null>;

const COLUMNS: Record<string, readonly string[]> = {
  nome: ["name"],
  grupo: ["item_group"],
  receita: ["base_unit", "unit_size", "unit_size_unit", "unit_size_status"],
  peso: ["unit_size", "unit_size_unit", "unit_size_status"],
  contagem: ["count_package_id"],
  perda: ["loss_percent", "loss_status"],
  quanto: ["quantity", "quantity_status"],
};
const NUMBERS = ["unit_size", "loss_percent", "quantity"];

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const fail = (message: string) => ({ ok: false, message }) as const;

export const UNIT_LOCKED =
  "This ingredient has or had a package, a supplier, a stock count or a recipe, all in this measure. To change it, archive this ingredient and add it again.";
const UNREADABLE = "Could not read this answer. Answer again.";
const GONE = "This question no longer applies to this ingredient.";

export function readTarget(value: unknown): Target | null {
  if (typeof value !== "string") return null;
  if (value.startsWith("quanto-"))
    return UUID.test(value.slice(7)) ? (value as Target) : null;
  return Object.hasOwn(COLUMNS, value) && value !== "quanto"
    ? (value as Target)
    : null;
}

export function packageOf(target: Target): string | null {
  return target.startsWith("quanto-") ? target.slice(7) : null;
}

const columnsOf = (target: Target) =>
  COLUMNS[packageOf(target) ? "quanto" : target];

// ---------------------------------------------------------------------------
// What is stored now
// ---------------------------------------------------------------------------

const number = (column: string, { value, status }: StoredNumber): Columns => ({
  [column]: value,
  [column === "loss_percent" ? "loss_status" : `${column}_status`]: status,
});

// null when the question does not apply to the item.
export function currentColumns(
  item: StoredItem,
  target: Target,
): Columns | null {
  const size: Columns = item.unitSize
    ? {
        ...number("unit_size", item.unitSize),
        unit_size_unit: item.unitSize.unit,
      }
    : { unit_size: null, unit_size_unit: null, unit_size_status: null };
  switch (target) {
    case "nome":
      return { name: item.name };
    case "grupo":
      return { item_group: item.group };
    case "receita":
      return { base_unit: item.baseUnit, ...size };
    case "peso":
      return item.unitSize && size;
    case "contagem":
      return item.packages.length > 0 || item.countPackageId
        ? { count_package_id: item.countPackageId }
        : null;
    case "perda":
      return number("loss_percent", item.loss);
    default: {
      const one = item.packages.find(({ id }) => id === packageOf(target));
      return one ? number("quantity", one.quantity) : null;
    }
  }
}

// Columns sent by the phone: what the person saw, or what the undo brings
// back. Rebuilt column by column; the database checks the ranges.
export function readColumns(target: Target, value: unknown): Columns | null {
  if (typeof value !== "object" || value === null) return null;
  const sent = value as Record<string, unknown>;
  const columns: Columns = {};
  for (const column of columnsOf(target)) {
    const one = sent[column];
    if (one === null && column !== "name" && column !== "base_unit") {
      columns[column] = null;
      continue;
    }
    if (typeof one !== "string") return null;
    const good = NUMBERS.includes(column)
      ? /^\d{1,7}(\.\d{1,20})?$/.test(one)
      : column.endsWith("_status")
        ? (DATA_STATUSES as readonly string[]).includes(one)
        : column === "count_package_id"
          ? UUID.test(one)
          : column === "name"
            ? checkItemName(one, []).ok
            : column === "item_group"
              ? isGroup(one)
              : ["g", "ml", "un"].includes(one);
    if (!good) return null;
    columns[column] = one;
  }
  // Correcting a quantity may also correct the name (renamedBy).
  if (packageOf(target) && sent.name !== undefined) {
    if (typeof sent.name !== "string" || !checkPackageName(sent.name, []).ok)
      return null;
    columns.name = sent.name;
  }
  return columns;
}

// 12 and 12.000000 are the same answer.
export function sameColumns(a: Columns, b: Columns): boolean {
  return Object.keys(a).every((column) => {
    const [one, other] = [a[column], b[column]];
    if (!NUMBERS.includes(column) || !one || !other) return one === other;
    const [x, y] = [toFraction(one), toFraction(other)];
    return x !== null && y !== null && compare(x, y) === 0;
  });
}

// ---------------------------------------------------------------------------
// From the answer to the columns, with the rules of the wizard
// ---------------------------------------------------------------------------

// `answer`: text for the name, a group, a base unit, a package id (null: the base
// unit), or the number and loss answers of the wizard.
export function toColumns(
  item: StoredItem,
  target: Target,
  answer: unknown,
): Checked<Columns> {
  const now = currentColumns(item, target);
  if (!now) return fail(GONE);
  const wanted = answerColumns(item, target, answer);
  if (!wanted.ok) return wanted;
  // Confirming the number that is there keeps how it was found out: 10% that
  // came from the scale does not turn into 10% that someone said.
  return isSameAnswer(now, wanted.value) ? { ok: true, value: now } : wanted;
}

function isSameAnswer(now: Columns, wanted: Columns): boolean {
  const withoutStatus = (columns: Columns) =>
    Object.fromEntries(
      Object.entries(columns).map(([column, value]) => [
        column,
        column.endsWith("_status") ? String(value === "simulated") : value,
      ]),
    );
  return sameColumns(withoutStatus(now), withoutStatus(wanted));
}

function answerColumns(
  item: StoredItem,
  target: Target,
  answer: unknown,
): Checked<Columns> {
  switch (target) {
    case "nome": {
      const name = checkItemName(typeof answer === "string" ? answer : "", []);
      return name.ok ? { ok: true, value: { name: name.value } } : name;
    }
    case "grupo":
      return isGroup(answer)
        ? { ok: true, value: { item_group: answer } }
        : fail(UNREADABLE);
    case "receita": {
      if (answer !== "g" && answer !== "ml" && answer !== "un")
        return fail(UNREADABLE);
      if (answer === item.baseUnit)
        return { ok: true, value: currentColumns(item, target)! };
      if (item.unitLocked) return fail(UNIT_LOCKED);
      const unit_size_status = answer === "un" ? "missing" : null;
      return {
        ok: true,
        value: {
          base_unit: answer,
          unit_size: null,
          unit_size_unit: null,
          unit_size_status,
        },
      };
    }
    case "peso": {
      const size = readNumber(answer);
      const stored = storeNumber(size ?? null, SIZE_UNITS);
      if (!stored.ok) return stored;
      const unit = size?.known ? size.unit : null;
      return {
        ok: true,
        value: {
          ...number("unit_size", stored.value),
          unit_size_unit:
            unit === null ? null : unit === "g" || unit === "kg" ? "g" : "ml",
        },
      };
    }
    case "contagem": {
      const known =
        answer === null || item.packages.some(({ id }) => id === answer);
      return known
        ? { ok: true, value: { count_package_id: answer as string | null } }
        : fail(GONE);
    }
    case "perda": {
      const loss = storeLoss(readLoss(answer) ?? null);
      return loss.ok
        ? { ok: true, value: number("loss_percent", loss.value) }
        : loss;
    }
    default: {
      const one = item.packages.find(({ id }) => id === packageOf(target))!;
      const units = unitsInside(item.baseUnit, one.inner !== null);
      const stored = storeNumber(readNumber(answer) ?? null, units);
      return stored.ok
        ? { ok: true, value: number("quantity", stored.value) }
        : stored;
    }
  }
}

// ---------------------------------------------------------------------------
// The item screen
// ---------------------------------------------------------------------------

// Sentences and questions of summary.ts for a saved item.
export function answersOf(item: StoredItem): Answers {
  const { id, name, kind, group, baseUnit, unitSize, loss } = item;
  return {
    ...emptyAnswers(id),
    name,
    kind,
    group,
    baseUnit,
    unitSize: unitSize && numberBefore(unitSize, unitSize.unit ?? "g"),
    loss: lossBefore(loss),
  };
}

// The stored number as the person would type it. null when it is missing:
// the field opens empty.
export function numberBefore(
  { value, status }: StoredNumber,
  unit: MeasureUnit,
): NumberAnswer | null {
  return value === null
    ? null
    : {
        known: true,
        text: formatNumber(toFraction(value)!),
        unit,
        guess: status === "simulated",
      };
}

function lossBefore({ value, status }: StoredNumber): LossAnswer {
  if (value === null) return { how: "unknown" };
  const text = formatNumber(toFraction(value)!);
  return text === "0"
    ? { how: "none" }
    : { how: "percent", text, guess: status === "simulated" };
}

export function questionFor(item: StoredItem, target: Target): string {
  const one = item.packages.find(({ id }) => id === packageOf(target));
  return one
    ? `${quantityPhrase(one.name, one.inner, item.baseUnit, item.kind)}?`
    : questionOf(answersOf(item), target as Step);
}

export function answerFor(item: StoredItem, target: Target): string {
  switch (target) {
    case "nome":
      return item.name;
    case "grupo":
      return groupAnswer(item.group);
    case "receita":
      return RECIPE_LABELS[item.baseUnit];
    case "peso":
      return item.unitSize ? sizeAnswer(item.unitSize) : "";
    case "contagem":
      return countAnswer(item);
    case "perda":
      return lossAnswer(item.loss, lossBefore(item.loss).how === "none");
    default: {
      const one = item.packages.find(({ id }) => id === packageOf(target));
      return one ? quantityAnswer(one, item.baseUnit) : "";
    }
  }
}

// The question and its answer as one short row of the item screen. The full
// question shows up when the row is opened.
export function rowOf(
  item: StoredItem,
  target: Target,
): { label: string; answer: string } {
  const row = (label: string, answer = answerFor(item, target)) => ({
    label,
    answer,
  });
  switch (target) {
    case "nome":
      return row("Name");
    case "grupo":
      return row("Food or beverage");
    case "receita":
      return row("How you use it");
    case "peso":
      // Not a pending answer: most items never need it.
      return item.kind === "purchased" && item.unitSize?.value === null
        ? row("Weight of 1 unit", "Only needed if you buy it by the kilo")
        : row("Weight of 1 unit");
    case "contagem":
      return row("Counted in");
    case "perda": {
      const { how } = lossBefore(item.loss);
      if (how === "unknown") return row("Thrown away", NOT_SURE);
      if (how === "none")
        return row("Thrown away", "Nothing, all of it is used");
      return row("Thrown away");
    }
    default: {
      const one = item.packages.find(({ id }) => id === packageOf(target));
      return row(one ? `1 ${oneOf(one.name)} holds` : "");
    }
  }
}

// Every question that can be opened, in the order of the wizard.
export function targetsOf(item: StoredItem): Target[] {
  const all: Target[] = [
    "nome",
    "grupo",
    "receita",
    "peso",
    ...item.packages.map(({ id }): Target => `quanto-${id}`),
    "contagem",
    "perda",
  ];
  return all.filter((target) => currentColumns(item, target) !== null);
}

// What the list marks as missing, each with its question, the one that takes a
// single tap first. The size of one
// unit is optional, so it never marks an item.
export function missingOf(
  item: StoredItem,
): { target: Target; label: string }[] {
  const missing: { target: Target; label: string }[] = [];
  if (item.group === null)
    missing.push({ target: "grupo", label: "food or beverage" });
  for (const { id, name, quantity } of item.packages)
    if (quantity.status === "missing")
      missing.push({
        target: `quanto-${id}`,
        label: `how much comes in 1 ${oneOf(name)}`,
      });
  if (item.loss.status === "missing")
    missing.push({ target: "perda", label: "the loss" });
  return missing;
}

// ---------------------------------------------------------------------------
// One more package
// ---------------------------------------------------------------------------

export type NewPackage = {
  name: string;
  // The package inside, or null for the product itself.
  insideId: string | null;
  quantity: StoredNumber;
};

// The packages the item has, to offer each in another size. "Box of 20" is
// already a size of "Box", so it counts as "Box". "Basket of wicker" is the
// whole name of something.
export function otherSizes(used: readonly string[]): string[] {
  const isUsed = (name: string) => used.some((one) => isSameName(one, name));
  const bases = used.map((name) => {
    const [first] = cleanName(name).split(" of ");
    return nounOf(first)?.name ?? (isUsed(first) ? first : cleanName(name));
  });
  return bases.filter(
    (base, at) => bases.findIndex((one) => isSameName(one, base)) === at,
  );
}

// What it is called until its quantity is known.
export function otherSize(base: string): string {
  return `${base} of another size`;
}

function nameWithSize(
  base: string,
  quantity: string,
  inner: string | null,
  baseUnit: BaseUnit,
): string {
  const value = toFraction(quantity)!;
  const amount =
    inner === null
      ? baseUnit === "un"
        ? formatNumber(value)
        : formatAmount(value, baseUnit)
      : nounOf(inner)
        ? countOf(value, inner)
        : `${formatNumber(value)} ${inner}`;
  return `${base} of ${amount}`;
}

// "Box" of "Box of 20", when what follows is how much fits in it, said the
// way nameWithSize says it. null for any other name: "Small box", and also
// "Box of 20 kg" of something counted by the unit.
function baseOfSized(
  name: string,
  inner: string | null,
  baseUnit: BaseUnit,
): string | null {
  const [, base, what = ""] =
    /^(.+?) of \d[\d,]*(?:\.\d+)?(?:\s?(\D.*))?$/.exec(cleanName(name)) ?? [];
  if (base === undefined) return null;
  const sizes =
    inner !== null
      ? [nounOf(inner)?.plural ?? inner, nounOf(inner)?.name ?? inner]
      : { un: [""], g: ["g", "kg"], ml: ["ml", "L"] }[baseUnit];
  return sizes.some((one) => isSameName(one, what)) ? base : null;
}

// The name of a package after its quantity is corrected: "Box of 20" with 24
// inside is "Box of 24". null: the name stays, and there is nothing to say.
// `kept`: it should have changed and cannot.
export function renamedBy(
  item: StoredItem,
  packageId: string,
  quantity: string | null,
): { name: string } | { kept: string } | null {
  const one = item.packages.find(({ id }) => id === packageId);
  const base = one && baseOfSized(one.name, one.inner, item.baseUnit);
  if (!one || !base || quantity === null) return null;
  const name = nameWithSize(base, quantity, one.inner, item.baseUnit);
  if (name === cleanName(one.name)) return null;
  const kept = `The name stays “${one.name}”`;
  if (item.packages.some((o) => o.id !== packageId && isSameName(o.name, name)))
    return { kept: `${kept}, because this ingredient already has “${name}”.` };
  return checkPackageName(name, []).ok
    ? { name }
    : { kept: `${kept}, because the name with the quantity is too long.` };
}

// "Box of 20", "Box of 5 kg", "Box of 12 trays": a package like one
// the item already has gets its name from how much is in it. When that is not
// enough, `why` says to the person why they are asked for a name.
export function sizedName(
  base: string,
  quantity: StoredNumber,
  inner: string | null,
  baseUnit: BaseUnit,
  used: readonly string[],
): { name: string } | { why: string } {
  if (quantity.value === null)
    return {
      why: `This ingredient already has ${oneOf(base)}. Without the quantity, the app cannot name this one. Type a name, like “Small ${lowerFirst(base)}”.`,
    };
  const name = nameWithSize(base, quantity.value, inner, baseUnit);
  if (used.some((one) => isSameName(one, name)))
    return {
      why: `This ingredient already has ${oneOf(name)}. Type another name for this one, for example with the brand or the supplier.`,
    };
  return checkPackageName(name, []).ok
    ? { name }
    : { why: "The name with the quantity is too long. Type a shorter one." };
}

export function unitChanged(baseUnit: BaseUnit): string {
  return `The measure of this ingredient changed to “${RECIPE_LABELS[baseUnit]}” while you answered. The package was not added. Add it again in the new measure.`;
}

// The same package sent again, after the answer to the first try was lost.
export function isSamePackage(
  stored: StoredItem["packages"][number],
  wanted: NewPackage,
): boolean {
  return (
    cleanName(stored.name) === wanted.name &&
    stored.innerId === wanted.insideId &&
    sameColumns(
      number("quantity", stored.quantity),
      number("quantity", wanted.quantity),
    )
  );
}

// ---------------------------------------------------------------------------
// Taking a package out
// ---------------------------------------------------------------------------

// What keeps these packages from being taken out together: the item is counted
// in one of them, or another package holds one of them. null: nothing does.
export function usesOf(
  item: StoredItem,
  packageIds: readonly string[],
): { counted: boolean; holders: StoredItem["packages"] } | null {
  const counted =
    item.countPackageId !== null && packageIds.includes(item.countPackageId);
  const holders = item.packages.filter(
    ({ id, innerId }) =>
      innerId !== null &&
      packageIds.includes(innerId) &&
      !packageIds.includes(id),
  );
  return counted || holders.length > 0 ? { counted, holders } : null;
}
