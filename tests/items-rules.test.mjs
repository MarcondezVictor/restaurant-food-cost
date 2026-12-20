// The cases of docs/unit-cases.md, by number, and what happens with unknown
// values and loops. Every number is invented (Restaurante X).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { multiply, toDecimal, toFraction } from "../modules/items/fraction.ts";
import {
  averageCost,
  batchCost,
  costInRecipe,
  costInStock,
  CycleError,
  lastCost,
  measureInBase,
  multiplyAmounts,
  packageSize,
} from "../modules/items/rules.ts";

const real = (value) => ({ value, status: "real" });
const informed = (value) => ({ value, status: "informed" });
const simulated = (value) => ({ value, status: "simulated" });
const missing = { value: null, status: "missing" };

// Compares value (with `decimals`) and status. `per` turns g into kg, ml into L.
function is(amount, expected, status, { per = 1, decimals = 2 } = {}) {
  assert.ok(amount.value, "there is a value");
  const value = multiply(amount.value, toFraction(per));
  assert.equal(toDecimal(value, decimals), expected);
  assert.equal(amount.status, status);
}
const isMissing = (amount) => assert.deepEqual(amount, missing);
const perKg = { per: 1000 };

const item = (id, baseUnit, loss = real(0), kind = "purchased") => [
  id,
  {
    id,
    name: id,
    kind,
    baseUnit,
    unitSize: baseUnit === "un" ? { ...missing, unit: null } : null,
    loss,
  },
];
const prepared = (id, baseUnit, loss) => item(id, baseUnit, loss, "prepared");
const bought = (quantity, netTotal, date = "2026-03-10") => ({
  date,
  quantity: real(quantity),
  netTotal: real(netTotal),
});
const lines = (quantities) =>
  Object.entries(quantities).map(([itemId, quantity]) => ({
    itemId,
    quantity: real(quantity),
  }));

const MILK_TWICE = [
  bought(60_000, 246, "2026-03-01"),
  bought(20_000, 90, "2026-03-10"),
];

// The kitchen of docs/unit-cases.md. `change` replaces parts of it.
function kitchen(change = {}) {
  return {
    items: new Map([
      item("milk", "ml"),
      item("butter", "g"),
      item("flour", "g"),
      item("cheese", "g"),
      item("mushroom", "g", informed(10)),
      item("egg", "un"),
      item("sugar", "g"),
      prepared("white sauce", "g"),
      prepared("cheese sauce", "g"),
      prepared("mushroom sauce", "g"),
      prepared("pudding", "un"),
      ...(change.items ?? []),
    ]),
    purchases: new Map([
      ["milk", [bought(10_000, 45)]],
      ["butter", [bought(1_000, 42)]],
      ["flour", [bought(5_000, 30)]],
      ["cheese", [bought(1_000, 54)]],
      ["mushroom", [bought(1_000, 36)]],
      ["egg", [bought(360, 288)]],
      ["sugar", [bought(1_000, 5.6)]],
      ...(change.purchases ?? []),
    ]),
    recipes: new Map([
      [
        "white sauce",
        {
          yield: informed(7_200),
          lines: lines({ milk: 8_000, butter: 600, flour: 600 }),
        },
      ],
      [
        "cheese sauce",
        {
          yield: simulated(3_000),
          lines: lines({ "white sauce": 3_000, cheese: 500 }),
        },
      ],
      [
        "mushroom sauce",
        {
          yield: informed(2_500),
          lines: lines({ "white sauce": 2_000, mushroom: 800 }),
        },
      ],
      [
        "pudding",
        {
          yield: informed(24),
          lines: lines({ egg: 12, milk: 4_000, sugar: 1_500 }),
        },
      ],
      ...(change.recipes ?? []),
    ]),
  };
}
const WHITE = kitchen().recipes.get("white sauce");
const PUDDING = kitchen().recipes.get("pudding");
const PUDDING_WITH_LOSS = { items: [prepared("pudding", "un", simulated(4))] };

