// Changing one answer of a saved item (modules/items/changes.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  answerFor,
  currentColumns,
  isSamePackage,
  missingOf,
  otherSizes,
  questionFor,
  readColumns,
  readTarget,
  renamedBy,
  rowOf,
  sameColumns,
  sizedName,
  targetsOf,
  toColumns,
  usesOf,
} from "../modules/items/changes.ts";
import { toFraction } from "../modules/items/fraction.ts";
import { fromRow } from "../modules/items/stored.ts";
import { countOf, namesLine, oneOf } from "../modules/items/text.ts";

const BOX = "7e570000-0000-4000-8000-000000000001";
const TRAY = "7e570000-0000-4000-8000-000000000002";
const pack = (id, name, of_package_id, quantity, quantity_status = "real") => ({
  id,
  name,
  of_package_id,
  quantity,
  quantity_status,
  archived_at: null,
});
const eggs = (change = {}) =>
  fromRow({
    id: "7e570000-0000-4000-8000-000000000009",
    name: "Egg",
    kind: "purchased",
    item_group: "food",
    base_unit: "un",
    unit_size: 50,
    unit_size_unit: "g",
    unit_size_status: "real",
    loss_percent: 10,
    loss_status: "real",
    count_package_id: TRAY,
    archived_at: null,
    packages: [pack(BOX, "Box", TRAY, 12), pack(TRAY, "Tray", null, 30)],
    ...change,
  });
const loose = (change = {}) =>
  eggs({ packages: [], count_package_id: null, ...change });

const typed = (text, unit, guess = false) => ({
  known: true,
  text,
  unit,
  guess,
});
const value = (...args) => {
  const result = toColumns(...args);
  assert.ok(result.ok, result.message);
  return result.value;
};
const refusal = (...args) => {
  const result = toColumns(...args);
  assert.equal(result.ok, false);
  return result.message;
};

test("each answer has its line, its question and what is stored", () => {
  const item = eggs();
  assert.deepEqual(
    targetsOf(item).map((one) => [
      questionFor(item, one),
      answerFor(item, one),
    ]),
    [
      ["What ingredient is it?", "Egg"],
      ["Is it food or beverage?", "Food"],
      ["How do you use it?", "By the unit"],
      ["How much does 1 unit weigh?", "50 g"],
      ["How many trays come in 1 box?", "12 trays"],
      ["How many units come in 1 tray?", "30 units"],
      ["In the stock count, what do you count it in?", "Tray"],
      ["Before use, is any part thrown away?", "10%"],
    ],
  );
  // By weight and loose: no size of one unit, nothing to choose for counting.
  const salt = loose({
    base_unit: "g",
    unit_size: null,
    unit_size_unit: null,
    unit_size_status: null,
  });
  assert.deepEqual(targetsOf(salt), ["nome", "grupo", "receita", "perda"]);
});

test("what is missing opens its own question", () => {
  const item = eggs({
    item_group: null,
    unit_size: null,
    unit_size_unit: null,
    unit_size_status: "missing",
    loss_percent: null,
    loss_status: "missing",
    packages: [
      pack(BOX, "Box", TRAY, null, "missing"),
      pack(TRAY, "Tray", null, 30),
    ],
  });
  // The size of one unit is optional: it never marks the item.
  assert.deepEqual(missingOf(item), [
    { target: "grupo", label: "food or beverage" },
    { target: `quanto-${BOX}`, label: "how much comes in 1 box" },
    { target: "perda", label: "the loss" },
  ]);
});

test("the group: one of three, and the undo may bring back no answer", () => {
  const item = eggs({ item_group: null });
  assert.equal(answerFor(item, "grupo"), "Not answered yet");
  assert.deepEqual(value(item, "grupo", "beverage"), {
    item_group: "beverage",
  });
  for (const bad of ["drink", "", null, undefined, 1])
    assert.match(refusal(item, "grupo", bad), /Could not read/);
  assert.deepEqual(readColumns("grupo", { item_group: null }), {
    item_group: null,
  });
  assert.equal(readColumns("grupo", { item_group: "drink" }), null);
  assert.equal(readColumns("grupo", {}), null);
});

