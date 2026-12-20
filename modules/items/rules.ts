// Conversion and cost rules (ADR 0002, ADR 0012). Pure: only relative
// imports, so `node --test` loads it. Worked examples: docs/unit-cases.md.
//
// Every result is an Amount: a value with the weakest status of the inputs it
// used, or no value and "missing". Nothing is rounded here; toDecimal() in
// fraction.ts rounds to show or to store.
import { weakestStatus } from "../../lib/data-status.ts";
import type { DataStatus } from "../../lib/data-status.ts";
import { add, compare, divide, multiply, toFraction } from "./fraction.ts";
import type { Fraction } from "./fraction.ts";
import type {
  Amount,
  BaseUnit,
  CostBasis,
  CostData,
  Input,
  Item,
  ItemPackage,
  MeasureUnit,
  Purchase,
} from "./types.ts";

const ZERO: Fraction = { top: BigInt(0), bottom: BigInt(1) };
const ONE: Fraction = { top: BigInt(1), bottom: BigInt(1) };
const HUNDRED: Fraction = { top: BigInt(100), bottom: BigInt(1) };
const THOUSAND: Fraction = { top: BigInt(1000), bottom: BigInt(1) };
const MAX_LOSS: Fraction = { top: BigInt(90), bottom: BigInt(1) };

const MISSING: Amount = { value: null, status: "missing" };

// A loop can never be calculated or filled in, so it is an error and not
// "missing". `ids` are the rows in the loop, in order.
export class CycleError extends Error {
  readonly ids: readonly string[];

  constructor(ids: readonly string[], names: readonly string[]) {
    super(`cycle: ${[...names, names[0]].join(" > ")}`);
    this.name = "CycleError";
    this.ids = ids;
  }
}

// ---------------------------------------------------------------------------
// Amounts
// ---------------------------------------------------------------------------

function amount(value: Fraction, statuses: readonly DataStatus[]): Amount {
  const status = weakestStatus(statuses);
  return status === "missing" ? MISSING : { value, status };
}

// An input that contradicts itself or is out of range counts as unknown, so
// it never becomes a cost. The database refuses these values too.
function read(input: Input, isValid: (value: Fraction) => boolean): Amount {
  if (input.value === null) return MISSING;
  const value =
    typeof input.value === "object" ? input.value : toFraction(input.value);
  return value && isValid(value) ? amount(value, [input.status]) : MISSING;
}

const aboveZero = (value: Fraction) => compare(value, ZERO) > 0;
const zeroOrMore = (value: Fraction) => compare(value, ZERO) >= 0;
const validLoss = (value: Fraction) =>
  zeroOrMore(value) && compare(value, MAX_LOSS) <= 0;

// Packages × size of one, portions × portion size, quantity × unit cost.
export function multiplyAmounts(a: Input, b: Input): Amount {
  const left = read(a, zeroOrMore);
  const right = read(b, zeroOrMore);
  if (left.value === null || right.value === null) return MISSING;
  return amount(multiply(left.value, right.value), [left.status, right.status]);
}

function divideAmounts(a: Amount, b: Amount): Amount {
  if (a.value === null || b.value === null) return MISSING;
  return amount(divide(a.value, b.value), [a.status, b.status]);
}

// With nothing to add the result is missing, never zero.
function sum(amounts: readonly Amount[]): Amount {
  let total = ZERO;
  for (const one of amounts) {
    if (one.value === null) return MISSING;
    total = add(total, one.value);
  }
  return amount(
    total,
    amounts.map((one) => one.status),
  );
}

// ---------------------------------------------------------------------------
// Conversion
// ---------------------------------------------------------------------------

// Size of one package in base units: the quantities multiplied down to the
// base unit. `packages` are the packages of one item, archived ones included.
export function packageSize(
  packageId: string,
  packages: readonly ItemPackage[],
): Amount {
  const byId = new Map(packages.map((one) => [one.id, one]));
  const seen: string[] = [];
  let size: Amount = { value: ONE, status: "real" };
  let current: string | null = packageId;
  while (current !== null) {
    if (seen.includes(current)) {
      const loop = seen.slice(seen.indexOf(current));
      throw new CycleError(loop, loop);
    }
    seen.push(current);
    const found: ItemPackage | undefined = byId.get(current);
    if (!found) return MISSING;
    // No early return on an unknown quantity: a loop further down still counts.
    size = multiplyAmounts(size, read(found.quantity, aboveZero));
    current = found.ofPackageId;
  }
  return size;
}

// What a person may type, in base units.
export const MEASURES: Record<
  MeasureUnit,
  { base: BaseUnit; factor: Fraction }
> = {
  g: { base: "g", factor: ONE },
  kg: { base: "g", factor: THOUSAND },
  ml: { base: "ml", factor: ONE },
  L: { base: "ml", factor: THOUSAND },
  un: { base: "un", factor: ONE },
};