// ---------------------------------------------------------------------------
// 1. Preparation inside a preparation
// ---------------------------------------------------------------------------

test("1a. white sauce", () => {
  is(batchCost("white sauce", kitchen(), "last"), "64.80", "real");
  is(costInRecipe("white sauce", kitchen()), "9.00", "informed", perKg);
});

test("1b. cheese sauce", () => {
  is(batchCost("cheese sauce", kitchen(), "last"), "54.00", "informed");
  is(costInRecipe("cheese sauce", kitchen()), "18.00", "simulated", perKg);
});

test("1c. mushroom sauce", () => {
  is(batchCost("mushroom sauce", kitchen(), "last"), "50.00", "informed");
  is(costInRecipe("mushroom sauce", kitchen()), "20.00", "informed", perKg);
});

const loopOf = (...ids) =>
  ids.map((id, i) => [
    id,
    {
      yield: real(1),
      lines: lines({ butter: 1, [ids[(i + 1) % ids.length]]: 1 }),
    },
  ]);

test("1d. a cycle is refused, of any length, and names the items", () => {
  for (const ids of [
    ["white sauce"],
    ["white sauce", "cheese sauce"],
    ["white sauce", "cheese sauce", "mushroom sauce"],
  ]) {
    const data = kitchen({ recipes: loopOf(...ids) });
    for (const cost of [
      () => costInRecipe("white sauce", data),
      () => costInStock("white sauce", data),
      () => batchCost("white sauce", data, "last"),
    ]) {
      assert.throws(cost, (error) => {
        assert.ok(error instanceof CycleError);
        assert.deepEqual(error.ids, ids);
        assert.match(error.message, /white sauce/);
        return true;
      });
    }
  }
});

test("1d. a cycle further down, and one behind a missing value, are refused", () => {
  const data = kitchen({
    purchases: [["butter", []]],
    recipes: loopOf("white sauce", "cheese sauce"),
  });
  assert.throws(() => costInRecipe("mushroom sauce", data), {
    ids: ["white sauce", "cheese sauce"],
  });
});

test("a preparation used twice is not a cycle", () => {
  const twice = {
    yield: real(1),
    lines: [
      ...lines({ "white sauce": 1_000 }),
      ...lines({ "white sauce": 1_000 }),
    ],
  };
  const both = {
    yield: real(1),
    lines: lines({ "white sauce": 1_000, "cheese sauce": 1_000 }),
  };
  is(
    batchCost("pudding", kitchen({ recipes: [["pudding", twice]] }), "last"),
    "18.00",
    "informed",
  );
  is(
    batchCost("pudding", kitchen({ recipes: [["pudding", both]] }), "last"),
    "27.00",
    "simulated",
  );
});

// ---------------------------------------------------------------------------
// 2. Batch with yield
// ---------------------------------------------------------------------------

test("2a. pudding", () => {
  is(batchCost("pudding", kitchen(), "last"), "36.00", "real");
  is(costInRecipe("pudding", kitchen()), "1.50", "informed");
});

test("2b. pudding, 4% lost after it is ready", () => {
  const cost = costInRecipe("pudding", kitchen(PUDDING_WITH_LOSS));
  is(cost, "1.5625", "simulated", { decimals: 4 });
  is(cost, "1.56", "simulated");
});

test("2c. pudding, yield unknown", () => {
  const data = kitchen({
    recipes: [["pudding", { ...PUDDING, yield: missing }]],
  });
  isMissing(costInRecipe("pudding", data));
});

test("2d. white sauce, yield in portions", () => {
  const inBase = multiplyAmounts(informed(120), simulated(60));
  is(inBase, "7200", "simulated", { decimals: 0 });
  const data = kitchen({
    recipes: [["white sauce", { ...WHITE, yield: inBase }]],
  });
  is(batchCost("white sauce", data, "last"), "64.80", "real");
  is(costInRecipe("white sauce", data), "9.00", "simulated", perKg);
});