test("a changed answer has the rules, messages and status of the wizard", () => {
  const item = eggs();
  assert.deepEqual(value(item, `quanto-${TRAY}`, typed("20", "un")), {
    quantity: "20.000000",
    quantity_status: "real",
  });
  assert.equal(
    value(item, `quanto-${TRAY}`, typed("20", "un", true)).quantity_status,
    "simulated",
  );
  assert.deepEqual(value(item, `quanto-${TRAY}`, { known: false }), {
    quantity: null,
    quantity_status: "missing",
  });
  assert.deepEqual(value(item, "peso", typed("0.35", "L")), {
    unit_size: "350.000000",
    unit_size_unit: "ml",
    unit_size_status: "real",
  });
  assert.deepEqual(
    value(item, "perda", {
      how: "weigh",
      before: "1.500",
      after: "0.900",
      done: true,
    }),
    { loss_percent: "40.000000", loss_status: "real" },
  );
  assert.deepEqual(
    value(item, "perda", { how: "percent", text: "5", guess: false }),
    { loss_percent: "5.000000", loss_status: "informed" },
  );
  assert.deepEqual(value(item, "nome", "  White   egg "), {
    name: "White egg",
  });
  assert.deepEqual(value(item, "contagem", null), { count_package_id: null });

  assert.match(refusal(item, `quanto-${TRAY}`, typed("0", "un")), /more than/);
  assert.match(
    refusal(item, "perda", { how: "percent", text: "95", guess: false }),
    /0 to 90%/,
  );
  assert.match(refusal(item, "nome", " "), /Type the name/);
  // A tray of eggs is not filled by the kilo, whatever the phone says.
  assert.ok(refusal(item, `quanto-${TRAY}`, typed("1", "kg")));
  assert.ok(refusal(item, "contagem", "7e570000-0000-4000-8000-0000000000ff"));
  assert.ok(refusal(item, "perda", "lots"));
});

test("confirming the number that is there keeps how it was found out", () => {
  // Weighed: 10%. Saying 10% again does not make it only informed.
  assert.deepEqual(
    value(eggs(), "perda", { how: "percent", text: "10", guess: false }),
    { loss_percent: "10", loss_status: "real" },
  );
  assert.equal(
    value(eggs(), "perda", { how: "percent", text: "10", guess: true })
      .loss_status,
    "simulated",
  );
});

test("the recipe unit changes only while there was never a package", () => {
  assert.match(refusal(eggs(), "receita", "g"), /archive this ingredient/);
  const archived = eggs({
    count_package_id: null,
    packages: [{ ...pack(BOX, "Box", null, 12), archived_at: "2026-12-19" }],
  });
  assert.equal(archived.packages.length, 0);
  assert.match(refusal(archived, "receita", "g"), /has or had a package/);
  assert.deepEqual(value(loose(), "receita", "g"), {
    base_unit: "g",
    unit_size: null,
    unit_size_unit: null,
    unit_size_status: null,
  });
  assert.equal(
    value(
      loose({
        base_unit: "g",
        unit_size: null,
        unit_size_unit: null,
        unit_size_status: null,
      }),
      "receita",
      "un",
    ).unit_size_status,
    "missing",
  );
});

test("what the phone sends back is rebuilt, column by column", () => {
  assert.equal(readTarget("perda"), "perda");
  assert.equal(readTarget(`quanto-${BOX}`), `quanto-${BOX}`);
  for (const bad of ["quanto", "quanto-1", "toString", "archived_at", 3, null])
    assert.equal(readTarget(bad), null, String(bad));

  const loss = { loss_percent: "10", loss_status: "real" };
  assert.deepEqual(
    readColumns("perda", { ...loss, company_id: "another" }),
    loss,
  );
  for (const bad of [
    null,
    { loss_percent: "10" },
    { loss_percent: 10, loss_status: "real" },
    { loss_percent: "NaN", loss_status: "real" },
    { loss_percent: "10", loss_status: "sure" },
  ])
    assert.equal(readColumns("perda", bad), null, JSON.stringify(bad));
  assert.equal(readColumns("nome", { name: null }), null);
  for (const target of targetsOf(eggs())) {
    const now = currentColumns(eggs(), target);
    assert.deepEqual(readColumns(target, now), now, target);
  }
});

