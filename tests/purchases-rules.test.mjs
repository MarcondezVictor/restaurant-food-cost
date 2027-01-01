// What is typed in an invoice and what is calculated from it
// (modules/purchases/rules.ts). Cases: docs/unit-cases.md.
import assert from "node:assert/strict";
import { test } from "node:test";
import { toDecimal } from "../modules/items/fraction.ts";
import {
  ARRIVAL_DAYS,
  baseQuantity,
  checkArrivalDate,
  checkDescription,
  checkExtra,
  checkInvoiceDate,
  checkInvoiceNumber,
  checkLineDiscount,
  checkLineValue,
  checkTotal,
  dayBefore,
  dayOf,
  lastPrice,
  netTotal,
  readMoney,
} from "../modules/purchases/rules.ts";

const real = (value) => ({ value, status: "real" });
const EGG = {
  baseUnit: "un",
  unitSize: { value: null, status: "missing", unit: null },
};
const box = (eggs) => [{ id: "box", quantity: real(eggs), ofPackageId: null }];
const boxes = (quantity, packages) =>
  baseQuantity({ quantity, packageId: "box", looseUnit: null }, EGG, packages);
const shown = ({ value, status }, decimals) => [
  value && toDecimal(value, decimals),
  status,
];
// As the database keeps it on the line.
const stored = (amount) => ({
  baseQuantity: amount.value && toDecimal(amount.value, 6),
  baseQuantityStatus: amount.status,
});
const paid = (total, base, extra = {}) => ({
  invoiceDate: "2026-12-15",
  state: "checked",
  total,
  ...base,
  ...extra,
});

test("5a. purchase before the change", () => {
  const line = stored(boxes("2", box(12)));
  assert.deepEqual(line, {
    baseQuantity: "24.000000",
    baseQuantityStatus: "real",
  });
  assert.deepEqual(shown(lastPrice([paid("19.20", line)]), 2), [
    "0.80",
    "real",
  ]);
});

test("5b. same line after the change", () => {
  // Only what is on the line is read: the box is not looked at again.
  const line = stored(boxes("2", box(12)));
  const now = stored(boxes("2", box(10)));
  assert.notDeepEqual(line, now);
  assert.deepEqual(shown(lastPrice([paid("19.20", line)]), 2), [
    "0.80",
    "real",
  ]);
});

test("5c. purchase after the change", () => {
  const line = stored(boxes("2", box(10)));
  assert.equal(line.baseQuantity, "20.000000");
  assert.deepEqual(shown(lastPrice([paid("19.20", line)]), 2), [
    "0.96",
    "real",
  ]);
});

test("7a. net price", () => {
  const net = netTotal({ value: "576.00", discount: "14.40" });
  assert.equal(toDecimal(net, 2), "561.60");
  assert.deepEqual(
    shown(lastPrice([paid("561.60", stored(boxes("2", box(360))))]), 2),
    ["0.78", "real"],
  );
});

test("7d. invoice not checked", () => {
  const line = stored(boxes("2", box(360)));
  assert.deepEqual(
    shown(lastPrice([paid("561.60", line, { state: "to_check" })]), 2),
    ["0.78", "informed"],
  );
  // One of the two purchases of the day is enough.
  assert.equal(
    lastPrice([
      paid("288.00", line),
      paid("288.00", line, { state: "to_check" }),
    ]).status,
    "informed",
  );
});

test("a line whose quantity nobody knows leaves the item with no price", () => {
  const line = stored(
    boxes("2", [
      { ...box(1)[0], quantity: { value: null, status: "missing" } },
    ]),
  );
  assert.deepEqual(line, { baseQuantity: null, baseQuantityStatus: "missing" });
  assert.equal(lastPrice([paid("10.00", line)]).status, "missing");
});

test("loose: by weight, and by weight of something used by the unit", () => {
  const loose = (quantity, looseUnit, item) =>
    shown(baseQuantity({ quantity, packageId: null, looseUnit }, item, []), 6);
  assert.deepEqual(loose("1500", "g", { baseUnit: "g", unitSize: null }), [
    "1500.000000",
    "real",
  ]);
  const weighed = {
    baseUnit: "un",
    unitSize: { value: 150, status: "informed", unit: "g" },
  };
  assert.deepEqual(loose("6000", "g", weighed), ["40.000000", "informed"]);
  assert.deepEqual(loose("6000", "ml", weighed), [null, "missing"]);
  assert.deepEqual(loose("6000", "g", EGG), [null, "missing"]);
});

