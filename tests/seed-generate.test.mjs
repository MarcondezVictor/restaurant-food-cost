import assert from "node:assert/strict";
import test from "node:test";
import { createGenerator } from "../supabase/seed/generate.ts";

const take = (generator, n, fn) =>
  Array.from({ length: n }, () => fn(generator));

test("the same seed gives the same sequence", () => {
  const a = take(createGenerator(42), 20, (g) => g.next());
  const b = take(createGenerator(42), 20, (g) => g.next());
  assert.deepEqual(a, b);
});

test("another seed gives another sequence", () => {
  const a = take(createGenerator(1), 5, (g) => g.next());
  const b = take(createGenerator(2), 5, (g) => g.next());
  assert.notDeepEqual(a, b);
});

test("next() is in [0, 1)", () => {
  for (const value of take(createGenerator(7), 1000, (g) => g.next())) {
    assert.ok(value >= 0 && value < 1, String(value));
  }
});

test("between() stays in range, both ends included, with the decimals asked", () => {
  const values = take(createGenerator(3), 2000, (g) => g.between(10, 12, 2));
  for (const value of values) {
    assert.ok(value >= 10 && value <= 12, String(value));
    assert.equal(Math.round(value * 100) / 100, value);
  }
  const whole = take(createGenerator(3), 500, (g) => g.between(1, 3));
  assert.deepEqual([...new Set(whole)].sort(), [1, 2, 3]);
});

test("between() with min = max gives that value", () => {
  assert.equal(createGenerator(9).between(5, 5), 5);
});

test("between() refuses a range it cannot honor", () => {
  const g = createGenerator(1);
  assert.throws(() => g.between(3, 1));
  assert.throws(() => g.between(1.01, 1.09, 0));
  assert.throws(() => g.between(1, 2, -1));
});

test("pick() is deterministic and only returns list items", () => {
  const list = ["a", "b", "c"];
  const a = take(createGenerator(5), 50, (g) => g.pick(list));
  const b = take(createGenerator(5), 50, (g) => g.pick(list));
  assert.deepEqual(a, b);
  for (const item of a) assert.ok(list.includes(item));
  assert.throws(() => createGenerator(5).pick([]));
});

test("the seed must be an integer", () => {
  assert.throws(() => createGenerator(1.5));
});