test("12 and 12.000000 are the same; empty and 0 are not", () => {
  const same = (a, b) =>
    sameColumns(
      { quantity: a, quantity_status: "real" },
      { quantity: b, quantity_status: "real" },
    );
  assert.ok(same("12", "12.000000"));
  assert.ok(!same("12", "12.5"));
  assert.ok(!same(null, "0"));
});

test("the same new package sent twice is recognized", () => {
  const [, tray] = eggs().packages;
  const wanted = {
    name: "Tray",
    insideId: null,
    quantity: { value: "30.000000", status: "real" },
  };
  assert.ok(isSamePackage(tray, wanted));
  assert.ok(!isSamePackage(tray, { ...wanted, insideId: BOX }));
  assert.ok(
    !isSamePackage(tray, {
      ...wanted,
      quantity: { value: "20", status: "real" },
    }),
  );
});

test("the rows of the item screen: a short label and the answer", () => {
  const rows = (item) =>
    targetsOf(item).map((target) => {
      const { label, answer } = rowOf(item, target);
      return `${label}: ${answer}`;
    });
  assert.deepEqual(rows(eggs()), [
    "Name: Egg",
    "Food or beverage: Food",
    "How you use it: By the unit",
    "Weight of 1 unit: 50 g",
    "1 box holds: 12 trays",
    "1 tray holds: 30 units",
    "Counted in: Tray",
    "Thrown away: 10%",
  ]);
  const loss = (loss_percent, loss_status) =>
    rowOf(eggs({ loss_percent, loss_status }), "perda").answer;
  assert.equal(loss(0, "informed"), "Nothing, all of it is used");
  assert.equal(loss(null, "missing"), "Not sure");
  // Nobody has to weigh a can of soda.
  const size = (kind) =>
    rowOf(
      eggs({
        kind,
        unit_size: null,
        unit_size_unit: null,
        unit_size_status: "missing",
      }),
      "peso",
    ).answer;
  assert.equal(size("purchased"), "Only needed if you buy it by the kilo");
  assert.equal(size("prepared"), "Not sure");
});

test("the names on the home: all of two, then how many more", () => {
  assert.equal(namesLine(["Bread"]), "Bread");
  assert.equal(namesLine(["Bread", "Lettuce"]), "Bread and Lettuce");
  assert.equal(
    namesLine(["Bread", "Lettuce", "Egg"]),
    "Bread, Lettuce and 1 more",
  );
});

test("the packages in use are offered in another size, once each", () => {
  assert.deepEqual(otherSizes(["Box", "Tray", "Box of 20"]), ["Box", "Tray"]);
  assert.deepEqual(otherSizes(["Box of 20"]), ["Box"]);
  assert.deepEqual(otherSizes(["Crate", "Jar of honey"]), [
    "Crate",
    "Jar of honey",
  ]);
});

test("another size gets its name from the quantity", () => {
  const name = (value, inner, unit, base = "Box", used = ["Box"]) =>
    sizedName(base, { value, status: "real" }, inner, unit, used);
  assert.deepEqual(name("20.000000", null, "un"), { name: "Box of 20" });
  assert.deepEqual(name("5000.000000", null, "g"), { name: "Box of 5 kg" });
  assert.deepEqual(name("500", null, "ml"), { name: "Box of 500 ml" });
  assert.deepEqual(name("12", "Tray", "un"), {
    name: "Box of 12 trays",
  });
  assert.deepEqual(name("2", "Crate", "un", "Case"), {
    name: "Case of 2 Crate",
  });
});

