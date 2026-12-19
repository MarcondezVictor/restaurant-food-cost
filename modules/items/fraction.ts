// Exact arithmetic for costs. Pure: no imports, so `node --test` loads it.
//
// A value is a fraction of two whole numbers, so 10 / 3 * 3 is exactly 10 and
// nothing is rounded on the way. Plain numbers lose cents: 0.35 * 4.1 is
// shown as 1.43, and the right answer is 1.44.
//
// BigInt(0) and not 0n: the TypeScript target (ES2017) has no such literal.

export type Fraction = {
  readonly top: bigint;
  // Always above zero: the sign is in `top`.
  readonly bottom: bigint;
};

const ZERO = BigInt(0);
const ONE = BigInt(1);
const TWO = BigInt(2);
const TEN = BigInt(10);

function reduce(top: bigint, bottom: bigint): Fraction {
  let a = top < ZERO ? -top : top;
  let b = bottom;
  while (b !== ZERO) [a, b] = [b, a % b];
  return { top: top / a, bottom: bottom / a };
}

// Reads a number through its text, so 4.1 is exactly 41/10. A very small or
// very large number becomes text with an exponent (1e-7), which is read too.
// Anything else (empty, "1,5", NaN, Infinity) is null.
export function toFraction(value: number | string): Fraction | null {
  const match = /^([+-]?)(\d+)(?:\.(\d+))?(?:e([+-]?\d{1,3}))?$/i.exec(
    String(value).trim(),
  );
  if (!match) return null;
  const [, sign, whole, decimals = "", exponent = "0"] = match;
  const digits = BigInt(whole + decimals);
  const top = sign === "-" ? -digits : digits;
  const shift = Number(exponent) - decimals.length;
  const scale = TEN ** BigInt(Math.abs(shift));
  return shift < 0 ? reduce(top, scale) : reduce(top * scale, ONE);
}

export function add(a: Fraction, b: Fraction): Fraction {
  return reduce(a.top * b.bottom + b.top * a.bottom, a.bottom * b.bottom);
}

export function multiply(a: Fraction, b: Fraction): Fraction {
  return reduce(a.top * b.top, a.bottom * b.bottom);
}

export function divide(a: Fraction, b: Fraction): Fraction {
  if (b.top === ZERO) throw new RangeError("division by zero");
  const top = a.top * b.bottom;
  const bottom = a.bottom * b.top;
  return bottom < ZERO ? reduce(-top, -bottom) : reduce(top, bottom);
}

// Below zero, zero or above zero, like the compare function of a sort.
export function compare(a: Fraction, b: Fraction): number {
  const difference = a.top * b.bottom - b.top * a.bottom;
  return difference < ZERO ? -1 : difference > ZERO ? 1 : 0;
}

// The only place that rounds: text with a fixed number of decimals, to show
// (2) or to store (6). Half goes up, away from zero: 1.435 is "1.44".
export function toDecimal(value: Fraction, decimals: number): string {
  const scale = TEN ** BigInt(decimals);
  const size = value.top < ZERO ? -value.top : value.top;
  const rounded = (size * scale * TWO + value.bottom) / (value.bottom * TWO);
  const digits = rounded.toString().padStart(decimals + 1, "0");
  const cut = digits.length - decimals;
  const text =
    decimals === 0 ? digits : `${digits.slice(0, cut)}.${digits.slice(cut)}`;
  return value.top < ZERO && rounded !== ZERO ? `-${text}` : text;
}