// ---------------------------------------------------------------------------
// 3. Sold by portion, weight or unit
// ---------------------------------------------------------------------------

const LADLE = (quantity) => [{ id: "ladle", quantity, ofPackageId: null }];

test("3a. by portion", () => {
  const ladle = packageSize("ladle", LADLE(informed(60)));
  const cost = costInRecipe("cheese sauce", kitchen());
  is(multiplyAmounts(ladle, cost), "1.08", "simulated");
});

test("3b. by weight", () => {
  const cost = costInRecipe("mushroom sauce", kitchen());
  is(multiplyAmounts(real(350), cost), "7.00", "informed");
});

test("3c. by unit", () => {
  const cost = costInRecipe("pudding", kitchen(PUDDING_WITH_LOSS));
  is(multiplyAmounts(real(1), cost), "1.56", "simulated");
});

test("3d. portion never weighed", () => {
  const ladle = packageSize("ladle", LADLE(missing));
  isMissing(ladle);
  isMissing(multiplyAmounts(ladle, costInRecipe("cheese sauce", kitchen())));
});

// ---------------------------------------------------------------------------
// 4. Counting a preparation
// ---------------------------------------------------------------------------

const COUNTING = { purchases: [["milk", MILK_TWICE]] };
const stock = (quantity, id, data) =>
  multiplyAmounts(real(quantity), costInStock(id, data));

test("4a. count in two packages", () => {
  const data = kitchen(COUNTING);
  is(costInStock("milk", data), "4.20", "real", perKg);
  is(batchCost("white sauce", data, "average"), "62.40", "real");
  const tub = packageSize("tub", [
    { id: "tub", quantity: real(4_000), ofPackageId: null },
  ]);
  const tubs = multiplyAmounts(real(2), tub);
  is(tubs, "8000", "real", { decimals: 0 });
  is(stock(8_500, "white sauce", data), "73.67", "informed");
  // The last price would give another number.
  is(
    multiplyAmounts(real(8_500), costInRecipe("white sauce", data)),
    "76.50",
    "informed",
  );
});

test("4b. yield unknown", () => {
  const data = kitchen({
    ...COUNTING,
    recipes: [["white sauce", { ...WHITE, yield: missing }]],
  });
  isMissing(stock(8_500, "white sauce", data));
});

test("4c. preparation inside a preparation", () => {
  is(stock(3_000, "cheese sauce", kitchen(COUNTING)), "53.00", "simulated");
});

test("4d. preparation with a loss of its own", () => {
  const data = kitchen(PUDDING_WITH_LOSS);
  is(costInStock("pudding", data), "1.5000", "informed", { decimals: 4 });
});

// ---------------------------------------------------------------------------
// 5. Quantity of a line (5a to 5c: tests/purchases-rules.test.mjs; 5d comes
// with the count lines, R23)
// ---------------------------------------------------------------------------

test("5e. status kept on the line", () => {
  const line = multiplyAmounts(
    real(10),
    packageSize("ladle", LADLE(simulated(60))),
  );
  const later = multiplyAmounts(
    real(10),
    packageSize("ladle", LADLE(real(70))),
  );
  is(line, "600", "simulated", { decimals: 0 });
  is(later, "700", "real", { decimals: 0 });
});

test("5f. size unknown", () => {
  isMissing(multiplyAmounts(real(1), packageSize("ladle", LADLE(missing))));
});

// ---------------------------------------------------------------------------
// 6. Bought items
// ---------------------------------------------------------------------------

test("6a. simple package", () => {
  const bag = packageSize("bag", [
    { id: "bag", quantity: real(5_000), ofPackageId: null },
  ]);
  const purchase = { date: "2026-03-10", netTotal: real(30), quantity: bag };
  is(lastCost([purchase]), "6.00", "real", perKg);
});

const EGG_PACKAGES = [
  { id: "box", quantity: real(12), ofPackageId: "tray" },
  { id: "tray", quantity: real(30), ofPackageId: null },
];

