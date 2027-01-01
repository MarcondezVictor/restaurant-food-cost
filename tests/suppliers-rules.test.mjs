// Names, ways of selling and marks of the suppliers (modules/suppliers/rules.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import { fromRow } from "../modules/items/stored.ts";
import {
  alreadyThere,
  checkInvoiceName,
  checkSupplierName,
  looseUnits,
  missingSize,
  productLine,
  productsLine,
  soldInNotes,
  toProduct,
  wayOfNew,
  waysOf,
} from "../modules/suppliers/rules.ts";

test("a supplier name is cleaned, and refused when empty or too long", () => {
  assert.deepEqual(checkSupplierName("  Saturday \t  market "), {
    ok: true,
    value: "Saturday market",
  });
  assert.equal(checkSupplierName(" \n ").ok, false);
  assert.equal(checkSupplierName("a".repeat(120)).ok, true);
  assert.equal(checkSupplierName("a".repeat(121)).ok, false);
});

test("eight digits or more look like a phone, CPF or CNPJ", () => {
  for (const typed of [
    "91234-5678",
    "Joe 11 91234 5678",
    "000.000.000-00",
    "00.000.000/0000-00",
  ])
    assert.match(checkSupplierName(typed).message, /phone, CPF or CNPJ/);
  assert.equal(checkSupplierName("Wholesale 24 hours 12345").ok, true);
});

test("an empty invoice name means nobody knows it yet", () => {
  assert.deepEqual(checkInvoiceName("  "), { ok: true, value: null });
  assert.deepEqual(checkInvoiceName(" WHITE  EGGS BOX 360 "), {
    ok: true,
    value: "WHITE EGGS BOX 360",
  });
  assert.equal(checkInvoiceName("a".repeat(121)).ok, false);
});

test("how many products", () => {
  assert.deepEqual([0, 1, 3].map(productsLine), [
    "No products yet",
    "1 product",
    "3 products",
  ]);
});

test("an item used by the unit can also be sold by weight or by volume", () => {
  const units = (baseUnit, unitSizeUnit) =>
    looseUnits({ baseUnit, unitSizeUnit });
  assert.deepEqual(units("un", null), ["un", "g"]);
  assert.deepEqual(units("un", "g"), ["un", "g"]);
  assert.deepEqual(units("un", "ml"), ["un", "ml"]);
  assert.deepEqual(units("g", null), ["g"]);
  assert.deepEqual(units("ml", null), ["ml"]);
});

test("the weight of one unit is missing only when it is needed", () => {
  const banana = { baseUnit: "un", unitSizeUnit: null };
  assert.equal(missingSize(banana, "g"), "Missing the weight of 1 unit");
  assert.equal(missingSize(banana, "un"), null);
  assert.equal(missingSize(banana, null), null);
  assert.equal(missingSize({ ...banana, unitSizeUnit: "g" }, "g"), null);
  // The size was given as a volume later: there is no density to convert.
  assert.equal(
    missingSize({ ...banana, unitSizeUnit: "ml" }, "g"),
    "Missing the weight of 1 unit",
  );
  assert.equal(
    missingSize({ ...banana, unitSizeUnit: "g" }, "ml"),
    "Missing the volume of 1 unit",
  );
  assert.equal(missingSize({ baseUnit: "g", unitSizeUnit: null }, "g"), null);
});

const pack = (id, name, quantity, inside = null, archived_at = null) => ({
  id,
  name,
  quantity,
  quantity_status: quantity === null ? "missing" : "real",
  of_package_id: inside,
  archived_at,
});
const eggs = (packages, count = null) =>
  fromRow({
    id: "ovo",
    name: "Egg",
    kind: "purchased",
    item_group: "food",
    base_unit: "un",
    unit_size: null,
    unit_size_unit: null,
    unit_size_status: "missing",
    loss_percent: 0,
    loss_status: "informed",
    count_package_id: count,
    archived_at: null,
    packages,
  });
const sold = (way, archived = false) => ({ itemId: "ovo", way, archived });

