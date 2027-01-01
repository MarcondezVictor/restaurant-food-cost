// What is entered as staff meal, courtesy or transfer: the steps and the checks
// (modules/cmv/entry.ts). What the database refuses is tested in pgTAP
// (food_cost.test.sql).
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  checkAmount,
  checkCost,
  checkDay,
  fits,
  howsOf,
  KINDS,
  readOutflow,
  stepOf,
} from "../modules/cmv/entry.ts";

const TODAY = "2026-12-21";
const ID = "aaaaaaaa-0000-4000-8000-000000000001";
const ITEM = "aaaaaaaa-0000-4000-8000-000000000002";
const lemon = {
  id: ITEM,
  name: "Lime",
  unit: "g",
  isMade: false,
  group: "food",
};
const step = (address, items = [lemon]) =>
  stepOf(new URLSearchParams(address), items);

test("one question on each step, until the number", () => {
  assert.deepEqual(step(""), { ask: "kind" });
  assert.deepEqual(step("tipo=staff_meal"), { ask: "how", kind: "staff_meal" });
  assert.deepEqual(step("tipo=staff_meal&como=item"), {
    ask: "item",
    kind: "staff_meal",
  });
  assert.deepEqual(step(`tipo=staff_meal&como=item&insumo=${ITEM}`), {
    ask: "quantity",
    kind: "staff_meal",
    item: lemon,
  });
  assert.deepEqual(step("tipo=courtesy&como=beverage"), {
    ask: "value",
    kind: "courtesy",
    group: "beverage",
  });
  assert.deepEqual(step("tipo=to_bar&como=value"), {
    ask: "value",
    kind: "to_bar",
    group: null,
  });
});

test("an address that makes no sense asks from the last good answer", () => {
  assert.equal(step("tipo=waste&como=item").ask, "kind");
  // A transfer has no group to say, and a staff meal has.
  assert.equal(step("tipo=to_bar&como=food").ask, "how");
  assert.equal(step("tipo=staff_meal&como=value").ask, "how");
  assert.equal(step(`tipo=staff_meal&como=item&insumo=${ID}`).ask, "item");
  // Food does not come from the bar, and with no group it is answered first.
  assert.equal(step(`tipo=to_kitchen&como=item&insumo=${ITEM}`).ask, "item");
  assert.equal(
    step(`tipo=to_bar&como=item&insumo=${ITEM}`, [{ ...lemon, group: null }])
      .ask,
    "item",
  );
});

test("a transfer leaves the group the ingredient has", () => {
  const goes = (kind) =>
    ["food", "beverage", null].map((group) => fits(kind, { group }));
  assert.deepEqual(goes("staff_meal"), [true, true, true]);
  assert.deepEqual(goes("courtesy"), [true, true, true]);
  // With no group it stays in the list, to be answered.
  assert.deepEqual(goes("to_bar"), [true, false, true]);
  assert.deepEqual(goes("to_kitchen"), [false, true, true]);
  for (const kind of KINDS) assert.equal(howsOf(kind)[0], "item");
});

test("the numbers, with what to do when they are wrong", () => {
  assert.deepEqual(checkCost("180"), { ok: true, value: "180.00" });
  assert.deepEqual(checkCost("1,038.50"), { ok: true, value: "1038.50" });
  assert.equal(checkCost(" ").message, "Type how much it cost.");
  assert.equal(checkCost("0").message, "The value must be more than zero.");
  assert.equal(checkCost("abc").ok, false);
  assert.equal(checkCost("1.234").ok, false);
  // A decimal comma is refused, never read as another number.
  assert.equal(checkCost("1,5").ok, false);
  assert.equal(checkCost("1.038,50").ok, false);
  assert.deepEqual(checkAmount("1.5", "kg"), {
    ok: true,
    value: "1500.000000",
  });
  assert.deepEqual(checkAmount("12", "un"), { ok: true, value: "12.000000" });
  assert.equal(checkAmount("", "kg").message, "Type how much left the stock.");
  assert.equal(checkAmount("0", "kg").ok, false);
  assert.equal(checkAmount("1001", "kg").ok, false);
});

test("the day: today, or any day before", () => {
  assert.ok(checkDay(TODAY, TODAY).ok);
  assert.ok(checkDay("2026-12-01", TODAY).ok);
  assert.match(checkDay("2026-12-22", TODAY).message, /has not come yet/);
  for (const bad of ["", "21/12/2026", "2026-02-31", "1999-12-31", null, 5])
    assert.equal(checkDay(bad, TODAY).message, "Choose a day.", String(bad));
});

const value = {
  id: ID,
  kind: "staff_meal",
  date: TODAY,
  group: "food",
  value: "180",
};
const amount = {
  id: ID,
  kind: "to_bar",
  date: TODAY,
  itemId: ITEM,
  unit: "kg",
  quantity: "2",
};

test("what the phone sends becomes what is stored", () => {
  assert.deepEqual(readOutflow(value, TODAY).value, {
    ...value,
    value: "180.00",
  });
  assert.deepEqual(readOutflow(amount, TODAY).value, {
    ...amount,
    unit: "g",
    quantity: "2000.000000",
  });
  // Nothing else goes along.
  assert.deepEqual(
    Object.keys(
      readOutflow({ ...value, created_by: ID, note: "x" }, TODAY).value,
    ).sort(),
    ["date", "group", "id", "kind", "value"],
  );
});

test("what cannot be read is refused", () => {
  for (const bad of [
    {},
    { ...value, id: "1" },
    { ...value, kind: "waste" },
    { ...value, group: "other" },
    { ...value, group: null },
    { ...value, value: 180 },
    { ...value, kind: "to_bar" },
    { ...value, date: "2026-12-22" },
    { ...amount, itemId: "x" },
    { ...amount, unit: "toString" },
    { ...amount, unit: "lb" },
    { ...amount, quantity: 2 },
    { ...amount, quantity: "-2" },
  ])
    assert.equal(readOutflow(bad, TODAY).ok, false, JSON.stringify(bad));
});
