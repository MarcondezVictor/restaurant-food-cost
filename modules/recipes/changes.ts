// Changing one answer of a recipe. Pure: only relative imports.
//
// A recipe is saved whole (save_recipe), so one answer becomes the whole
// recipe with that answer in it. The undo is the whole recipe from before,
// with before_cleaning and is_piece of every line as they were: without them
// the trimming of a piece could count twice (README, section 4).
import { DATA_STATUSES } from "../../lib/data-status.ts";
import {
  compare,
  divide,
  multiply,
  toDecimal,
  toFraction,
} from "../items/fraction.ts";
import { MEASURES } from "../items/rules.ts";
import { formatNumber } from "../items/text.ts";
import type {
  BaseUnit,
  ItemKind,
  LinkedItem,
  MeasureUnit,
} from "../items/types.ts";
import {
  readNumber,
  storeNumber,
  type Checked,
  type NumberAnswer,
  type StoredNumber,
} from "../items/wizard.ts";
import type {
  RecipeChange,
  RecipeContent,
  RecipeLine,
  StoredRecipe,
} from "./types.ts";

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const UNKNOWN: StoredNumber = { value: null, status: "missing" };
const fail = (message: string) => ({ ok: false, message }) as const;

// The same limit as save_recipe in the database.
export const MAX_LINES = 100;

const EMPTY: RecipeContent = {
  yield: UNKNOWN,
  yieldPackageId: null,
  baseUnit: null,
  lines: [],
};

// ---------------------------------------------------------------------------
// Reading what the phone sends
// ---------------------------------------------------------------------------

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isId = (value: unknown): value is string =>
  typeof value === "string" && UUID.test(value);
const isUnit = (value: unknown): value is BaseUnit =>
  value === "g" || value === "ml" || value === "un";

// An answer that is not there is not "Não sei": it is refused, so a mistake
// on a screen never erases the number that is stored.
export function readChange(value: unknown): RecipeChange | null {
  if (!isObject(value)) return null;
  const { kind, itemId, packageId, beforeCleaning } = value;
  if (kind === "out") return isId(itemId) ? { kind, itemId } : null;
  const quantity = readNumber(value.quantity);
  if (!quantity) return null;
  if (kind === "yield")
    return packageId === null || isId(packageId)
      ? { kind, quantity, packageId }
      : null;
  if (!isId(itemId)) return null;
  if (kind === "line") {
    if (beforeCleaning === undefined) return { kind, itemId, quantity };
    return typeof beforeCleaning === "boolean"
      ? { kind, itemId, quantity, beforeCleaning }
      : null;
  }
  const made = readNumber(value.yield);
  return kind === "piece" && quantity.known && made?.known
    ? { kind, itemId, quantity, yield: made }
    : null;
}

function readStored(value: unknown): StoredNumber | null {
  if (!isObject(value)) return null;
  const status = DATA_STATUSES.find((one) => one === value.status);
  if (!status || (value.value === null) !== (status === "missing")) return null;
  if (value.value === null) return UNKNOWN;
  return typeof value.value === "string" &&
    /^\d{1,7}(\.\d{1,20})?$/.test(value.value)
    ? { value: value.value, status }
    : null;
}

// The recipe an undo brings back, rebuilt field by field. The database checks
// the ranges, the units and the links again.
export function readContent(value: unknown): RecipeContent | null {
  if (!isObject(value) || !Array.isArray(value.lines)) return null;
  if (value.lines.length > MAX_LINES) return null;
  const made = readStored(value.yield);
  const { yieldPackageId, baseUnit } = value;
  if (
    !made ||
    (yieldPackageId !== null && !isId(yieldPackageId)) ||
    (baseUnit !== null && !isUnit(baseUnit)) ||
    (made.value === null) !== (baseUnit === null)
  )
    return null;
  const lines: RecipeLine[] = [];
  for (const line of value.lines as unknown[]) {
    if (!isObject(line)) return null;
    const { itemId, beforeCleaning, isPiece } = line;
    const quantity = readStored(line.quantity);
    if (
      !isId(itemId) ||
      !isUnit(line.baseUnit) ||
      !quantity ||
      // Never guessed: see the top of this file.
      typeof beforeCleaning !== "boolean" ||
      typeof isPiece !== "boolean"
    )
      return null;
    lines.push({
      itemId,
      baseUnit: line.baseUnit,
      quantity,
      beforeCleaning,
      isPiece,
    });
  }
  return { yield: made, yieldPackageId, baseUnit, lines };
}

