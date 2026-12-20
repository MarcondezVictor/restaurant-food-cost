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
    name: "Ovo",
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
    packages: [pack(BOX, "Caixa", TRAY, 12), pack(TRAY, "Bandeja", null, 30)],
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
      ["Que insumo é esse?", "Ovo"],
      ["É comida ou bebida?", "Comida"],
      ["Como você usa?", "Por unidade"],
      ["Quanto pesa uma unidade?", "50 g"],
      ["Quantas bandejas vêm em 1 caixa?", "12 bandejas"],
      ["Quantas unidades vêm em 1 bandeja?", "30 unidades"],
      ["Na contagem do estoque, você conta em quê?", "Bandeja"],
      ["Antes de usar, vai alguma parte para o lixo?", "10%"],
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
      pack(BOX, "Caixa", TRAY, null, "missing"),
      pack(TRAY, "Bandeja", null, 30),
    ],
  });
  // The size of one unit is optional: it never marks the item.
  assert.deepEqual(missingOf(item), [
    { target: "grupo", label: "se é comida ou bebida" },
    { target: `quanto-${BOX}`, label: "quanto vem em 1 caixa" },
    { target: "perda", label: "a perda" },
  ]);
});

test("the group: one of three, and the undo may bring back no answer", () => {
  const item = eggs({ item_group: null });
  assert.equal(answerFor(item, "grupo"), "Ninguém respondeu ainda");
  assert.deepEqual(value(item, "grupo", "beverage"), {
    item_group: "beverage",
  });
  for (const bad of ["drink", "", null, undefined, 1])
    assert.match(refusal(item, "grupo", bad), /Não deu para ler/);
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
  assert.deepEqual(value(item, "peso", typed("0,35", "L")), {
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
  assert.deepEqual(value(item, "nome", "  Ovo   branco "), {
    name: "Ovo branco",
  });
  assert.deepEqual(value(item, "contagem", null), { count_package_id: null });

  assert.match(refusal(item, `quanto-${TRAY}`, typed("0", "un")), /maior que/);
  assert.match(
    refusal(item, "perda", { how: "percent", text: "95", guess: false }),
    /0 a 90%/,
  );
  assert.match(refusal(item, "nome", " "), /Escreva o nome/);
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
  assert.match(refusal(eggs(), "receita", "g"), /arquive este insumo/);
  const archived = eggs({
    count_package_id: null,
    packages: [{ ...pack(BOX, "Caixa", null, 12), archived_at: "2026-12-19" }],
  });
  assert.equal(archived.packages.length, 0);
  assert.match(refusal(archived, "receita", "g"), /já teve embalagem/);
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
    name: "Bandeja",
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
    "Nome: Ovo",
    "É comida ou bebida: Comida",
    "Como você usa: Por unidade",
    "Peso de 1 unidade: 50 g",
    "1 caixa tem: 12 bandejas",
    "1 bandeja tem: 30 unidades",
    "Conta em: Bandeja",
    "Vai para o lixo: 10%",
  ]);
  const loss = (loss_percent, loss_status) =>
    rowOf(eggs({ loss_percent, loss_status }), "perda").answer;
  assert.equal(loss(0, "informed"), "Nada, usa tudo");
  assert.equal(loss(null, "missing"), "Não sei");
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
  assert.equal(size("purchased"), "Só precisa se você compra por quilo");
  assert.equal(size("prepared"), "Não sei");
});

test("the names on the home: all of two, then how many more", () => {
  assert.equal(namesLine(["Pão"]), "Pão");
  assert.equal(namesLine(["Pão", "Alface"]), "Pão e Alface");
  assert.equal(namesLine(["Pão", "Alface", "Ovo"]), "Pão, Alface e mais 1");
});

test("the packages in use are offered in another size, once each", () => {
  assert.deepEqual(otherSizes(["Caixa", "Bandeja", "Caixa de 20"]), [
    "Caixa",
    "Bandeja",
  ]);
  assert.deepEqual(otherSizes(["Caixa de 20"]), ["Caixa"]);
  assert.deepEqual(otherSizes(["Engradado", "Cesta de vime"]), [
    "Engradado",
    "Cesta de vime",
  ]);
});

test("another size gets its name from the quantity", () => {
  const name = (value, inner, unit, base = "Caixa", used = ["Caixa"]) =>
    sizedName(base, { value, status: "real" }, inner, unit, used);
  assert.deepEqual(name("20.000000", null, "un"), { name: "Caixa de 20" });
  assert.deepEqual(name("5000.000000", null, "g"), { name: "Caixa de 5 kg" });
  assert.deepEqual(name("500", null, "ml"), { name: "Caixa de 500 ml" });
  assert.deepEqual(name("12", "Bandeja", "un"), {
    name: "Caixa de 12 bandejas",
  });
  assert.deepEqual(name("2", "Engradado", "un", "Fardo"), {
    name: "Fardo de 2 Engradado",
  });
});