test("the options are the packages and the loose ones, and what is sold is marked", () => {
  const item = eggs([
    pack("tray", "Tray", 30),
    pack("box", "Box", 12, "tray"),
    pack("bag", "Bag", null),
  ]);
  const options = waysOf(item, [
    sold({ packageId: "box", looseUnit: null }),
    sold({ packageId: "tray", looseUnit: null }, true),
    sold({ packageId: null, looseUnit: "g" }),
    { ...sold({ packageId: "bag", looseUnit: null }), itemId: "other" },
  ]);
  assert.deepEqual(
    options.map(({ label, line, sold }) => [label, line, sold]),
    [
      ["Bag", "Quantity missing", false],
      ["Box", "12 trays", true],
      ["Tray", "30 units", false],
      ["Loose, by the unit", null, false],
      ["Loose, by the kilo", null, true],
    ],
  );
});

test("an archived package is not offered, even while the item still counts in it", () => {
  const item = eggs([pack("tray", "Tray", 30, null, "2026-01-01")], "tray");
  assert.equal(item.packages.length, 1);
  assert.deepEqual(
    waysOf(item, []).map((one) => one.label),
    ["Loose, by the unit", "Loose, by the kilo"],
  );
});

test("a new item arrives in its outer package, and only a real doubt is asked", () => {
  const boxed = eggs([
    pack("tray", "Tray", 30),
    pack("box", "Box", 12, "tray"),
  ]);
  assert.deepEqual(wayOfNew({ baseUnit: "un", resale: false }, boxed), {
    packageId: "box",
    looseUnit: null,
  });
  const loose = (baseUnit, resale = false) =>
    wayOfNew({ baseUnit, resale }, eggs([]));
  assert.deepEqual(loose("g"), { packageId: null, looseUnit: "g" });
  assert.deepEqual(loose("ml"), { packageId: null, looseUnit: "ml" });
  // Bananas: by the unit or by the kilo? A can: by the unit.
  assert.equal(loose("un"), null);
  assert.deepEqual(loose("un", true), { packageId: null, looseUnit: "un" });
});

const linked = {
  id: "ovo",
  name: "Egg",
  archived: false,
  baseUnit: "un",
  unitSizeUnit: null,
  packages: [
    { id: "box", name: "Box", archived: false },
    { id: "old", name: "Bag", archived: true },
  ],
};
const row = (extra) => ({
  id: "p",
  supplier_id: "s",
  item_id: "ovo",
  package_id: null,
  loose_unit: null,
  invoice_name: null,
  archived_at: null,
  ...extra,
});

test("a product says how it arrives, what is archived and what is missing", () => {
  const box = toProduct(
    row({ package_id: "box", invoice_name: "EGGS BOX" }),
    linked,
  );
  assert.equal(productLine(box), "Box · on the invoice: EGGS BOX");
  assert.equal(box.mark, null);

  const old = toProduct(row({ package_id: "old" }), linked);
  assert.equal(old.mark, "Package archived");
  assert.equal(
    toProduct(row({ package_id: "old" }), { ...linked, archived: true }).mark,
    "Ingredient archived",
  );

  const byWeight = toProduct(row({ loose_unit: "g" }), linked);
  assert.equal(
    productLine(byWeight),
    "Loose, by the kilo · missing the weight of 1 unit",
  );
});

test("the message for what is already in the list", () => {
  assert.equal(
    alreadyThere("Egg", { packageId: "box", looseUnit: null }, "Box"),
    "“Egg” by the box is already in the list.",
  );
  assert.equal(
    alreadyThere(
      "Banana",
      { packageId: null, looseUnit: "g" },
      "Loose, by the kilo",
    ),
    "“Banana” loose, by the kilo, is already in the list.",
  );
});

test("who sells in a package is said before it is taken out", () => {
  assert.deepEqual(
    soldInNotes([
      { packageId: "box", supplierName: "Sample Wholesale" },
      { packageId: "box", supplierName: "Sample Market" },
      { packageId: "tray", supplierName: "Sample Market" },
      { packageId: null, supplierName: "Another" },
    ]),
    {
      box: "Sample Wholesale and Sample Market sell in this package: if you remove it, the product stays in their list, marked “Package archived”.",
      tray: "Sample Market sells in this package: if you remove it, the product stays in their list, marked “Package archived”.",
    },
  );
});
