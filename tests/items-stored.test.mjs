// From the database rows to the list (modules/items/stored.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import { fromRow } from "../modules/items/stored.ts";
import {
  itemLine,
  itemSentences,
  missingOf,
} from "../modules/items/summary.ts";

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
  base_unit: "un",
  unit_size: null,
  unit_size_unit: null,
  unit_size_status: "missing",
  loss_percent: 0,
  loss_status: "informed",
  count_package_id: null,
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
  assert.equal(itemLine(item), "Comprado · conta em bandeja");
  assert.equal(itemSentences(item)[0], "1 caixa = 12 bandejas = 360 unidades.");
  assert.deepEqual(missingOf(item), []);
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
  assert.equal(itemLine(item), "Comprado · conta em pote");
  assert.deepEqual(missingOf(item), ["quanto vem em 1 saco"]);
});

test("a loss nobody knows is missing, and zero is not", () => {
  const unknown = fromRow(row({ loss_percent: null, loss_status: "missing" }));
  assert.deepEqual(missingOf(unknown), ["a perda"]);
  assert.equal(itemLine(unknown), "Comprado · conta em unidade");
  assert.deepEqual(missingOf(fromRow(row({}))), []);
});
