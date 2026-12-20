// From the database rows to the list (modules/items/stored.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import { fromRow } from "../modules/items/stored.ts";
import { missingOf } from "../modules/items/changes.ts";
import { itemLine, itemSentences } from "../modules/items/summary.ts";

const labels = (item) => missingOf(item).map((one) => one.label);

const pack = (id, name, of_package_id, quantity, extra = {}) => ({
  id,
  name,
  of_package_id,
  quantity,
  quantity_status: quantity === null ? "missing" : "real",
  archived_at: null,
  ...extra,
});

const row = (extra) => ({
  id: "item",
  name: "Ovo",
  kind: "purchased",
  item_group: "food",
  base_unit: "un",
  unit_size: null,
  unit_size_unit: null,
  unit_size_status: "missing",
  loss_percent: 0,
  loss_status: "informed",
  count_package_id: null,
  archived_at: null,
  packages: [],
  ...extra,
});

test("packages come out from the outside in, whatever order the rows have", () => {
  const item = fromRow(
    row({
      count_package_id: "tray",
      packages: [
        pack("tray", "Bandeja", null, 30),
        pack("box", "Caixa", "tray", 12),
      ],
    }),
  );
  assert.deepEqual(
    item.packages.map((one) => one.name),
    ["Caixa", "Bandeja"],
  );
  assert.equal(item.countLevel, 1);
  assert.equal(itemLine(item), "Conta em bandeja");
  assert.equal(itemSentences(item)[0], "1 caixa = 12 bandejas = 360 unidades.");
  assert.deepEqual(labels(item), []);
});

test("an archived package is left out; a second chain still marks what is missing", () => {
  const item = fromRow(
    row({
      base_unit: "g",
      unit_size_status: null,
      count_package_id: "tub",
      packages: [
        pack("old", "Balde", null, null, { archived_at: "2026-12-19" }),
        pack("tub", "Pote", null, 4000),
        pack("bag", "Saco", null, null),
      ],
    }),
  );
  assert.equal(item.unitSize, null);
  assert.equal(itemLine(item), "Conta em pote");
  assert.deepEqual(labels(item), ["quanto vem em 1 saco"]);
});

test("a loss nobody knows is missing, and zero is not", () => {
  const unknown = fromRow(row({ loss_percent: null, loss_status: "missing" }));
  assert.deepEqual(labels(unknown), ["a perda"]);
  assert.equal(itemLine(unknown), "Conta em unidade");
  assert.deepEqual(labels(fromRow(row({}))), []);
});

test("two packages are two sentences, not one chain", () => {
  const sentences = (packages) =>
    itemSentences(fromRow(row({ packages }))).slice(0, -3);
  const tray = pack("tray", "Bandeja", null, 30);
  assert.deepEqual(
    sentences([
      pack("small", "Caixa de 20", null, 20),
      pack("box", "Caixa", "tray", 12),
      tray,
    ]),
    ["1 caixa = 12 bandejas = 360 unidades.", "1 caixa de 20 = 20 unidades."],
  );
  // Two that hold the same one.
  assert.deepEqual(
    sentences([
      pack("box", "Caixa", "tray", 12),
      pack("bundle", "Fardo", "tray", 6),
      tray,
    ]),
    [
      "1 caixa = 12 bandejas = 360 unidades.",
      "1 fardo = 6 bandejas = 180 unidades.",
    ],
  );
  assert.deepEqual(
    sentences([
      pack("box", "Caixa", "tray", null),
      pack("bundle", "Fardo", "tray", 6),
      tray,
    ]),
    [
      "1 bandeja = 30 unidades.",
      "1 fardo = 6 bandejas = 180 unidades.",
      "Falta saber quantas bandejas vêm em 1 caixa.",
    ],
  );
});

test("what was taken out is listed, with what comes back inside of it", () => {
  const gone = { archived_at: "2026-12-19" };
  const removed = (trayExtra) =>
    fromRow(
      row({
        packages: [
          pack("tray", "Bandeja", null, 30, trayExtra),
          pack("box", "Caixa", "tray", 12, gone),
        ],
      }),
    ).removed.map((one) => [one.name, one.inner, one.insideIds]);
  assert.deepEqual(removed({}), [["Caixa", "Bandeja", []]]);
  assert.deepEqual(removed(gone), [
    ["Bandeja", null, []],
    ["Caixa", "Bandeja", ["tray"]],
  ]);
});

test("an archived package the item still uses is not lost", () => {
  const item = fromRow(
    row({
      count_package_id: "tray",
      packages: [
        pack("tray", "Bandeja", null, 30, { archived_at: "2026-12-19" }),
      ],
    }),
  );
  assert.equal(itemLine(item), "Conta em bandeja");
});
