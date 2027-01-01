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
  name: "Egg",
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
        pack("tray", "Tray", null, 30),
        pack("box", "Box", "tray", 12),
      ],
    }),
  );
  assert.deepEqual(
    item.packages.map((one) => one.name),
    ["Box", "Tray"],
  );
  assert.equal(item.countLevel, 1);
  assert.equal(itemLine(item), "Counted by tray");
  assert.equal(itemSentences(item)[0], "1 box = 12 trays = 360 units.");
  assert.deepEqual(labels(item), []);
});

test("an archived package is left out; a second chain still marks what is missing", () => {
  const item = fromRow(
    row({
      base_unit: "g",
      unit_size_status: null,
      count_package_id: "tub",
      packages: [
        pack("old", "Bucket", null, null, { archived_at: "2026-12-19" }),
        pack("tub", "Tub", null, 4000),
        pack("bag", "Bag", null, null),
      ],
    }),
  );
  assert.equal(item.unitSize, null);
  assert.equal(itemLine(item), "Counted by tub");
  assert.deepEqual(labels(item), ["how much comes in 1 bag"]);
});

test("a loss nobody knows is missing, and zero is not", () => {
  const unknown = fromRow(row({ loss_percent: null, loss_status: "missing" }));
  assert.deepEqual(labels(unknown), ["the loss"]);
  assert.equal(itemLine(unknown), "Counted by unit");
  assert.deepEqual(labels(fromRow(row({}))), []);
});

test("two packages are two sentences, not one chain", () => {
  const sentences = (packages) =>
    itemSentences(fromRow(row({ packages }))).slice(0, -3);
  const tray = pack("tray", "Tray", null, 30);
  assert.deepEqual(
    sentences([
      pack("small", "Box of 20", null, 20),
      pack("box", "Box", "tray", 12),
      tray,
    ]),
    ["1 box = 12 trays = 360 units.", "1 box of 20 = 20 units."],
  );
  // Two that hold the same one.
  assert.deepEqual(
    sentences([
      pack("box", "Box", "tray", 12),
      pack("bundle", "Case", "tray", 6),
      tray,
    ]),
    ["1 box = 12 trays = 360 units.", "1 case = 6 trays = 180 units."],
  );
  assert.deepEqual(
    sentences([
      pack("box", "Box", "tray", null),
      pack("bundle", "Case", "tray", 6),
      tray,
    ]),
    [
      "1 tray = 30 units.",
      "1 case = 6 trays = 180 units.",
      "Missing: how many trays come in 1 box.",
    ],
  );
});

test("what was taken out is listed, with what comes back inside of it", () => {
  const gone = { archived_at: "2026-12-19" };
  const removed = (trayExtra) =>
    fromRow(
      row({
        packages: [
          pack("tray", "Tray", null, 30, trayExtra),
          pack("box", "Box", "tray", 12, gone),
        ],
      }),
    ).removed.map((one) => [one.name, one.inner, one.insideIds]);
  assert.deepEqual(removed({}), [["Box", "Tray", []]]);
  assert.deepEqual(removed(gone), [
    ["Box", "Tray", ["tray"]],
    ["Tray", null, []],
  ]);
});

test("an archived package the item still uses is not lost", () => {
  const item = fromRow(
    row({
      count_package_id: "tray",
      packages: [pack("tray", "Tray", null, 30, { archived_at: "2026-12-19" })],
    }),
  );
  assert.equal(itemLine(item), "Counted by tray");
});
