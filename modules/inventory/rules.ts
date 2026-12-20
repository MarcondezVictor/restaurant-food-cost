// What a person types in a stock count, and what is calculated from it. Pure:
// only relative imports, so `node --test` loads it. Worked examples: section 8
// of docs/unit-cases.md.
import { weakestStatus } from "../../lib/data-status.ts";
import {
  add,
  compare,
  divide,
  multiply,
  toDecimal,
  toFraction,
} from "../items/fraction.ts";
import type { Fraction } from "../items/fraction.ts";
import { MEASURES, multiplyAmounts, packageSize } from "../items/rules.ts";
import { parseTyped } from "../items/text.ts";
import type { Amount, ItemPackage, MeasureUnit } from "../items/types.ts";
import { dayBefore, plain, ZERO } from "../purchases/rules.ts";
import type { CountAnswer, OutdatedPackage, StoredAmount } from "./types.ts";

type Checked<T> = { ok: true; value: T } | { ok: false; message: string };
const ok = <T>(value: T) => ({ ok: true, value }) as const;
const fail = (message: string) => ({ ok: false, message }) as const;

// The key of what is open or loose in an answer.
export const LOOSE = "loose";

export const FINISHED: CountAnswer = { [LOOSE]: "0" };

// The words of "Outro motivo", as in stock_count_lines.note.
export const MAX_NOTE = 120;

const MISSING: Amount = { value: null, status: "missing" };

// ---------------------------------------------------------------------------
// What is typed
// ---------------------------------------------------------------------------

// The same limit as stock_count_amounts.quantity.
const MAX_QUANTITY = toFraction("10000000")!;

// One field of the count. `unit` null: closed packages, always whole. An empty
// field is null: when another one is typed it counts as none, and alone it is
// "not counted", never zero.
export function checkAmount(
  text: string,
  unit: MeasureUnit | null,
): Checked<string | null> {
  if (text.trim() === "") return ok(null);
  const decimal = parseTyped(text);
  const typed = decimal === null ? null : toFraction(decimal);
  if (!typed)
    return fail("Escreva só o número, com vírgula se precisar, como 1,5.");
  const value = multiply(typed, MEASURES[unit ?? "un"].factor);
  if (compare(value, MAX_QUANTITY) > 0)
    return fail("Essa quantidade é grande demais. Confira os números.");
  const quantity = plain(value);
  if (unit === null && quantity.includes("."))
    return fail(
      "Conte só as embalagens fechadas. O que está aberto vai no outro campo.",
    );
  return compare(toFraction(quantity)!, value) === 0
    ? ok(quantity)
    : fail("Esse número tem casas demais depois da vírgula.");
}

// ---------------------------------------------------------------------------
// In base units
// ---------------------------------------------------------------------------

// With the packages of now. The database calculates the one that is stored
// (stock_count_amounts_base_quantity); this one is for the screen. None of a
// package is none, whatever its size.
export function amountInBase(
  quantity: string,
  packageId: string | null,
  packages: readonly ItemPackage[],
): Amount {
  const typed = toFraction(quantity);
  if (!typed) return MISSING;
  if (packageId === null || compare(typed, ZERO) === 0)
    return { value: typed, status: "real" };
  return multiplyAmounts(
    { value: typed, status: "real" },
    packageSize(packageId, packages),
  );
}

// Everything of one item in one place. null: not counted. One size that nobody
// knows makes the whole item missing, never a smaller number that looks right
// (stock_count_line_totals).
export function countedInBase(
  answer: CountAnswer,
  packages: readonly ItemPackage[],
): Amount | null {
  const amounts = Object.entries(answer).map(([key, quantity]) =>
    amountInBase(quantity, key === LOOSE ? null : key, packages),
  );
  if (amounts.length === 0) return null;
  let total: Fraction = ZERO;
  for (const one of amounts) {
    if (one.value === null) return MISSING;
    total = add(total, one.value);
  }
  const status = weakestStatus(amounts.map((one) => one.status));
  return status === "missing" ? MISSING : { value: total, status };
}

// Packages corrected after they were counted: the count keeps the size it was
// saved with, and the screen offers the new one. An amount with no quantity in
// base units is not old: it gets one when somebody answers the size.
export function outdatedPackages(
  amounts: readonly StoredAmount[],
  packages: readonly ItemPackage[],
): OutdatedPackage[] {
  return amounts.flatMap(({ packageId, quantity, base }) => {
    if (packageId === null || base.value === null) return [];
    const counted = toFraction(quantity);
    const stored =
      typeof base.value === "object" ? base.value : toFraction(base.value);
    const now = amountInBase(quantity, packageId, packages).value;
    if (!counted || !stored || !now || compare(counted, ZERO) === 0) return [];
    // What is stored has 6 decimals, so this one is cut at the same place.
    if (compare(toFraction(toDecimal(now, 6))!, stored) === 0) return [];
    return [
      {
        packageId,
        then: plain(divide(stored, counted)),
        now: plain(divide(now, counted)),
      },
    ];
  });
}

// ---------------------------------------------------------------------------
// The day
// ---------------------------------------------------------------------------

// A count is the stock at the end of a day, today or yesterday. One that was
// left open since before that mixes two days: ask before going on.
export function isLeftOpen(countDate: string, today: string): boolean {
  return countDate < dayBefore(today);
}
