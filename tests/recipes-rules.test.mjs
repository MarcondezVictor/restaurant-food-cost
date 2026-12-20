// Section 9 of docs/unit-cases.md, by number: portions cut from a piece, and a
// yield said in packages. Every number is invented (Restaurante X).
import assert from "node:assert/strict";
import test from "node:test";
import { multiply, toDecimal, toFraction } from "../modules/items/fraction.ts";
import {
  costInRecipe,
  costInStock,
  multiplyAmounts,
} from "../modules/items/rules.ts";
import { toRecipe, yieldInBase } from "../modules/recipes/rules.ts";

const real = (value) => ({ value, status: "real" });
const informed = (value) => ({ value, status: "informed" });
const simulated = (value) => ({ value, status: "simulated" });
const missing = { value: null, status: "missing" };

function is(amount, expected, status, { per = 1, decimals = 2 } = {}) {
  assert.ok(amount.value, "there is a value");
  const value = multiply(amount.value, toFraction(per));
  assert.equal(toDecimal(value, decimals), expected);
  assert.equal(amount.status, status);
}
const isMissing = (amount) => assert.deepEqual(amount, missing);
const perKg = { per: 1000 };

const item = (id, kind, baseUnit, loss = informed(0)) => [
  id,
  { id, name: id, kind, baseUnit, unitSize: null, loss },
];
const line = (itemId, quantity, more = {}) => ({
  itemId,
  quantity: informed(quantity),
  beforeCleaning: false,
  isPiece: false,
  ...more,
});
const piece = (quantity) =>
  line("piece", quantity, { beforeCleaning: true, isPiece: true });
const recipe = (itemId, made, lines, yieldPackageId = null) => ({
  itemId,
  yield: made,
  yieldPackageId,
  version: 1,
  lines,
});

// A piece at R$ 40.00/kg. 10 kg of it give 32 portions.
function kitchen({
  pieceLoss = informed(0),
  portionLoss = informed(0),
  portionUnit = "un",
  recipes = [recipe("portion", informed(32), [piece(10_000)])],
  packages = [],
} = {}) {
  const bought = (quantity, netTotal) => [
    { date: "2026-03-10", quantity: real(quantity), netTotal: real(netTotal) },
  ];
  return {
    items: new Map([
      item("piece", "purchased", "g", pieceLoss),
      item("milk", "purchased", "ml"),
      item("butter", "purchased", "g"),
      item("flour", "purchased", "g"),
      item("portion", "prepared", portionUnit, portionLoss),
      item("mince", "prepared", "g"),
      item("stew", "prepared", "un"),
      item("white sauce", "prepared", "g"),
    ]),
    purchases: new Map([
      ["piece", bought(20_000, 800)],
      ["milk", bought(10_000, 45)],
      ["butter", bought(1_000, 42)],
      ["flour", bought(5_000, 30)],
    ]),
    recipes: new Map(
      recipes.map((one) => [one.itemId, toRecipe(one, packages)]),
    ),
  };
}
const value = (quantity, id, data) =>
  multiplyAmounts(real(quantity), costInStock(id, data));

test("9a. no loss on the piece", () => {
  is(costInRecipe("portion", kitchen()), "12.50", "informed");
});

test("9b. a loss on the piece is not counted again", () => {
  const data = kitchen({ pieceLoss: simulated(20) });
  // Nor does its status reach the cost: it was not used.
  is(costInRecipe("portion", data), "12.50", "informed");
  is(costInStock("portion", data), "12.50", "informed");
});

test("9b. weighed after cleaning, the same loss counts", () => {
  const clean = [recipe("portion", informed(32), [line("piece", 10_000)])];
  const data = kitchen({ pieceLoss: informed(20), recipes: clean });
  is(costInRecipe("portion", data), "15.63", "informed");
});

test("9c. a loss nobody knows does not hide the cost of the portion", () => {
  const data = kitchen({ pieceLoss: missing });
  is(costInRecipe("portion", data), "12.50", "informed");
  isMissing(costInRecipe("piece", data));
});

test("9d. the same piece, already clean, in another recipe", () => {
  const data = kitchen({
    pieceLoss: informed(20),
    recipes: [
      recipe("portion", informed(32), [piece(10_000)]),
      recipe("stew", informed(1), [line("piece", 500)]),
    ],
  });
  is(costInRecipe("stew", data), "25.00", "informed");
  is(costInRecipe("portion", data), "12.50", "informed");
});

test("9e. cutting the piece does not change the value of the stock", () => {
  for (const pieceLoss of [informed(0), informed(20), missing]) {
    const data = kitchen({ pieceLoss });
    is(value(10_000, "piece", data), "400.00", "real");
    is(value(32, "portion", data), "400.00", "informed");
  }
});

test("9f. portions thrown away once they are ready", () => {
  const data = kitchen({ portionLoss: informed(5) });
  is(costInRecipe("portion", data), "13.16", "informed");
  is(costInStock("portion", data), "12.50", "informed");
});

test("9g. a portion kept by weight", () => {
  const data = kitchen({
    portionUnit: "g",
    recipes: [recipe("portion", informed(8_000), [piece(10_000)])],
  });
  is(costInRecipe("portion", data), "50.00", "informed", perKg);
});

const LADLES = recipe(
  "white sauce",
  informed(120),
  [line("milk", 8_000), line("butter", 600), line("flour", 600)],
  "ladle",
);
const ladle = (quantity) => [{ id: "ladle", quantity, ofPackageId: null }];

test("9h. the yield follows the ladle", () => {
  const cost = (quantity) =>
    costInRecipe(
      "white sauce",
      kitchen({ recipes: [LADLES], packages: ladle(quantity) }),
    );
  is(cost(simulated(60)), "9.00", "simulated", perKg);
  is(cost(real(70)), "7.71", "informed", perKg);
  isMissing(cost(missing));
  is(yieldInBase(LADLES, ladle(real(70))), "8400", "informed", { decimals: 0 });
});

test("9h. the yield in a package inside another", () => {
  const packages = [
    ...ladle(real(60)),
    { id: "tray", quantity: real(10), ofPackageId: "ladle" },
  ];
  const trays = { ...LADLES, yield: informed(12), yieldPackageId: "tray" };
  is(yieldInBase(trays, packages), "7200", "informed", { decimals: 0 });
});

test("9i. mince that is counted leaves the piece first", () => {
  const data = kitchen({
    recipes: [
      recipe("portion", informed(32), [piece(8_500)]),
      recipe("mince", informed(1_500), [piece(1_500)]),
    ],
  });
  is(costInRecipe("portion", data), "10.625", "informed", { decimals: 3 });
  is(costInRecipe("mince", data), "40.00", "informed", perKg);
  is(value(32, "portion", data), "340.00", "informed");
  is(value(1_500, "mince", data), "60.00", "informed");
});

test("an unknown yield or quantity leaves no cost, never a smaller one", () => {
  const unknown = { ...piece(0), quantity: missing };
  for (const one of [
    recipe("portion", missing, [piece(10_000)]),
    recipe("portion", informed(32), [unknown]),
    recipe("portion", informed(32), [unknown, line("butter", 100)]),
    recipe("portion", informed(32), []),
  ])
    isMissing(costInRecipe("portion", kitchen({ recipes: [one] })));
});