test("6b. nested package", () => {
  const box = packageSize("box", EGG_PACKAGES);
  is(box, "360", "real", { decimals: 0 });
  is(
    lastCost([{ date: "2026-03-10", netTotal: real(288), quantity: box }]),
    "0.80",
    "real",
  );
});

const PATTY = {
  baseUnit: "un",
  unitSize: { ...informed(150), unit: "g" },
};

test("6c. bought by weight, used by unit", () => {
  const patties = measureInBase(real(6), "kg", PATTY);
  is(patties, "40", "informed", { decimals: 0 });
  const netTotal = multiplyAmounts(real(6), real(40));
  is(
    lastCost([{ date: "2026-03-10", netTotal, quantity: patties }]),
    "6.00",
    "informed",
  );
});

test("6d. loss", () => {
  const cost = costInRecipe("mushroom", kitchen());
  is(cost, "40.00", "informed", perKg);
  is(multiplyAmounts(real(250), cost), "10.00", "informed");
});

test("6e. small can, used whole", () => {
  const pack = packageSize("pack", [
    { id: "pack", quantity: real(6), ofPackageId: null },
  ]);
  const can = lastCost([
    { date: "2026-03-10", netTotal: real(21), quantity: pack },
  ]);
  is(multiplyAmounts(real(1), can), "3.50", "real");
});

test("6f. division that does not end", () => {
  const cost = lastCost([bought(3, 10)]);
  is(cost, "3.33", "real");
  is(multiplyAmounts(real(3), cost), "10.000000", "real", { decimals: 6 });
});

test("6g. two purchases on the last date, in any order", () => {
  const purchases = [
    bought(10_000, 41, "2026-03-01"),
    bought(10_000, 44, "2026-03-10"),
    bought(30_000, 144, "2026-03-10"),
  ];
  is(lastCost(purchases), "4.70", "real", perKg);
  is(lastCost(purchases.toReversed()), "4.70", "real", perKg);
});

const NO_PRICE = (date) => ({
  date,
  quantity: real(10_000),
  netTotal: missing,
});

test("6h. purchase with no price", () => {
  const purchases = [...MILK_TWICE, NO_PRICE("2026-02-20")];
  isMissing(averageCost(purchases));
  is(lastCost(purchases), "4.50", "real", perKg);
  // On the last date, nothing takes its place.
  isMissing(lastCost([...MILK_TWICE, NO_PRICE("2026-03-10")]));
  isMissing(lastCost([...MILK_TWICE, NO_PRICE("2026-03-11")]));
});

test("6i. never purchased", () => {
  isMissing(lastCost([]));
  isMissing(averageCost([]));
  const data = kitchen({ purchases: [["butter", []]] });
  isMissing(costInRecipe("butter", data));
  isMissing(costInStock("cheese sauce", data));
});

test("6j. free goods", () => {
  const purchases = [bought(360, 288), bought(60, 0, "2026-03-12")];
  is(averageCost(purchases), "0.69", "real");
  is(lastCost(purchases), "0.80", "real");
});

test("6k. count with a loss inside", () => {
  const data = kitchen(COUNTING);
  is(stock(2_500, "mushroom sauce", data), "49.33", "informed");
});

test("6l. only free goods", () => {
  isMissing(lastCost([bought(60, 0)]));
  is(averageCost([bought(60, 0)]), "0.00", "real");
});

// ---------------------------------------------------------------------------
// Unknown or impossible values, conversion and package loops
// ---------------------------------------------------------------------------

test("an unknown or impossible loss gives no recipe cost, but still a stock value", () => {
  for (const loss of [missing, real(null), real(-1), real(90.01), real(100)]) {
    const data = kitchen({ items: [item("butter", "g", loss)] });
    isMissing(costInRecipe("butter", data));
    isMissing(costInRecipe("white sauce", data));
    isMissing(costInStock("white sauce", data));
    is(costInStock("butter", data), "42.00", "real", perKg);
  }
});