test("a name is asked only when the quantity is not enough, and it says why", () => {
  const unknown = sizedName(
    "Caixa",
    { value: null, status: "missing" },
    null,
    "un",
    ["Caixa"],
  );
  assert.match(unknown.why, /já tem caixa\. Sem a quantidade/);
  const twenty = { value: "20", status: "real" };
  const repeated = sizedName("Caixa", twenty, null, "un", [
    "Caixa",
    "CAIXA de 20",
  ]);
  assert.match(repeated.why, /já tem caixa de 20\./);
  const long = sizedName(
    "Engradado muito comprido",
    twenty,
    "Pote com um nome bem comprido da marca",
    "un",
    [],
  );
  assert.match(long.why, /comprido/);
});

test("a package with its size is said like the one it is a size of", () => {
  assert.equal(oneOf("Caixa de 5 L"), "caixa de 5 L");
  assert.equal(countOf(toFraction("3"), "Caixa de 20"), "3 caixas de 20");
  assert.equal(oneOf("Caixa menor"), "“Caixa menor”");
});

test("a name with the quantity in it follows the quantity", () => {
  const rename = (name, quantity, change = {}, inside = null) => {
    const result = renamedBy(
      eggs({
        packages: [
          pack(BOX, name, inside, 20),
          pack(TRAY, "Bandeja", null, 30),
        ],
        ...change,
      }),
      BOX,
      quantity,
    );
    return result && (result.name ?? result.kept);
  };
  const byWeight = { base_unit: "g", unit_size_status: null };
  assert.equal(rename("Caixa de 20", "24.000000"), "Caixa de 24");
  // It said another number already: what is inside is what counts.
  assert.equal(rename("Caixa de 18", "20"), "Caixa de 20");
  assert.equal(rename("Cesta de vime de 20", "24"), "Cesta de vime de 24");
  assert.equal(rename("Caixa de 5 kg", "500", byWeight), "Caixa de 500 g");
  assert.equal(rename("Caixa de 1.500 kg", "2000", byWeight), "Caixa de 2 kg");
  assert.equal(
    rename("Caixa de 12 bandejas", "1", {}, TRAY),
    "Caixa de 1 bandeja",
  );
  assert.equal(
    rename("Caixa de 1 bandeja", "10", {}, TRAY),
    "Caixa de 10 bandejas",
  );
  // Written by hand, or with a number that is not the quantity.
  for (const [name, change, inside] of [
    ["Caixa"],
    ["Caixa menor"],
    ["Caixa de 20 kg"],
    ["Caixa de 20 da feira"],
    ["Caixa com 20"],
    ["Caixa de 20", byWeight],
    ["Caixa de 360", {}, TRAY],
  ])
    assert.equal(rename(name, "24", change, inside), null, name);
  // The same number, or nobody knows it.
  assert.equal(rename("Caixa de 20", "20.000000"), null);
  assert.equal(rename("Caixa de 20", null), null);
});

test("a new name that is taken leaves the old one, and says so", () => {
  const item = eggs({
    packages: [
      pack(BOX, "Caixa de 20", null, 20),
      pack(TRAY, "CAIXA DE 24", null, 24),
    ],
  });
  assert.deepEqual(renamedBy(item, BOX, "24"), {
    kept: "O nome continua “Caixa de 20”, porque este insumo já tem “Caixa de 24”.",
  });
});

test("the name goes with the quantity in the undo, and is checked", () => {
  const columns = { quantity: "24", quantity_status: "real" };
  const read = (name) => readColumns(`quanto-${BOX}`, { ...columns, name });
  assert.deepEqual(read("Caixa de 24"), { ...columns, name: "Caixa de 24" });
  assert.deepEqual(read(undefined), columns);
  for (const bad of ["", null, 3, "a".repeat(61)])
    assert.equal(read(bad), null, String(bad));
});

test("what keeps a package from being taken out", () => {
  const uses = (ids, change) => {
    const found = usesOf(eggs(change), ids);
    return found && [found.counted, found.holders.map((one) => one.name)];
  };
  assert.deepEqual(uses([TRAY]), [true, ["Caixa"]]);
  assert.deepEqual(uses([TRAY], { count_package_id: null }), [
    false,
    ["Caixa"],
  ]);
  assert.equal(uses([BOX]), null);
  // Both together: one does not hold the other any more.
  assert.equal(uses([BOX, TRAY], { count_package_id: null }), null);
});