// ---------------------------------------------------------------------------
// Putting the answer in the recipe
// ---------------------------------------------------------------------------

export const CONFLICT =
  "Outra pessoa mudou esta receita. Confira e responda de novo.";

// The small one first: most ingredients of a recipe are weighed in g.
export const unitsFor = (baseUnit: BaseUnit): MeasureUnit[] =>
  (Object.keys(MEASURES) as MeasureUnit[]).filter(
    (unit) => MEASURES[unit].base === baseUnit,
  );

// What is typed in a recipe is "informed": somebody said it. "real" comes with
// the yield tests (#77).
function store(
  answer: NumberAnswer,
  units: readonly MeasureUnit[],
): Checked<StoredNumber> {
  if (answer.known && !units.includes(answer.unit))
    return fail(
      "A medida mudou enquanto você respondia. Atualize a tela e responda de novo.",
    );
  const stored = storeNumber(answer, units);
  if (!stored.ok || stored.value.status !== "real") return stored;
  return { ok: true, value: { ...stored.value, status: "informed" } };
}

type Made = Pick<LinkedItem, "id" | "baseUnit" | "packages">;
type Added = {
  readonly id: string;
  readonly kind: ItemKind;
  readonly baseUnit: BaseUnit;
  readonly archived: boolean;
};

// The whole recipe after one answer. `made`: the preparation. `added`: the
// item the answer is about, if it exists.
export function applyChange(
  now: RecipeContent,
  change: RecipeChange,
  made: Made,
  added: Added | undefined,
): Checked<RecipeContent> {
  if (change.kind === "out")
    return {
      ok: true,
      value: {
        ...now,
        lines: now.lines.filter((one) => one.itemId !== change.itemId),
      },
    };
  if (change.kind === "yield") return changeYield(now, change, made);

  if (!added) return fail("Insumo não encontrado. Volte e escolha de novo.");
  if (added.id === made.id)
    return fail("Um preparo não pode ir dentro dele mesmo.");
  const before = now.lines.find((one) => one.itemId === added.id);
  if (!before && added.archived)
    return fail(
      "Esse insumo está arquivado. Traga de volta antes de usar numa receita.",
    );
  const quantity = store(change.quantity, unitsFor(added.baseUnit));
  if (!quantity.ok) return quantity;
  const answered = { itemId: added.id, baseUnit: added.baseUnit };

  if (change.kind === "piece") {
    if (added.kind !== "purchased")
      return fail(
        "A peça precisa ser um insumo comprado. Escolha outra na lista.",
      );
    const line: RecipeLine = {
      ...answered,
      quantity: quantity.value,
      beforeCleaning: true,
      isPiece: true,
    };
    // Another piece takes the place of the one that was there.
    const old = before ?? now.lines.find((one) => one.isPiece);
    const lines = putLine(now.lines, old, line).filter(
      (one) => one === line || !one.isPiece,
    );
    return withYield({ ...now, lines }, change.yield, null, made);
  }

  // Corrected alone, the piece would keep the yield of another weighing.
  if (before?.isPiece) return fail(CONFLICT);
  return limited({
    ...now,
    lines: putLine(now.lines, before, {
      ...answered,
      quantity: quantity.value,
      beforeCleaning: change.beforeCleaning ?? before?.beforeCleaning ?? false,
      isPiece: false,
    }),
  });
}

const putLine = (
  lines: readonly RecipeLine[],
  old: RecipeLine | undefined,
  line: RecipeLine,
) => (old ? lines.map((one) => (one === old ? line : one)) : [...lines, line]);