test("a value that contradicts its status is unknown", () => {
  for (const quantity of [
    { value: 60, status: "missing" },
    { value: 60, status: "guess" },
    real(null),
    real("abc"),
    real(NaN),
    real(0),
    real(-1),
  ]) {
    isMissing(packageSize("ladle", LADLE(quantity)));
    isMissing(lastCost([{ date: "2026-03-10", netTotal: real(10), quantity }]));
  }
  isMissing(lastCost([bought(1, -10)]));
  isMissing(lastCost([bought(1, 10, ""), bought(1, 10)]));
  for (const bad of [missing, real(0), real(-1)]) {
    const data = kitchen({
      recipes: [["white sauce", { ...WHITE, yield: bad }]],
    });
    isMissing(costInRecipe("white sauce", data));
  }
});

test("a recipe that is not there, is empty or has an unknown line gives no cost", () => {
  const unknownLine = {
    yield: real(1),
    lines: [...lines({ butter: 1 }), { itemId: "flour", quantity: missing }],
  };
  for (const recipe of [
    undefined,
    { yield: real(1), lines: [] },
    unknownLine,
    { yield: real(1), lines: lines({ nobody: 1 }) },
  ]) {
    const data = kitchen();
    if (recipe) data.recipes.set("pudding", recipe);
    else data.recipes.delete("pudding");
    isMissing(costInRecipe("pudding", data));
    isMissing(costInStock("pudding", data));
  }
  isMissing(costInRecipe("nobody", kitchen()));
  isMissing(costInStock("nobody", kitchen()));
});

test("kg and L become g and ml; there is no density", () => {
  const inG = { baseUnit: "g", unitSize: null };
  const inMl = { baseUnit: "ml", unitSize: null };
  is(measureInBase(real(1.5), "kg", inG), "1500", "real", { decimals: 0 });
  is(measureInBase(real(0.35), "L", inMl), "350", "real", { decimals: 0 });
  is(measureInBase(real(0), "g", inG), "0", "real", { decimals: 0 });
  isMissing(measureInBase(real(1), "kg", inMl));
  isMissing(measureInBase(real(1), "un", inG));
  isMissing(measureInBase(real(1), "L", PATTY));
  const unknownSize = { baseUnit: "un", unitSize: { ...missing, unit: null } };
  isMissing(measureInBase(real(1), "kg", unknownSize));
  is(measureInBase(real(2), "un", unknownSize), "2", "real", { decimals: 0 });
});

test("packages: the weakest size wins, unknown ones and loops give no size", () => {
  const [box, tray] = EGG_PACKAGES;
  const weak = [box, { ...tray, quantity: simulated(30) }];
  is(packageSize("box", weak), "360", "simulated", { decimals: 0 });
  isMissing(packageSize("box", [box, { ...tray, quantity: missing }]));
  isMissing(packageSize("box", [box]));
  for (const ids of [["a"], ["a", "b"], ["a", "b", "c"]]) {
    const loop = ids.map((id, i) => ({
      id,
      quantity: missing,
      ofPackageId: ids[(i + 1) % ids.length],
    }));
    assert.throws(() => packageSize("a", loop), { name: "CycleError", ids });
  }
});

test("every case of docs/unit-cases.md has a test here", () => {
  const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
  const cases = [
    ...read("../docs/unit-cases.md").matchAll(/^\| (\d[a-z])\. /gm),
  ];
  const tests =
    read("./items-rules.test.mjs") +
    read("./purchases-rules.test.mjs") +
    read("./purchases-checks.test.mjs") +
    read("./inventory-rules.test.mjs") +
    read("./recipes-rules.test.mjs");
  const without = cases
    .map(([, id]) => id)
    .filter((id) => !tests.includes(`test("${id}. `));
  // Done by the database: sharing the freight in purchase_line_costs.test.sql,
  // adding up the places in r23_stock_counts.test.sql.
  assert.deepEqual(without, ["7l", "7m", "7n", "8f"]);
});