// A quantity in g, kg, ml, L or un, in base units of the item. Weight or
// volume of an item in "un" goes through the size of one unit. There is no
// density: g of an item in ml is missing.
export function measureInBase(
  quantity: Input,
  unit: MeasureUnit,
  item: Pick<Item, "baseUnit" | "unitSize">,
): Amount {
  const { base, factor } = MEASURES[unit];
  const measured = multiplyAmounts(quantity, { value: factor, status: "real" });
  if (base === item.baseUnit) return measured;
  if (item.baseUnit !== "un" || item.unitSize?.unit !== base) return MISSING;
  return divideAmounts(measured, read(item.unitSize, aboveZero));
}

// ---------------------------------------------------------------------------
// Cost of a bought item, per base unit, before its loss
// ---------------------------------------------------------------------------

// Weighted by quantity. One purchase without price or quantity makes the
// average missing: leaving it out would show a number that looks complete.
// Free goods (a known total of 0) count and lower the average.
export function averageCost(purchases: readonly Purchase[]): Amount {
  return divideAmounts(
    sum(purchases.map((one) => read(one.netTotal, zeroOrMore))),
    sum(purchases.map((one) => read(one.quantity, aboveZero))),
  );
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

// The weighted average of the last day, so the order of typing never matters.
// Free goods are skipped: they do not say what the next purchase will cost.
// If every purchase was free, there is no last price: missing.
export function lastCost(purchases: readonly Purchase[]): Amount {
  const paid = purchases.filter((one) => {
    const total = read(one.netTotal, zeroOrMore);
    return total.value === null || aboveZero(total.value);
  });
  // Without a day it could be the last one, and nobody can tell.
  if (paid.some((one) => !DAY.test(one.date))) return MISSING;
  const last = paid.reduce((day, one) => (one.date > day ? one.date : day), "");
  return averageCost(paid.filter((one) => one.date === last));
}

// ---------------------------------------------------------------------------
// Cost of any item
// ---------------------------------------------------------------------------

function afterLoss(cost: Amount, loss: Input): Amount {
  const percent = read(loss, validLoss);
  if (percent.value === null) return MISSING;
  const kept: Amount = {
    value: divide(
      add(HUNDRED, { top: -percent.value.top, bottom: percent.value.bottom }),
      HUNDRED,
    ),
    status: percent.status,
  };
  return divideAmounts(cost, kept);
}

// Per base unit and before the loss of the item itself. The losses of the
// inputs of a preparation count in stock too (ADR 0012, rule 6), except the
// ones that are already in its yield (rule 2).
function createCosts(data: CostData, basis: CostBasis) {
  const done = new Map<string, Amount>();

  function batch(itemId: string, path: readonly string[]): Amount {
    if (path.includes(itemId)) {
      const loop = path.slice(path.indexOf(itemId));
      throw new CycleError(
        loop,
        loop.map((id) => data.items.get(id)?.name ?? id),
      );
    }
    const inside = [...path, itemId];
    // Every line is calculated, even after a missing one: a loop is refused
    // whether or not the rest is known.
    return sum(
      (data.recipes.get(itemId)?.lines ?? []).map((line) => {
        const input = data.items.get(line.itemId);
        if (!input) return MISSING;
        const cost = unit(line.itemId, inside);
        return multiplyAmounts(
          read(line.quantity, aboveZero),
          line.beforeCleaning ? cost : afterLoss(cost, input.loss),
        );
      }),
    );
  }

  function unit(itemId: string, path: readonly string[]): Amount {
    const known = done.get(itemId);
    if (known) return known;
    const item = data.items.get(itemId);
    if (!item) return MISSING;
    let cost: Amount;
    if (item.kind === "prepared") {
      const total = batch(itemId, path);
      const recipe = data.recipes.get(itemId);
      cost = recipe
        ? divideAmounts(total, read(recipe.yield, aboveZero))
        : MISSING;
    } else {
      const purchases = data.purchases.get(itemId) ?? [];
      cost = basis === "last" ? lastCost(purchases) : averageCost(purchases);
    }
    done.set(itemId, cost);
    return cost;
  }

  return { batch, unit };
}

// Cost of the whole recipe of a preparation, before dividing by its yield.
export function batchCost(
  itemId: string,
  data: CostData,
  basis: CostBasis,
): Amount {
  return createCosts(data, basis).batch(itemId, []);
}

// What one base unit costs when it goes into a recipe or a dish: last
// purchase, with the loss of the item.
export function costInRecipe(itemId: string, data: CostData): Amount {
  const item = data.items.get(itemId);
  if (!item) return MISSING;
  return afterLoss(createCosts(data, "last").unit(itemId, []), item.loss);
}

// What one base unit costs, without the loss of the item itself.
export function unitCost(
  itemId: string,
  data: CostData,
  basis: CostBasis,
): Amount {
  return createCosts(data, basis).unit(itemId, []);
}

// What one base unit is worth on the shelf: weighted average all the way
// down, without the loss of the item itself, which was not thrown away yet.
export function costInStock(itemId: string, data: CostData): Amount {
  return unitCost(itemId, data, "average");
}
