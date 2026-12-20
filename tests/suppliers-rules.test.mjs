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
  assert.deepEqual(checkSupplierName("  Feira \t de  sábado "), {
    ok: true,
    value: "Feira de sábado",
  });
  assert.equal(checkSupplierName(" \n ").ok, false);
  assert.equal(checkSupplierName("a".repeat(120)).ok, true);
  assert.equal(checkSupplierName("a".repeat(121)).ok, false);
});

test("eight digits or more look like a phone, CPF or CNPJ", () => {
  for (const typed of [
    "91234-5678",
    "Zé 11 91234 5678",
    "000.000.000-00",
    "00.000.000/0000-00",
  ])
    assert.match(checkSupplierName(typed).message, /telefone, CPF ou CNPJ/);
  assert.equal(checkSupplierName("Atacado 24 horas 12345").ok, true);
});

test("an empty invoice name means nobody knows it yet", () => {
  assert.deepEqual(checkInvoiceName("  "), { ok: true, value: null });
  assert.deepEqual(checkInvoiceName(" OVO  BCO CX 360 "), {
    ok: true,
    value: "OVO BCO CX 360",
  });
  assert.equal(checkInvoiceName("a".repeat(121)).ok, false);
});

test("how many products", () => {
  assert.deepEqual([0, 1, 3].map(productsLine), [
    "Nenhum produto ainda",
    "1 produto",
    "3 produtos",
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
  assert.equal(missingSize(banana, "g"), "Falta o peso de 1 unidade");
  assert.equal(missingSize(banana, "un"), null);
  assert.equal(missingSize(banana, null), null);
  assert.equal(missingSize({ ...banana, unitSizeUnit: "g" }, "g"), null);
  // The size was given as a volume later: there is no density to convert.
  assert.equal(
    missingSize({ ...banana, unitSizeUnit: "ml" }, "g"),
    "Falta o peso de 1 unidade",
  );
  assert.equal(
    missingSize({ ...banana, unitSizeUnit: "g" }, "ml"),
    "Falta o volume de 1 unidade",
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
    name: "Ovo",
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
    pack("tray", "Bandeja", 30),
    pack("box", "Caixa", 12, "tray"),
    pack("bag", "Saco", null),
  ]);
  const options = waysOf(item, [
    sold({ packageId: "box", looseUnit: null }),
    sold({ packageId: "tray", looseUnit: null }, true),
    sold({ packageId: null, looseUnit: "g" }),
    { ...sold({ packageId: "bag", looseUnit: null }), itemId: "outro" },
  ]);
  assert.deepEqual(
    options.map(({ label, line, sold }) => [label, line, sold]),
    [
      ["Caixa", "12 bandejas", true],
      ["Bandeja", "30 unidades", false],
      ["Saco", "Falta a quantidade", false],
      ["Solto, por unidade", null, false],
      ["Solto, por quilo", null, true],
    ],
  );
});

test("an archived package is not offered, even while the item still counts in it", () => {
  const item = eggs([pack("tray", "Bandeja", 30, null, "2026-01-01")], "tray");
  assert.equal(item.packages.length, 1);
  assert.deepEqual(
    waysOf(item, []).map((one) => one.label),
    ["Solto, por unidade", "Solto, por quilo"],
  );
});

test("a new item arrives in its outer package, and only a real doubt is asked", () => {
  const boxed = eggs([
    pack("tray", "Bandeja", 30),
    pack("box", "Caixa", 12, "tray"),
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
  name: "Ovo",
  archived: false,
  baseUnit: "un",
  unitSizeUnit: null,
  packages: [
    { id: "box", name: "Caixa", archived: false },
    { id: "old", name: "Saco", archived: true },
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
    row({ package_id: "box", invoice_name: "OVO CX" }),
    linked,
  );
  assert.equal(productLine(box), "Caixa · na nota: OVO CX");
  assert.equal(box.mark, null);

  const old = toProduct(row({ package_id: "old" }), linked);
  assert.equal(old.mark, "Embalagem arquivada");
  assert.equal(
    toProduct(row({ package_id: "old" }), { ...linked, archived: true }).mark,
    "Insumo arquivado",
  );

  const byWeight = toProduct(row({ loose_unit: "g" }), linked);
  assert.equal(
    productLine(byWeight),
    "Solto, por quilo · falta o peso de 1 unidade",
  );
});

test("the message for what is already in the list", () => {
  assert.equal(
    alreadyThere("Ovo", { packageId: "box", looseUnit: null }, "Caixa"),
    "“Ovo” em caixa já está na lista.",
  );
  assert.equal(
    alreadyThere(
      "Banana",
      { packageId: null, looseUnit: "g" },
      "Solto, por quilo",
    ),
    "“Banana” solto, por quilo, já está na lista.",
  );
});

test("who sells in a package is said before it is taken out", () => {
  assert.deepEqual(
    soldInNotes([
      { packageId: "box", supplierName: "Atacado Exemplo" },
      { packageId: "box", supplierName: "Feira Exemplo" },
      { packageId: "tray", supplierName: "Feira Exemplo" },
      { packageId: null, supplierName: "Outro" },
    ]),
    {
      box: "Atacado Exemplo e Feira Exemplo vendem nesta embalagem: se tirar, o produto fica na lista deles marcado “Embalagem arquivada”.",
      tray: "Feira Exemplo vende nesta embalagem: se tirar, o produto fica na lista dele marcado “Embalagem arquivada”.",
    },
  );
});