test("money is read the way people type it, and never rounded", () => {
  const read = (text) => readMoney(text).value ?? null;
  assert.equal(read("1,038.00"), "1038.00");
  assert.equal(read("1038"), "1038.00");
  assert.equal(read("12.50"), "12.50");
  assert.equal(read("0.5"), "0.50");
  assert.equal(read("9,999,999.99"), "9999999.99");
  // A decimal comma is refused, never read as another number.
  for (const bad of [
    "",
    "R$ 5",
    "-5",
    "1.005",
    "10,000,000.00",
    "abc",
    "0,5",
    "1.038,00",
  ])
    assert.equal(read(bad), null, bad);
});

test("what is empty or too much says what to do", () => {
  assert.match(checkTotal(" ").message, /Type the invoice total/);
  assert.match(checkTotal("0").message, /more than zero/);
  assert.match(checkLineValue("").message, /free, type 0/);
  assert.deepEqual(checkLineValue("0"), { ok: true, value: "0.00" });
  assert.deepEqual(checkExtra(""), { ok: true, value: "0.00" });
  assert.deepEqual(checkLineDiscount("10", "10.00"), {
    ok: true,
    value: "10.00",
  });
  assert.match(
    checkLineDiscount("10.01", "10.00").message,
    /more than the line value/,
  );
});

test("an invoice number has no dots, no zeros on the left, and fits no document", () => {
  const read = (text) => checkInvoiceNumber(text);
  assert.deepEqual(read("001.234"), { ok: true, value: "1234" });
  assert.deepEqual(read(" 123 456 789 "), { ok: true, value: "123456789" });
  for (const none of ["", "  ", "000"])
    assert.deepEqual(read(none), { ok: true, value: null });
  // Phone, CPF, CNPJ, access key.
  for (const size of [10, 11, 14, 44])
    assert.match(read("1".repeat(size)).message, /up to 9 digits/);
  assert.equal(read("12-A").ok, false);
});

test("today is the day in the restaurant, also near midnight", () => {
  // 22:00 in São Paulo: already the 16th in UTC.
  assert.equal(dayOf(new Date("2026-12-16T01:00:00Z")), "2026-12-15");
  assert.equal(dayOf(new Date("2026-12-16T02:59:59Z")), "2026-12-15");
  assert.equal(dayOf(new Date("2026-12-16T03:00:00Z")), "2026-12-16");
  assert.equal(dayBefore("2026-03-01"), "2026-02-28");
  assert.equal(dayBefore("2027-01-01"), "2026-12-31");
});

test("an invoice is from today or before", () => {
  const today = dayOf(new Date("2026-12-16T01:00:00Z"));
  assert.equal(checkInvoiceDate("2026-12-15", today).ok, true);
  assert.match(
    checkInvoiceDate("2026-12-16", today).message,
    /has not come yet/,
  );
  for (const bad of [
    "2026-02-31",
    "2026-13-01",
    "15/12/2026",
    "0026-12-15",
    "",
    null,
  ])
    assert.match(
      checkInvoiceDate(bad, today).message,
      /Check the invoice date/,
    );
});

test("the goods arrived on the invoice date, or up to 31 days away from it (10x, 10y)", () => {
  const today = dayOf(new Date("2026-12-31T01:00:00Z"));
  assert.equal(today, "2026-12-30");
  const arrival = (day, invoice = "2026-12-28") =>
    checkArrivalDate(day, invoice, today);
  assert.deepEqual(arrival(null), { ok: true, value: null });
  assert.deepEqual(arrival("2026-12-28"), { ok: true, value: null });
  assert.deepEqual(arrival("2026-12-30"), { ok: true, value: "2026-12-30" });
  assert.deepEqual(arrival("2026-12-26"), { ok: true, value: "2026-12-26" });
  assert.equal(ARRIVAL_DAYS, 31);
  assert.equal(arrival("2026-11-27").ok, true);
  assert.match(arrival("2026-11-26").message, /more than 31 days/);
  assert.equal(arrival("2026-12-30", "2026-11-29").ok, true);
  assert.match(
    arrival("2026-12-30", "2026-11-28").message,
    /more than 31 days/,
  );
  // The day of São Paulo: at 22:00 there it is already tomorrow in UTC.
  assert.match(arrival("2026-12-31").message, /has not come yet/);
  for (const bad of ["2026-02-31", "30/12/2026", "", 20261230])
    assert.match(arrival(bad).message, /Check the day the goods/);
});

test("what is not an item is described, with no document in it", () => {
  assert.deepEqual(checkDescription("  Cleaning \n product "), {
    ok: true,
    value: "Cleaning product",
  });
  assert.equal(checkDescription("Cup 200 ml, 25 un").ok, true);
  assert.equal(checkDescription(" ").ok, false);
  assert.equal(checkDescription("a".repeat(121)).ok, false);
  assert.match(checkDescription("Joe 91234-5678").message, /phone/);
});
