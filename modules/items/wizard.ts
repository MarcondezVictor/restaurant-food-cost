// The setup wizard as data: the answers, which question comes next, what a
// change erases, and how the answers become an item. Pure: only relative
// imports. The phone uses it to ask, the server to check everything again.
import type { DataStatus } from "../../lib/data-status.ts";
import {
  add,
  compare,
  divide,
  multiply,
  toDecimal,
  toFraction,
} from "./fraction.ts";
import type { Fraction } from "./fraction.ts";
import { MEASURES } from "./rules.ts";
import {
  cleanName,
  isSameName,
  lowerFirst,
  MAX_ITEM_NAME,
  MAX_PACKAGE_NAME,
  nounOf,
  oneOf,
  parseTyped,
} from "./text.ts";
import type { BaseUnit, ItemGroup, ItemKind, MeasureUnit } from "./types.ts";

// The same limit as create_item in the database.
export const MAX_LEVELS = 5;

// ---------------------------------------------------------------------------
// Answers. null: not answered yet.
// ---------------------------------------------------------------------------

export type NumberAnswer =
  | { readonly known: false }
  | {
      readonly known: true;
      // As the person typed it ("1.5").
      readonly text: string;
      readonly unit: MeasureUnit;
      // "It is a guess".
      readonly guess: boolean;
    };

// The numbers are null until they are typed.
export type LossAnswer =
  | { readonly how: "none" }
  | { readonly how: "unknown" }
  | {
      readonly how: "percent";
      readonly text: string | null;
      readonly guess: boolean;
    }
  | {
      readonly how: "weigh";
      readonly before: string | null;
      readonly after: string | null;
      // Kept while the person types; an answer only after "Continue".
      readonly done: boolean;
    };

export type Level = {
  readonly name: string;
  readonly quantity: NumberAnswer | null;
};

export type Answers = {
  // Becomes the id of the item, so saving twice makes one item.
  readonly id: string;
  readonly name: string;
  readonly kind: ItemKind;
  readonly group: ItemGroup | null;
  readonly baseUnit: BaseUnit | null;
  // Bought and sold as it arrives, like a can of soda. It answers more than
  // one question at once: by the unit, weight not known, nothing thrown away.
  readonly resale: boolean;
  readonly unitSize: NumberAnswer | null;
  readonly packaged: boolean | null;
  // From the outside in. Each one holds the next.
  readonly levels: readonly Level[];
  // The last level holds the product itself.
  readonly closed: boolean;
  // Position in `levels`, or "base".
  readonly count: number | "base" | null;
  readonly loss: LossAnswer | null;
};

export function emptyAnswers(id: string): Answers {
  return {
    id,
    name: "",
    kind: "purchased",
    group: null,
    baseUnit: null,
    resale: false,
    unitSize: null,
    packaged: null,
    levels: [],
    closed: false,
    count: null,
    loss: null,
  };
}

// ---------------------------------------------------------------------------
// Reading answers from outside (the draft on the phone, a server action)
// ---------------------------------------------------------------------------

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const GROUPS: readonly unknown[] = [
  "food",
  "beverage",
  "other",
] satisfies ItemGroup[];
export const isGroup = (value: unknown): value is ItemGroup =>
  GROUPS.includes(value);
export const MAX_TYPED = 40;

type Loose = Record<string, unknown>;

