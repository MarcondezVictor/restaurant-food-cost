import assert from "node:assert/strict";
import test from "node:test";
import {
  add,
  compare,
  divide,
  multiply,
  toDecimal,
  toFraction,
} from "../modules/items/fraction.ts";

const f = (value) => {
  const read = toFraction(value);
  assert.ok(read, `${value} should be read`);
  return read;
};
const same = (a, b) => assert.equal(compare(a, b), 0);

test("numbers are read through their text", () => {
  assert.deepEqual(f(4.1), { top: 41n, bottom: 10n });
  assert.deepEqual(f("4.100000"), { top: 41n, bottom: 10n });
  assert.deepEqual(f(0), { top: 0n, bottom: 1n });
  assert.deepEqual(f("-0.5"), { top: -1n, bottom: 2n });
});

test("very small and very large numbers, written with an exponent", () => {
  assert.equal(String(0.0000001), "1e-7");
  assert.deepEqual(f(0.0000001), { top: 1n, bottom: 10_000_000n });
  assert.deepEqual(f(0.00000125), { top: 1n, bottom: 800_000n });
  assert.deepEqual(f("2.5E-3"), { top: 1n, bottom: 400n });
  assert.deepEqual(f(1e21), { top: 10n ** 21n, bottom: 1n });
  assert.deepEqual(f("1.5e1"), { top: 15n, bottom: 1n });
});

test("what is not a number is null", () => {
  for (const value of ["", " ", "1,5", "abc", "1.", ".5", "1e", NaN, Infinity])
    assert.equal(toFraction(value), null, String(value));
});

test("nothing is lost on the way", () => {
  same(multiply(divide(f(10), f(3)), f(3)), f(10));
  same(add(f(0.1), f(0.2)), f(0.3));
  same(divide(f(1), f(-4)), f(-0.25));
  assert.throws(() => divide(f(1), f(0)), RangeError);
});

test("half a cent goes up, where plain numbers fail", () => {
  assert.equal((0.35 * 4.1).toFixed(2), "1.43");
  assert.equal(toDecimal(multiply(f(0.35), f(4.1)), 2), "1.44");
  assert.equal(toDecimal(f(1.005), 2), "1.01");
  assert.equal(toDecimal(f(1.00499), 2), "1.00");
  assert.equal(toDecimal(f(-1.005), 2), "-1.01");
});

test("the text always has the decimals asked for", () => {
  assert.equal(toDecimal(f(0), 2), "0.00");
  assert.equal(toDecimal(f(0.05), 2), "0.05");
  assert.equal(toDecimal(f(-0.001), 2), "0.00");
  assert.equal(toDecimal(f(9.999), 2), "10.00");
  assert.equal(toDecimal(divide(f(10), f(3)), 6), "3.333333");
  assert.equal(toDecimal(f(2.5), 0), "3");
});