test("a name is asked only when the quantity is not enough, and it says why", () => {
  const unknown = sizedName(
    "Box",
    { value: null, status: "missing" },
    null,
    "un",
    ["Box"],
  );
  assert.match(unknown.why, /already has box\. Without the quantity/);
  const twenty = { value: "20", status: "real" };
  const repeated = sizedName("Box", twenty, null, "un", ["Box", "BOX of 20"]);
  assert.match(repeated.why, /already has box of 20\./);
  const long = sizedName(
    "Crate with a very long name",
    twenty,
    "Tub with a very long name of the brand",
    "un",
    [],
  );
  assert.match(long.why, /too long/);
});

test("a package with its size is said like the one it is a size of", () => {
  assert.equal(oneOf("Box of 5 L"), "box of 5 L");
  assert.equal(countOf(toFraction("3"), "Box of 20"), "3 boxes of 20");
  assert.equal(oneOf("Small box"), "“Small box”");
});

test("a name with the quantity in it follows the quantity", () => {
  const rename = (name, quantity, change = {}, inside = null) => {
    const result = renamedBy(
      eggs({
        packages: [pack(BOX, name, inside, 20), pack(TRAY, "Tray", null, 30)],
        ...change,
      }),
      BOX,
      quantity,
    );
    return result && (result.name ?? result.kept);
  };
  const byWeight = { base_unit: "g", unit_size_status: null };
  assert.equal(rename("Box of 20", "24.000000"), "Box of 24");
  // It said another number already: what is inside is what counts.
  assert.equal(rename("Box of 18", "20"), "Box of 20");
  assert.equal(rename("Jar of honey of 20", "24"), "Jar of honey of 24");
  assert.equal(rename("Box of 5 kg", "500", byWeight), "Box of 500 g");
  assert.equal(rename("Box of 1,500 kg", "2000", byWeight), "Box of 2 kg");
  assert.equal(rename("Box of 12 trays", "1", {}, TRAY), "Box of 1 tray");
  assert.equal(rename("Box of 1 tray", "10", {}, TRAY), "Box of 10 trays");
  // Written by hand, or with a number that is not the quantity.
  for (const [name, change, inside] of [
    ["Box"],
    ["Small box"],
    ["Box of 20 kg"],
    ["Box of 20 from the market"],
    ["Box with 20"],
    ["Box of 20", byWeight],
    ["Box of 360", {}, TRAY],
  ])
    assert.equal(rename(name, "24", change, inside), null, name);
  // The same number, or nobody knows it.
  assert.equal(rename("Box of 20", "20.000000"), null);
  assert.equal(rename("Box of 20", null), null);
});

test("a new name that is taken leaves the old one, and says so", () => {
  const item = eggs({
    packages: [
      pack(BOX, "Box of 20", null, 20),
      pack(TRAY, "BOX OF 24", null, 24),
    ],
  });
  assert.deepEqual(renamedBy(item, BOX, "24"), {
    kept: "The name stays “Box of 20”, because this ingredient already has “Box of 24”.",
  });
});

test("the name goes with the quantity in the undo, and is checked", () => {
  const columns = { quantity: "24", quantity_status: "real" };
  const read = (name) => readColumns(`quanto-${BOX}`, { ...columns, name });
  assert.deepEqual(read("Box of 24"), { ...columns, name: "Box of 24" });
  assert.deepEqual(read(undefined), columns);
  for (const bad of ["", null, 3, "a".repeat(61)])
    assert.equal(read(bad), null, String(bad));
});

test("what keeps a package from being taken out", () => {
  const uses = (ids, change) => {
    const found = usesOf(eggs(change), ids);
    return found && [found.counted, found.holders.map((one) => one.name)];
  };
  assert.deepEqual(uses([TRAY]), [true, ["Box"]]);
  assert.deepEqual(uses([TRAY], { count_package_id: null }), [false, ["Box"]]);
  assert.equal(uses([BOX]), null);
  // Both together: one does not hold the other any more.
  assert.equal(uses([BOX, TRAY], { count_package_id: null }), null);
});
