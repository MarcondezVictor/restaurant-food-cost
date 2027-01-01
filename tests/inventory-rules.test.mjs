// What is typed in a stock count and what is calculated from it
// (modules/inventory/rules.ts). Cases: docs/unit-cases.md.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  checkAmount,
  countedInBase,
  FINISHED,
  isLeftOpen,
  outdatedPackages,
} from "../modules/inventory/rules.ts";
import { toDecimal } from "../modules/items/fraction.ts";

const pack = (id, value, status = "real", ofPackageId = null) => ({
  id,
  quantity: { value, status },
  ofPackageId,
});
const EGGS = [pack("tray", 30, "simulated"), pack("box", 12, "real", "tray")];
const YOGHURT = [pack("box20", 20), pack("box24", 24)];
const OIL = [pack("bottle", null, "missing"), pack("can", 500)];

const shown = (amount) =>
  amount && [amount.value && toDecimal(amount.value, 1), amount.status];
const counted = (answer, packages) => shown(countedInBase(answer, packages));

test("5d. count before the change", () => {
  const box = (eggs) => [pack("box", eggs)];
  assert.deepEqual(counted({ box: "3" }, box(12)), ["36.0", "real"]);
  // The line keeps 36; the screen knows that the box is another one now.
  const line = {
    packageId: "box",
    quantity: "3",
    base: { value: "36", status: "real" },
  };
  assert.deepEqual(outdatedPackages([line], box(12)), []);
  assert.deepEqual(outdatedPackages([line], box(10)), [
    { packageId: "box", then: "12", now: "10" },
  ]);
});

test("5e. status kept on the line", () => {
  const ladle = (size, status) => [pack("ladle", size, status)];
  assert.deepEqual(counted({ ladle: "10" }, ladle(60, "simulated")), [
    "600.0",
    "simulated",
  ]);
  const line = {
    packageId: "ladle",
    quantity: "10",
    base: { value: "600", status: "simulated" },
  };
  assert.deepEqual(outdatedPackages([line], ladle(70, "real")), [
    { packageId: "ladle", then: "60", now: "70" },
  ]);
});

test("8a. box, tray and loose", () => {
  assert.deepEqual(counted({ box: "1", tray: "3", loose: "4" }, EGGS), [
    "454.0",
    "simulated",
  ]);
});

test("8b. two sizes of box", () => {
  assert.deepEqual(counted({ box20: "2", box24: "1" }, YOGHURT), [
    "64.0",
    "real",
  ]);
});

test("8c. one size unknown makes the whole item missing", () => {
  assert.deepEqual(counted({ bottle: "2", can: "3" }, OIL), [null, "missing"]);
  assert.deepEqual(counted({ can: "3" }, OIL), ["1500.0", "real"]);
});

test("8d. none is none, whatever the size", () => {
  assert.deepEqual(counted({ bottle: "0" }, OIL), ["0.0", "real"]);
  assert.deepEqual(counted({ bottle: "0", can: "1" }, OIL), ["500.0", "real"]);
  assert.deepEqual(counted(FINISHED, OIL), ["0.0", "real"]);
  // None of a guessed tray is not a guess.
  assert.deepEqual(counted({ tray: "0", loose: "4" }, EGGS), ["4.0", "real"]);
});

test("8e. not counted is not zero", () => {
  assert.equal(countedInBase({}, EGGS), null);
});

test("8g. package corrected later", () => {
  const amounts = [
    {
      packageId: "box",
      quantity: "1",
      base: { value: "360", status: "simulated" },
    },
    {
      packageId: "tray",
      quantity: "3",
      base: { value: "90", status: "simulated" },
    },
    { packageId: null, quantity: "4", base: { value: "4", status: "real" } },
  ];
  assert.deepEqual(outdatedPackages(amounts, EGGS), []);
  assert.deepEqual(
    outdatedPackages(amounts, [EGGS[0], pack("box", 10, "real", "tray")]),
    [{ packageId: "box", then: "360", now: "300" }],
  );
});

test("a size that was missing, or none of a package, is not old", () => {
  const amounts = [
    {
      packageId: "bottle",
      quantity: "2",
      base: { value: null, status: "missing" },
    },
    { packageId: "can", quantity: "0", base: { value: "0", status: "real" } },
  ];
  assert.deepEqual(
    outdatedPackages(amounts, [pack("bottle", 250), pack("can", 400)]),
    [],
  );
});

test("what is typed in a field", () => {
  const value = (text, unit) => {
    const result = checkAmount(text, unit);
    return result.ok ? result.value : "refused";
  };
  assert.equal(value("3", null), "3");
  assert.equal(value("1.5", "kg"), "1500");
  assert.equal(value("1,500", "g"), "1500");
  // A decimal comma is refused, never read as another number.
  assert.equal(value("1,5", "kg"), "refused");
  assert.equal(value("500", "ml"), "500");
  assert.equal(value("0", null), "0");
  assert.equal(value("0.0", "kg"), "0");
  assert.equal(value("  ", null), null);
  assert.equal(value("1.5", null), "refused");
  assert.equal(value("three", null), "refused");
  assert.equal(value("-1", "g"), "refused");
  assert.equal(value("NaN", "g"), "refused");
  assert.equal(value("0.0000001", "g"), "refused");
});

test("the limit of a number is the one of the database", () => {
  assert.deepEqual(checkAmount("10000000", null), {
    ok: true,
    value: "10000000",
  });
  assert.equal(checkAmount("10000001", null).ok, false);
  assert.deepEqual(checkAmount("10000", "kg"), { ok: true, value: "10000000" });
  assert.equal(checkAmount("10000.001", "kg").ok, false);
});

test("a count left open: older than yesterday", () => {
  assert.equal(isLeftOpen("2026-12-21", "2026-12-21"), false);
  assert.equal(isLeftOpen("2026-12-20", "2026-12-21"), false);
  assert.equal(isLeftOpen("2026-12-19", "2026-12-21"), true);
  assert.equal(isLeftOpen("2026-12-31", "2027-01-01"), false);
  assert.equal(isLeftOpen("2026-12-30", "2027-01-01"), true);
});