function isObject(value: unknown): value is Loose {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isText(value: unknown, max: number): value is string {
  return typeof value === "string" && value.length <= max;
}

function isTyped(value: unknown): value is string | null {
  return value === null || isText(value, MAX_TYPED);
}

// undefined: not a number answer at all.
export function readNumber(value: unknown): NumberAnswer | null | undefined {
  if (value === null) return null;
  if (!isObject(value)) return undefined;
  if (value.known === false) return { known: false };
  const unit = (Object.keys(MEASURES) as MeasureUnit[]).find(
    (one) => one === value.unit,
  );
  if (
    value.known !== true ||
    !unit ||
    !isText(value.text, MAX_TYPED) ||
    typeof value.guess !== "boolean"
  )
    return undefined;
  return { known: true, text: value.text, unit, guess: value.guess };
}

export function readLoss(value: unknown): LossAnswer | null | undefined {
  if (value === null) return null;
  if (!isObject(value)) return undefined;
  const { how, text, guess, before, after, done } = value;
  if (how === "none" || how === "unknown") return { how };
  if (how === "percent" && isTyped(text) && typeof guess === "boolean")
    return { how, text, guess };
  if (how === "weigh" && isTyped(before) && isTyped(after))
    return { how, before, after, done: done === true };
  return undefined;
}

function readLevels(value: unknown): Level[] | undefined {
  if (!Array.isArray(value) || value.length > MAX_LEVELS) return undefined;
  const levels: Level[] = [];
  for (const level of value as unknown[]) {
    if (!isObject(level) || !isText(level.name, 1000)) return undefined;
    const quantity = readNumber(level.quantity);
    if (quantity === undefined) return undefined;
    levels.push({ name: cleanName(level.name), quantity });
  }
  return levels;
}

// Rebuilds the answers from scratch, field by field: anything unexpected
// makes the whole thing null, and extra keys are dropped.
export function readAnswers(value: unknown): Answers | null {
  if (!isObject(value)) return null;
  const { id, name, kind, baseUnit, packaged, closed, count } = value;
  if (!isText(id, 36) || !UUID.test(id) || !isText(name, 1000)) return null;
  if (kind !== "purchased" && kind !== "prepared") return null;
  // A draft from before this question existed has no `group`: it is asked.
  const group = value.group ?? null;
  if (group !== null && !isGroup(group)) return null;
  if (
    baseUnit !== null &&
    baseUnit !== "g" &&
    baseUnit !== "ml" &&
    baseUnit !== "un"
  )
    return null;
  if (packaged !== null && typeof packaged !== "boolean") return null;
  if (typeof closed !== "boolean") return null;

  const unitSize = readNumber(value.unitSize);
  const loss = readLoss(value.loss);
  const levels = readLevels(value.levels);
  if (unitSize === undefined || loss === undefined || !levels) return null;
  if ((packaged === true) !== levels.length > 0) return null;
  const isLevel =
    typeof count === "number" && Number.isInteger(count) && levels[count];
  if (count !== null && count !== "base" && !isLevel) return null;
  // A draft from before this answer existed has no `resale`. With it, the
  // answers it gives must be the ones that are there.
  const resale = value.resale === true;
  if (
    resale &&
    (kind !== "purchased" ||
      baseUnit !== "un" ||
      unitSize?.known !== false ||
      loss?.how !== "none")
  )
    return null;

  return {
    id: id.toLowerCase(),
    name: cleanName(name),
    kind,
    group,
    baseUnit,
    resale,
    unitSize,
    packaged,
    levels,
    closed,
    count: count as Answers["count"],
    loss,
  };
}

// ---------------------------------------------------------------------------
// Questions, in order
// ---------------------------------------------------------------------------

export type Step =
  | "nome"
  | "grupo"
  | "receita"
  | "peso"
  | "chegada"
  | `dentro-${number}`
  | `quanto-${number}`
  | "contagem"
  | "perda"
  | "perda-porcentagem"
  | "perda-pesar"
  | "conferir";

type Question = { step: Step; answered: boolean };

// The questions these answers lead to. With no package there is only one way
// to count, so "contagem" is not asked.
function questions(a: Answers): Question[] {
  const list: Question[] = [
    { step: "nome", answered: a.name !== "" },
    { step: "grupo", answered: a.group !== null },
    { step: "receita", answered: a.baseUnit !== null },
  ];
  if (a.baseUnit === "un" && !a.resale)
    list.push({ step: "peso", answered: a.unitSize !== null });
  list.push({ step: "chegada", answered: a.packaged !== null });
  a.levels.forEach((level, i) => {
    const inside = i < a.levels.length - 1 || a.closed;
    list.push({ step: `dentro-${i}`, answered: inside });
    if (inside)
      list.push({ step: `quanto-${i}`, answered: level.quantity !== null });
  });
  if (a.packaged) list.push({ step: "contagem", answered: a.count !== null });
  if (a.resale) return list;
  list.push({ step: "perda", answered: a.loss !== null });
  if (a.loss?.how === "percent")
    list.push({ step: "perda-porcentagem", answered: a.loss.text !== null });
  if (a.loss?.how === "weigh")
    list.push({ step: "perda-pesar", answered: a.loss.done });
  return list;
}

// Where to go after any answer: the first question still open, or the check.
// After "Correct" only what lost its answer is asked again.
export function nextStep(answers: Answers): Step {
  return (
    questions(answers).find((question) => !question.answered)?.step ??
    "conferir"
  );
}

// The step in the address bar, if these answers can open it.
export function openStep(answers: Answers, wanted: string | null): Step {
  const next = nextStep(answers);
  const list = questions(answers);
  const last = list.findIndex((question) => question.step === next);
  const open = last === -1 ? list : list.slice(0, last + 1);
  return open.find((question) => question.step === wanted)?.step ?? next;
}

export function previousStep(answers: Answers, step: Step): Step | null {
  const list = questions(answers);
  const at = list.findIndex((question) => question.step === step);
  if (at === 0) return null;
  return (at === -1 ? list[list.length - 1] : list[at - 1]).step;
}

// Of the 6 steps the person sees.
export function stepNumber(step: Step): number {
  if (step === "nome" || step === "grupo") return 1;
  if (step === "receita" || step === "peso") return 2;
  if (step === "contagem") return 4;
  if (step.startsWith("perda")) return 5;
  return step === "conferir" ? 6 : 3;
}

// ---------------------------------------------------------------------------
// Answering: what each answer changes, and what it makes meaningless
// ---------------------------------------------------------------------------

export function answerBaseUnit(a: Answers, baseUnit: BaseUnit): Answers {
  // What the resale answer filled in goes away with it.
  if (a.resale) return answerBaseUnit(notResale(a), baseUnit);
  if (a.baseUnit === baseUnit) return a;
  // How much of the product fits was said in the old unit.
  const last = a.closed ? a.levels.length - 1 : -1;
  return {
    ...a,
    baseUnit,
    unitSize: null,
    levels: a.levels.map((level, i) =>
      i === last ? { ...level, quantity: null } : level,
    ),
  };
}

// "I sell it as it arrives": see `resale` above.
export function answerResale(a: Answers): Answers {
  return {
    ...answerBaseUnit(a, "un"),
    resale: true,
    unitSize: { known: false },
    loss: { how: "none" },
  };
}

const notResale = (a: Answers): Answers => ({
  ...a,
  resale: false,
  unitSize: null,
  loss: null,
});

// null: loose, with no package. Another name for the outer package keeps
// what is inside it.
export function answerPackage(a: Answers, name: string | null): Answers {
  if (name === null)
    return { ...a, packaged: false, levels: [], closed: false, count: null };
  if (a.packaged)
    return {
      ...a,
      levels: a.levels.map((level, i) =>
        i === 0 ? { ...level, name } : level,
      ),
    };
  return {
    ...a,
    packaged: true,
    levels: [{ name, quantity: null }],
    closed: false,
    count: null,
  };
}

// What is inside package `at`: another package, or null for the product.
export function answerInside(
  a: Answers,
  at: number,
  name: string | null,
): Answers {
  const inner = a.levels.at(at + 1);
  const same =
    name === null
      ? !inner && a.closed
      : inner !== undefined && isSameName(inner.name, name);
  if (same) return a;
  const kept = a.levels
    .slice(0, at + 1)
    .map((level, i) => (i === at ? { ...level, quantity: null } : level));
  return {
    ...a,
    levels: name === null ? kept : [...kept, { name, quantity: null }],
    closed: name === null,
    count: typeof a.count === "number" && a.count > at ? null : a.count,
  };
}

export function answerQuantity(
  a: Answers,
  at: number,
  quantity: NumberAnswer,
): Answers {
  return {
    ...a,
    levels: a.levels.map((level, i) =>
      i === at ? { ...level, quantity } : level,
    ),
  };
}

// The two kinds get different questions about loss, and only what is bought
// is sold as it arrives.
export function answerKind(a: Answers, kind: ItemKind): Answers {
  if (a.kind === kind) return a;
  return a.resale
    ? { ...notResale(a), kind, baseUnit: null }
    : { ...a, kind, loss: null };
}

// Picking the same way again keeps the number already typed.
export function answerLoss(a: Answers, how: LossAnswer["how"]): Answers {
  if (a.loss?.how === how) return a;
  if (how === "percent")
    return { ...a, loss: { how, text: null, guess: false } };
  if (how === "weigh")
    return { ...a, loss: { how, before: null, after: null, done: false } };
  return { ...a, loss: { how } };
}

// The units to offer for the size of one unit.
export const SIZE_UNITS: readonly MeasureUnit[] = ["g", "kg", "ml", "L"];

// The units to offer for what fits in package `at`.
export function quantityUnits(a: Answers, at: number): MeasureUnit[] {
  return unitsInside(a.baseUnit ?? "un", at < a.levels.length - 1);
}

// `nested`: it holds another package, not the product itself.
export function unitsInside(
  baseUnit: BaseUnit,
  nested: boolean,
): MeasureUnit[] {
  if (nested || baseUnit === "un") return ["un"];
  return baseUnit === "g" ? ["kg", "g"] : ["L", "ml"];
}

// ---------------------------------------------------------------------------
// Checking each answer
// ---------------------------------------------------------------------------

type Failed = { ok: false; message: string };
export type Checked<T> = { ok: true; value: T } | Failed;
const fail = (message: string): Failed => ({ ok: false, message });

const ZERO = toFraction(0)!;
const HUNDRED = toFraction(100)!;
const MAX_LOSS = toFraction(90)!;
const MAX_VALUE = toFraction(1_000_000)!;

const NUMBER_EMPTY = "Type the number or tap “Not sure”.";
const NUMBER_UNREADABLE =
  "That is not a number. Use digits and a dot for decimals, like 1.5.";
const NUMBER_ZERO = "The number must be more than zero.";
const LOSS_RANGE = "The loss goes from 0 to 90%. Check the number.";
const LIMIT: Record<BaseUnit, string> = {
  g: "1,000 kg",
  ml: "1,000 L",
  un: "1,000,000",
};

function readTyped(text: string, empty = NUMBER_EMPTY): Checked<Fraction> {
  if (text.trim() === "") return fail(empty);
  const decimal = parseTyped(text);
  const value = decimal === null ? null : toFraction(decimal);
  return value ? { ok: true, value } : fail(NUMBER_UNREADABLE);
}

// A quantity or a size, in base units.
export function checkQuantity(
  text: string,
  unit: MeasureUnit,
): Checked<Fraction> {
  const typed = readTyped(text);
  if (!typed.ok) return typed;
  const { base, factor } = MEASURES[unit];
  const value = multiply(typed.value, factor);
  // Stored with 6 decimals: what would be stored as 0 is 0.
  if (Number(toDecimal(value, 6)) === 0) return fail(NUMBER_ZERO);
  if (compare(value, MAX_VALUE) > 0)
    return fail(
      `This number is too large: the most is ${LIMIT[base]}. Check the dot and the commas.`,
    );
  return { ok: true, value };
}

export function checkPercent(text: string): Checked<Fraction> {
  const typed = readTyped(
    text,
    "Type the number. If you do not know it, go back and tap “Yes, but not sure how much”.",
  );
  if (!typed.ok) return typed;
  return compare(typed.value, MAX_LOSS) <= 0 ? typed : fail(LOSS_RANGE);
}

// Loss from the weight before and after, in percent. The two weights use the
// same unit, whichever it is.
export function checkWeighing(
  before: string,
  after: string,
): { ok: true; value: Fraction } | (Failed & { field: "before" | "after" }) {
  const empty =
    "Type both weights. If you did not weigh it, go back and tap “Yes, but not sure how much”.";
  const whole = readTyped(before, empty);
  if (!whole.ok) return { ...whole, field: "before" };
  if (compare(whole.value, ZERO) === 0)
    return { ...fail(NUMBER_ZERO), field: "before" };
  const clean = readTyped(after, empty);
  if (!clean.ok) return { ...clean, field: "after" };
  if (compare(clean.value, whole.value) > 0)
    return {
      ...fail(
        "The clean weight cannot be more than the whole weight. Check both.",
      ),
      field: "after",
    };
  const thrown = add(whole.value, {
    top: -clean.value.top,
    bottom: clean.value.bottom,
  });
  const value = multiply(divide(thrown, whole.value), HUNDRED);
  return compare(value, MAX_LOSS) <= 0
    ? { ok: true, value }
    : { ...fail(LOSS_RANGE), field: "after" };
}

export function nameInUse(name: string): string {
  return `You already have “${name}” in the list. Use another name, for example with the brand or the type.`;
}

// `taken`: the names of the active items.
export function checkItemName(
  typed: string,
  taken: readonly string[],
): Checked<string> {
  const name = cleanName(typed);
  if (name === "") return fail("Type the name of the ingredient.");
  if (name.length > MAX_ITEM_NAME)
    return fail(
      `The name can have up to ${MAX_ITEM_NAME} letters. Use a shorter one.`,
    );
  const same = taken.find((one) => isSameName(one, name));
  return same === undefined
    ? { ok: true, value: name }
    : fail(nameInUse(cleanName(same)));
}

// `used`: the other packages of this item.
export function checkPackageName(
  typed: string,
  used: readonly string[],
): Checked<string> {
  const name = cleanName(typed);
  if (name === "") return fail("Type the name of the package.");
  if (name.length > MAX_PACKAGE_NAME)
    return fail(
      `The name can have up to ${MAX_PACKAGE_NAME} letters. Use a shorter one.`,
    );
  const same = used.find((one) => isSameName(one, name));
  return same === undefined
    ? { ok: true, value: nounOf(name)?.name ?? name }
    : fail(
        `This ingredient already has ${oneOf(same)}. Use another name, for example “Small ${lowerFirst(cleanName(same))}”.`,
      );
}

// ---------------------------------------------------------------------------
// From the answers to the item
// ---------------------------------------------------------------------------

export type StoredNumber = { value: string | null; status: DataStatus };
const UNKNOWN: StoredNumber = { value: null, status: "missing" };

export type NewItem = {
  id: string;
  name: string;
  kind: ItemKind;
  group: ItemGroup;
  baseUnit: BaseUnit;
  // null when the item is not counted in units.
  unitSize: (StoredNumber & { unit: "g" | "ml" | null }) | null;
  loss: StoredNumber;
  // From the outside in.
  packages: {
    name: string;
    quantity: StoredNumber;
    // The package inside, or null for the product itself.
    inner: string | null;
  }[];
  // Position in `packages`, or null for the base unit.
  countLevel: number | null;
};

const INCOMPLETE =
  "A question has no answer yet. Tap “Correct” and check the answers.";

// The question tells the person to look, count or weigh, so a typed number
// is "real" unless it is a guess.
export function storeNumber(
  answer: NumberAnswer | null,
  units: readonly MeasureUnit[],
): Checked<StoredNumber> {
  if (!answer) return fail(INCOMPLETE);
  if (!answer.known) return { ok: true, value: UNKNOWN };
  if (!units.includes(answer.unit)) return fail(INCOMPLETE);
  const checked = checkQuantity(answer.text, answer.unit);
  if (!checked.ok) return checked;
  const status = answer.guess ? "simulated" : "real";
  return { ok: true, value: { value: toDecimal(checked.value, 6), status } };
}

// What the person says is "informed"; what was weighed is "real".
export function storeLoss(loss: LossAnswer | null): Checked<StoredNumber> {
  if (!loss) return fail(INCOMPLETE);
  if (loss.how === "unknown") return { ok: true, value: UNKNOWN };
  if (loss.how === "none")
    return { ok: true, value: { value: "0", status: "informed" } };
  const checked =
    loss.how === "percent"
      ? checkPercent(loss.text ?? "")
      : checkWeighing(loss.before ?? "", loss.after ?? "");
  if (!checked.ok) return fail(checked.message);
  const status =
    loss.how === "weigh" ? "real" : loss.guess ? "simulated" : "informed";
  return { ok: true, value: { value: toDecimal(checked.value, 6), status } };
}

// Checks every answer again and converts to base units. The server action
// uses it, because nothing that came from the phone is trusted.
export function toNewItem(a: Answers): Checked<NewItem> {
  if (nextStep(a) !== "conferir" || a.group === null || a.baseUnit === null)
    return fail(INCOMPLETE);
  const name = checkItemName(a.name, []);
  if (!name.ok) return name;

  let unitSize: NewItem["unitSize"] = null;
  if (a.baseUnit === "un") {
    const size = storeNumber(a.unitSize, SIZE_UNITS);
    if (!size.ok) return size;
    const unit = a.unitSize?.known ? MEASURES[a.unitSize.unit].base : null;
    unitSize = { ...size.value, unit: unit === "un" ? null : unit };
  }

  const loss = storeLoss(a.loss);
  if (!loss.ok) return loss;

  const packages: NewItem["packages"] = [];
  for (const [at, level] of a.levels.entries()) {
    const packageName = checkPackageName(
      level.name,
      a.levels.slice(0, at).map((one) => one.name),
    );
    if (!packageName.ok) return packageName;
    const quantity = storeNumber(level.quantity, quantityUnits(a, at));
    if (!quantity.ok) return quantity;
    packages.push({
      name: packageName.value,
      quantity: quantity.value,
      inner: a.levels.at(at + 1)?.name ?? null,
    });
  }

  return {
    ok: true,
    value: {
      id: a.id,
      name: name.value,
      kind: a.kind,
      group: a.group,
      baseUnit: a.baseUnit,
      unitSize,
      loss: loss.value,
      packages,
      countLevel: typeof a.count === "number" ? a.count : null,
    },
  };
}
