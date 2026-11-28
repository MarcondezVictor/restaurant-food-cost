// Deterministic numbers for the synthetic seed. Pure: no I/O, only relative
// imports, so `node --test` loads it (tests/seed-generate.test.mjs).
//
// The same seed always gives the same sequence, so `npm run seed` writes the
// same numbers every time. Ranges are written in the seed code, invented and
// round, never taken from a real restaurant (ADR 0004). The first ranges come
// with R7 (items and prices).

export type Generator = {
  // A number in [0, 1).
  next(): number;
  // A number between min and max (both included), rounded to `decimals`.
  between(min: number, max: number, decimals?: number): number;
  // One element of a non-empty list.
  pick<T>(list: readonly T[]): T;
};

// mulberry32: small, fast and good enough for synthetic data (not for
// anything secret).
export function createGenerator(seed: number): Generator {
  if (!Number.isInteger(seed)) throw new Error("seed must be an integer");
  let state = seed >>> 0;

  function next(): number {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  function between(min: number, max: number, decimals = 0): number {
    if (!(min <= max)) throw new Error("min must be at most max");
    if (!Number.isInteger(decimals) || decimals < 0) {
      throw new Error("decimals must be a whole number, 0 or more");
    }
    const factor = 10 ** decimals;
    const low = Math.ceil(min * factor);
    const high = Math.floor(max * factor);
    if (low > high) throw new Error("no value with these decimals in range");
    return (low + Math.floor(next() * (high - low + 1))) / factor;
  }

  function pick<T>(list: readonly T[]): T {
    if (list.length === 0) throw new Error("pick needs a non-empty list");
    return list[Math.floor(next() * list.length)];
  }

  return { next, between, pick };
}