function changeYield(
  now: RecipeContent,
  { quantity, packageId }: Extract<RecipeChange, { kind: "yield" }>,
  made: Made,
): Checked<RecipeContent> {
  // With a piece, the yield is half of an answer.
  if (now.lines.some((one) => one.isPiece)) return fail(CONFLICT);
  const chosen = made.packages.find(({ id }) => id === packageId);
  // Archived, it still counts where it is used, and is not used again.
  if (
    packageId !== null &&
    (!chosen || (chosen.archived && packageId !== now.yieldPackageId))
  )
    return fail(
      "Essa embalagem não está mais neste insumo. Escolha outra medida.",
    );
  return withYield(now, quantity, packageId, made);
}

function withYield(
  now: RecipeContent,
  answer: NumberAnswer,
  packageId: string | null,
  made: Made,
): Checked<RecipeContent> {
  const stored = store(
    answer,
    packageId === null ? unitsFor(made.baseUnit) : ["un"],
  );
  if (!stored.ok) return stored;
  const known = stored.value.value !== null;
  return limited({
    ...now,
    yield: stored.value,
    yieldPackageId: known ? packageId : null,
    baseUnit: known ? made.baseUnit : null,
  });
}

const limited = (recipe: RecipeContent): Checked<RecipeContent> =>
  recipe.lines.length > MAX_LINES
    ? fail(`Uma receita pode ter até ${MAX_LINES} ingredientes.`)
    : { ok: true, value: recipe };

export function contentOf(recipe: StoredRecipe | null): RecipeContent {
  if (!recipe) return EMPTY;
  const { yield: made, yieldPackageId, baseUnit, lines } = recipe;
  return { yield: made, yieldPackageId, baseUnit, lines };
}

// The arguments of save_recipe. Everything is said, the two marks of every
// line and each "Não sei" included: the database has nothing to assume.
export function toRows(content: RecipeContent) {
  return {
    recipe: {
      yield_quantity: content.yield.value,
      yield_status: content.yield.status,
      yield_package_id: content.yieldPackageId,
      base_unit: content.baseUnit,
    },
    lines: content.lines.map((one) => ({
      item_id: one.itemId,
      base_unit: one.baseUnit,
      quantity: one.quantity.value,
      quantity_status: one.quantity.status,
      before_cleaning: one.beforeCleaning,
      is_piece: one.isPiece,
    })),
  };
}

// ---------------------------------------------------------------------------
// The answer of before, in the field
// ---------------------------------------------------------------------------

// The stored number as people say it: 8,000 ml opens as 8 L. null when it is
// missing: the field opens empty.
export function typedBefore(
  { value, status }: StoredNumber,
  baseUnit: BaseUnit,
): (NumberAnswer & { readonly known: true }) | null {
  const number = value === null ? null : toFraction(value);
  if (!number) return null;
  const [, large] = unitsFor(baseUnit);
  const show = (text: string, unit: MeasureUnit) =>
    ({ known: true, text, unit, guess: status === "simulated" }) as const;
  if (large !== undefined) {
    const { factor } = MEASURES[large];
    const rounded = toFraction(toDecimal(divide(number, factor), 6))!;
    // Only when no digit is lost: confirming must not change the number.
    if (
      compare(number, factor) >= 0 &&
      compare(multiply(rounded, factor), number) === 0
    )
      return show(formatNumber(rounded), large);
  }
  return show(formatNumber(number), baseUnit);
}

// ---------------------------------------------------------------------------
// Loops
// ---------------------------------------------------------------------------

// The way from one preparation down to another, both included, or null. The
// database refuses a loop without saying where it is.
export function wayInside(
  fromId: string,
  toId: string,
  recipes: ReadonlyMap<string, Pick<RecipeContent, "lines">>,
): string[] | null {
  const cameFrom = new Map<string, string | null>([[fromId, null]]);
  // A Map is walked in order, also over what is put in it meanwhile.
  for (const id of cameFrom.keys()) {
    if (id === toId) {
      const way: string[] = [];
      for (let at: string | null = id; at !== null; at = cameFrom.get(at)!)
        way.unshift(at);
      return way;
    }
    for (const { itemId } of recipes.get(id)?.lines ?? [])
      if (!cameFrom.has(itemId)) cameFrom.set(itemId, id);
  }
  return null;
}
