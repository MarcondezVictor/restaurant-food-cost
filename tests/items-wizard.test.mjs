import assert from "node:assert/strict";
import test from "node:test";
import { toDecimal, toFraction } from "../modules/items/fraction.ts";
import {
  answerLines,
  itemLine,
  itemSentences,
  packageSentences,
  questionOf,
} from "../modules/items/summary.ts";
import {
  cleanName,
  isSameName,
  parseTyped,
  searchKey,
  understood,
  understoodPair,
} from "../modules/items/text.ts";
import {
  answerBaseUnit,
  answerInside,
  answerKind,
  answerLoss,
  answerPackage,
  answerQuantity,
  answerResale,
  checkItemName,
  checkPackageName,
  checkPercent,
  checkQuantity,
  checkWeighing,
  emptyAnswers,
  nextStep,
  openStep,
  previousStep,
  readAnswers,
  stepNumber,
  toNewItem,
} from "../modules/items/wizard.ts";

const ID = "7e570000-0000-4000-8000-000000000001";
const UNKNOWN = { known: false };
const typed = (text, unit = "un", guess = false) => ({
  known: true,
  text,
  unit,
  guess,
});

// An egg box: 12 trays of 30, counted in trays.
function eggs(change = {}) {
  let a = { ...emptyAnswers(ID), name: "Ovo", group: "food" };
  a = answerBaseUnit(a, "un");
  a = { ...a, unitSize: typed("50", "g") };
  a = answerPackage(a, "Caixa");
  a = answerInside(a, 0, "Bandeja");
  a = answerQuantity(a, 0, typed("12"));
  a = answerInside(a, 1, null);
  a = answerQuantity(a, 1, typed("30"));
  return { ...a, count: 1, loss: { how: "none" }, ...change };
}
const item = (a) => {
  const built = toNewItem(a);
  assert.ok(built.ok, built.message);
  return built.value;
};

// ---------------------------------------------------------------------------
// Names and numbers
// ---------------------------------------------------------------------------

test("names: white space is cleaned, and capital letters do not make another name", () => {
  assert.equal(cleanName("\t Pão  de\n alho \u00a0"), "Pão de alho");
  assert.equal(cleanName(" \t "), "");
  assert.ok(isSameName("pão  de ALHO", "Pão de alho"));
  assert.ok(!isSameName("Pao", "Pão"));
  assert.equal(searchKey("Pão de ALHO"), "pao de alho");
});

test("a dot is for thousands only before groups of three, and never after a zero", () => {
  const cases = {
    12: "12",
    "1,5": "1.5",
    ",5": "0.5",
    "1.500": "1500",
    "1.500,25": "1500.25",
    "1.000.000": "1000000",
    "0.350": "0.350",
    1.5: "1.5",
    "1.50": "1.50",
    "1.5000": "1.5000",
    ".5": "0.5",
    1500.5: "1500.5",
    1234.567: "1234.567",
    "12,": "12",
    "12.": "12",
    " 12 ": "12",
  };
  for (const [text, expected] of Object.entries(cases))
    assert.equal(parseTyped(text), expected, text);
  for (const text of [
    "",
    "abc",
    "1,5,0",
    "1.5.0",
    "1.50,5",
    "-1",
    "1 500",
    "1e3",
    ".",
    ",",
  ])
    assert.equal(parseTyped(text), null, text);
});

test("what was understood is shown in both sizes", () => {
  assert.equal(understood("0.350", "kg"), "Entendi: 0,35 kg = 350 g");
  assert.equal(understood("1.500", "kg"), "Entendi: 1.500 kg = 1.500.000 g");
  assert.equal(understood("1.500", "g"), "Entendi: 1.500 g = 1,5 kg");
  assert.equal(understood("1,5", "L"), "Entendi: 1,5 L = 1.500 ml");
  assert.equal(understood("1.500", "un"), "Entendi: 1.500");
  assert.equal(understood("12,5", "%"), "Entendi: 12,5%");
  assert.equal(understood("doze", "un"), "");
  assert.equal(understood("", "kg"), "");
});

test("a number must be above zero and inside the limit of the database", () => {
  const message = (text, unit) => checkQuantity(text, unit).message;
  assert.match(message("", "un"), /toque em “Não sei”/);
  assert.match(message("doze", "un"), /^Não entendi/);
  assert.match(message("0", "un"), /maior que zero/);
  assert.match(message("0,0000001", "g"), /maior que zero/);
  assert.match(message("1.001", "kg"), /o máximo é 1\.000 kg/);
  assert.match(message("1000001", "un"), /o máximo é 1\.000\.000\./);
  assert.equal(toDecimal(checkQuantity("1.000", "kg").value, 0), "1000000");
  assert.equal(toDecimal(checkQuantity("0.350", "kg").value, 0), "350");
});

test("loss: from 0 to 90%, typed or weighed", () => {
  assert.equal(toDecimal(checkPercent("12,5").value, 1), "12.5");
  assert.ok(checkPercent("0").ok && checkPercent("90").ok);
  assert.match(checkPercent("90,1").message, /0 a 90%/);
  assert.match(checkPercent("").message, /volte/);

  assert.equal(toDecimal(checkWeighing("1,2", "0,9").value, 6), "25.000000");
  assert.equal(toDecimal(checkWeighing("3", "2").value, 6), "33.333333");
  assert.equal(toDecimal(checkWeighing("2", "2").value, 0), "0");
  const wrong = (before, after) => {
    const { field, message } = checkWeighing(before, after);
    return [field, message];
  };
  assert.equal(wrong("", "1")[0], "before");
  assert.equal(wrong("0", "0")[0], "before");
  assert.equal(wrong("1", "")[0], "after");
  assert.match(wrong("1", "1,1")[1], /não pode ser maior/);
  assert.match(wrong("1", "0,05")[1], /0 a 90%/);
});

test("a repeated name says which one has it", () => {
  assert.match(checkItemName(" ovo ", ["Leite", "Ovo"]).message, /“Ovo”/);
  assert.equal(checkItemName(" Ovo  caipira", ["Ovo"]).value, "Ovo caipira");
  assert.match(checkItemName("\t", []).message, /Escreva/);
  assert.match(checkItemName("a".repeat(121), []).message, /120/);

  assert.match(checkPackageName("CAIXA", ["Caixa"]).message, /já usou caixa/);
  assert.match(
    checkPackageName("engradado", ["Engradado"]).message,
    /já usou “Engradado”/,
  );
  assert.equal(checkPackageName("caixa", []).value, "Caixa");
  assert.match(checkPackageName("a".repeat(61), []).message, /60/);
});

// ---------------------------------------------------------------------------
// Questions
// ---------------------------------------------------------------------------

test("the questions of an egg box, in order", () => {
  const asked = [];
  const ask = (a) => {
    const step = nextStep(a);
    asked.push([stepNumber(step), questionOf(a, step)]);
    return a;
  };
  let a = ask(emptyAnswers(ID));
  a = ask({ ...a, name: "Ovo" });
  a = ask({ ...a, group: "food" });
  a = ask(answerBaseUnit(a, "un"));
  a = ask({ ...a, unitSize: UNKNOWN });
  a = ask(answerPackage(a, "Caixa"));
  a = ask(answerInside(a, 0, "Bandeja"));
  a = ask(answerQuantity(a, 0, typed("12")));
  a = ask(answerInside(a, 1, null));
  a = ask(answerQuantity(a, 1, typed("30")));
  a = ask({ ...a, count: 1 });
  ask(answerLoss(a, "none"));
  assert.deepEqual(asked, [
    [1, "Que insumo é esse?"],
    [1, "É comida ou bebida?"],
    [2, "Como você usa?"],
    [2, "Quanto pesa uma unidade?"],
    [3, "Como ele chega?"],
    [3, "O que vem dentro de 1 caixa?"],
    [3, "Quantas bandejas vêm em 1 caixa?"],
    [3, "O que vem dentro de 1 bandeja?"],
    [3, "Quantas unidades vêm em 1 bandeja?"],
    [4, "Na contagem do estoque, você conta em quê?"],
    [5, "Antes de usar, vai alguma parte para o lixo?"],
    [6, "Confira: Ovo"],
  ]);
});

test("made in house: the same steps, other words", () => {
  let a = {
    ...emptyAnswers(ID),
    name: "Molho branco",
    kind: "prepared",
    group: "food",
  };
  a = answerBaseUnit(a, "g");
  assert.equal(nextStep(a), "chegada", "no unit to weigh");
  assert.equal(questionOf(a, "chegada"), "Como você guarda?");
  a = answerPackage(a, "Pote");
  assert.equal(questionOf(a, "dentro-0"), "O que vai dentro de 1 pote?");
  a = answerInside(a, 0, null);
  assert.equal(questionOf(a, "quanto-0"), "Quanto cabe em 1 pote?");
  assert.match(questionOf(a, "perda"), /^Depois de pronto/);
});

test("a name the person typed gets neutral sentences", () => {
  let a = answerInside(eggs(), 0, "Engradado");
  assert.equal(
    questionOf(a, "quanto-0"),
    "Dentro de 1 caixa, qual a quantidade de “Engradado”?",
  );
  assert.equal(questionOf(a, "dentro-1"), "O que vem dentro de 1 “Engradado”?");
  a = answerQuantity(a, 0, UNKNOWN);
  a = answerInside(a, 1, null);
  a = { ...answerQuantity(a, 1, typed("30")), count: 1 };
  assert.deepEqual(itemSentences(item(a)).slice(0, 3), [
    "1 “Engradado” = 30 unidades.",
    "Falta saber: dentro de 1 caixa, qual a quantidade de “Engradado”.",
    "Você conta em “Engradado”.",
  ]);
  a = answerQuantity(a, 0, typed("4"));
  assert.equal(
    packageSentences(item(a))[0],
    "1 caixa = 4 × “Engradado” = 120 unidades.",
  );
});

test("loose: the counting question is not asked", () => {
  const a = answerPackage(
    answerBaseUnit({ ...emptyAnswers(ID), name: "Sal", group: "food" }, "g"),
    null,
  );
  assert.equal(nextStep(a), "perda");
  assert.equal(item(answerLoss(a, "none")).countLevel, null);
});

test("the address bar opens only what these answers reach", () => {
  const a = answerBaseUnit(
    { ...emptyAnswers(ID), name: "Ovo", group: "food" },
    "un",
  );
  assert.equal(openStep(a, "nome"), "nome");
  assert.equal(openStep(a, "conferir"), "peso");
  assert.equal(openStep(a, "dentro-7"), "peso");
  assert.equal(openStep(a, null), "peso");
  assert.equal(openStep(eggs(), "quanto-1"), "quanto-1");
  assert.equal(previousStep(a, "nome"), null);
  assert.equal(previousStep(a, "receita"), "grupo");
  assert.equal(previousStep(a, "peso"), "receita");
  assert.equal(previousStep(eggs(), "conferir"), "perda");
});

// ---------------------------------------------------------------------------
// "Corrigir": what a change keeps
// ---------------------------------------------------------------------------

test("a correction keeps the other answers", () => {
  const same = eggs();
  assert.equal(nextStep({ ...same, name: "Ovo caipira" }), "conferir");
  assert.equal(nextStep(answerQuantity(same, 0, typed("10"))), "conferir");
  assert.equal(answerBaseUnit(same, "un"), same);
  assert.equal(answerInside(same, 0, "bandeja"), same);
  assert.equal(answerInside(same, 1, null), same);
  assert.equal(answerLoss(same, "none"), same);
  // Another outer package, with the same things inside.
  const fardo = answerPackage(same, "Fardo");
  assert.equal(nextStep(fardo), "conferir");
  assert.equal(
    packageSentences(item(fardo))[0],
    "1 fardo = 12 bandejas = 360 unidades.",
  );
});

test("a correction asks again only what lost its meaning", () => {
  const byWeight = answerBaseUnit(eggs(), "g");
  assert.equal(byWeight.unitSize, null);
  assert.equal(byWeight.levels[0].quantity.text, "12");
  assert.equal(nextStep(byWeight), "quanto-1");

  const other = answerInside(eggs(), 0, "Pacote");
  assert.equal(nextStep(other), "quanto-0");
  assert.deepEqual(other.levels, [
    { name: "Caixa", quantity: null },
    { name: "Pacote", quantity: null },
  ]);
  assert.equal(other.count, null, "it was counted in trays");
  assert.equal(answerInside(eggs({ count: 0 }), 0, null).count, 0);

  assert.equal(nextStep(answerLoss(eggs(), "percent")), "perda-porcentagem");
  assert.equal(nextStep(answerLoss(eggs(), "weigh")), "perda-pesar");
});

test("bought or made in house: only the loss is asked again", () => {
  const a = eggs();
  assert.equal(answerKind(a, "purchased"), a);
  const made = answerKind(a, "prepared");
  assert.equal(nextStep(made), "perda");
  assert.deepEqual({ ...made, kind: a.kind, loss: a.loss }, a);
});

// A pack of 12 cans, sold as it arrives.
function soda(change = {}) {
  let a = answerResale({
    ...emptyAnswers(ID),
    name: "Refrigerante",
    group: "beverage",
  });
  a = answerPackage(a, "Fardo");
  a = answerInside(a, 0, null);
  a = answerQuantity(a, 0, typed("12"));
  return { ...a, count: "base", ...change };
}

test("sold as it arrives: no weight, no loss, and both filled in", () => {
  const a = answerResale({
    ...emptyAnswers(ID),
    name: "Refrigerante",
    group: "beverage",
  });
  assert.equal(nextStep(a), "chegada");
  assert.equal(previousStep(a, "chegada"), "receita");
  assert.equal(nextStep(soda()), "conferir");
  assert.equal(previousStep(soda(), "conferir"), "contagem");
  for (const step of ["peso", "perda"])
    assert.equal(openStep(soda(), step), "conferir");

  const built = item(soda());
  assert.equal(built.baseUnit, "un");
  assert.deepEqual(built.unitSize, {
    value: null,
    status: "missing",
    unit: null,
  });
  assert.deepEqual(built.loss, { value: "0", status: "informed" });
  assert.ok(!itemSentences(built).join().includes("pesa"));
  assert.deepEqual(
    answerLines(soda()).map((line) => line.step),
    ["nome", "grupo", "receita", "chegada", "dentro-0", "quanto-0", "contagem"],
  );
  assert.equal(answerLines(soda())[1].answer, "Bebida");
  assert.equal(answerLines(soda())[2].answer, "Vendo do jeito que chega");
});

test("changing the answer leaves nothing of the one before", () => {
  // By the unit again: the weight and the loss are asked, the pack stays.
  const byUnit = answerBaseUnit(soda(), "un");
  assert.deepEqual(
    [byUnit.resale, byUnit.unitSize, byUnit.loss],
    [false, null, null],
  );
  assert.equal(nextStep(byUnit), "peso");
  assert.equal(byUnit.levels[0].quantity.text, "12");

  // By weight: the 12 was said in units.
  const byWeight = answerBaseUnit(soda(), "g");
  assert.deepEqual(
    [byWeight.resale, byWeight.unitSize, byWeight.loss],
    [false, null, null],
  );
  assert.equal(nextStep(byWeight), "quanto-0");

  // The other way round: the weight of one egg and its loss go away.
  const a = answerResale(eggs({ loss: { how: "unknown" } }));
  assert.deepEqual(a.unitSize, { known: false });
  assert.deepEqual(a.loss, { how: "none" });
  assert.equal(nextStep(a), "conferir");
  assert.deepEqual(answerResale(a), a);

  // Made in house is never sold as it arrives.
  const house = answerKind(soda(), "prepared");
  assert.deepEqual(
    [house.resale, house.baseUnit, house.unitSize, house.loss],
    [false, null, null, null],
  );
  assert.equal(nextStep(house), "receita");
});

test("a draft from before the group only gets that question", () => {
  const old = eggs();
  delete old.group;
  const draft = readAnswers(JSON.parse(JSON.stringify(old)));
  assert.deepEqual(draft, eggs({ group: null }));
  assert.equal(nextStep(draft), "grupo");
  assert.match(toNewItem(draft).message, /Falta responder/);
  assert.equal(nextStep({ ...draft, group: "food" }), "conferir");
});

test("a draft from before the resale answer still opens, and a mixed one does not", () => {
  const old = eggs();
  delete old.resale;
  assert.deepEqual(readAnswers(old), eggs());
  assert.deepEqual(readAnswers(soda()), soda());
  for (const change of [
    { kind: "prepared" },
    { baseUnit: "g" },
    { unitSize: typed("50", "g") },
    { unitSize: null },
    { loss: { how: "unknown" } },
  ])
    assert.equal(readAnswers(soda(change)), null);
});

test("two weights with a dot: one decimal makes the other a decimal", () => {
  for (const [before, after, loss] of [
    ["1.500", "0.900", "40.000000"],
    ["10.500", "9.75", "7.142857"],
    ["1.5", "1.200", "20.000000"],
    // Grams: nothing here can only be a decimal.
    ["1.500", "900", "40.000000"],
    ["1.500", "1.200", "20.000000"],
    // With a comma in use, the dot is for thousands.
    ["1.500", "982,5", "34.500000"],
  ])
    assert.equal(
      toDecimal(checkWeighing(before, after).value, 6),
      loss,
      `${before} and ${after}`,
    );
  assert.deepEqual(understoodPair("1.500", ""), ["Entendi: 1.500", ""]);
  assert.deepEqual(understoodPair("1.500", "0.900"), [
    "Entendi: 1,5",
    "Entendi: 0,9",
  ]);
});

test("a weight is kept while typed, and is an answer only after Continuar", () => {
  const typing = eggs({
    loss: { how: "weigh", before: "2", after: "1", done: false },
  });
  const draft = readAnswers(JSON.parse(JSON.stringify(typing)));
  assert.deepEqual(draft, typing);
  assert.equal(nextStep(draft), "perda-pesar");
  assert.equal(toNewItem(draft).ok, false);
  assert.equal(
    item({ ...draft, loss: { ...draft.loss, done: true } }).loss.value,
    "50.000000",
  );
});

test("every answer has a line to correct, in order", () => {
  const a = eggs({
    unitSize: UNKNOWN,
    loss: { how: "percent", text: "5", guess: true },
  });
  assert.deepEqual(
    answerLines(a).map(({ step, answer }) => [step, answer]),
    [
      ["nome", "Ovo · Comprado"],
      ["grupo", "Comida"],
      ["receita", "Por unidade"],
      ["peso", "Não sei"],
      ["chegada", "Caixa"],
      ["dentro-0", "Bandeja"],
      ["quanto-0", "12 bandejas"],
      ["dentro-1", "O produto direto"],
      ["quanto-1", "30 unidades"],
      ["contagem", "Bandeja"],
      ["perda", "5% (chute)"],
    ],
  );
});

// ---------------------------------------------------------------------------
// The item and its status
// ---------------------------------------------------------------------------

test("looked at, weighed or counted is real; said is informed; a guess is simulated", () => {
  assert.deepEqual(item(eggs()), {
    id: ID,
    name: "Ovo",
    kind: "purchased",
    group: "food",
    baseUnit: "un",
    unitSize: { value: "50.000000", status: "real", unit: "g" },
    loss: { value: "0", status: "informed" },
    packages: [
      {
        name: "Caixa",
        quantity: { value: "12.000000", status: "real" },
        inner: "Bandeja",
      },
      {
        name: "Bandeja",
        quantity: { value: "30.000000", status: "real" },
        inner: null,
      },
    ],
    countLevel: 1,
  });
  const guessed = item(
    eggs({
      unitSize: typed("0,35", "L", true),
      loss: { how: "percent", text: "5", guess: true },
    }),
  );
  assert.deepEqual(guessed.unitSize, {
    value: "350.000000",
    status: "simulated",
    unit: "ml",
  });
  assert.equal(guessed.loss.status, "simulated");
  const loss = (answer) => item(eggs({ loss: answer })).loss;
  assert.equal(
    loss({ how: "percent", text: "5", guess: false }).status,
    "informed",
  );
  assert.deepEqual(
    loss({ how: "weigh", before: "1", after: "0,8", done: true }),
    {
      value: "20.000000",
      status: "real",
    },
  );
});

test("“Não sei” is empty and missing, and the check says what is missing", () => {
  const a = answerQuantity(
    eggs({ unitSize: UNKNOWN, loss: { how: "unknown" } }),
    1,
    UNKNOWN,
  );
  const built = item(a);
  const missing = { value: null, status: "missing" };
  assert.deepEqual(built.loss, missing);
  assert.deepEqual(built.packages[1].quantity, missing);
  assert.deepEqual(built.unitSize, { ...missing, unit: null });
  assert.deepEqual(itemSentences(built), [
    "1 caixa = 12 bandejas.",
    "Falta saber quantas unidades vêm em 1 bandeja.",
    "Você conta em bandejas.",
    "Falta saber quanto vai para o lixo.",
    "É comida.",
  ]);
});

test("the check of a complete item, and its line in the list", () => {
  assert.deepEqual(itemSentences(item(eggs())), [
    "1 caixa = 12 bandejas = 360 unidades.",
    "Você conta em bandejas.",
    "1 unidade pesa 50 g.",
    "Usa tudo, nada vai para o lixo.",
    "É comida.",
  ]);
  assert.equal(itemSentences(item(soda())).at(-1), "É bebida.");
  assert.equal(
    itemSentences(item(eggs({ group: "other" }))).at(-1),
    "Não é comida nem bebida.",
  );
  assert.equal(itemLine(item(eggs())), "Conta em bandeja");
  assert.equal(
    itemLine({ ...item(eggs()), kind: "prepared" }),
    "Feito na casa · conta em bandeja",
  );
  let flour = answerBaseUnit(
    { ...emptyAnswers(ID), name: "Farinha", group: "food" },
    "g",
  );
  flour = answerInside(answerPackage(flour, "Saco"), 0, null);
  flour = answerQuantity(flour, 0, typed("5", "kg"));
  flour = {
    ...flour,
    count: "base",
    loss: { how: "percent", text: "2,5", guess: false },
  };
  assert.deepEqual(itemSentences(item(flour)), [
    "1 saco = 5 kg.",
    "Você conta em quilos (kg).",
    "2,5% vai para o lixo.",
    "É comida.",
  ]);
  assert.equal(itemLine(item(flour)), "Conta em quilo");
});

// ---------------------------------------------------------------------------
// Answers from outside
// ---------------------------------------------------------------------------

test("answers are rebuilt field by field; extra keys are dropped", () => {
  const a = eggs();
  const copy = JSON.parse(JSON.stringify(a));
  assert.deepEqual(readAnswers(copy), a);
  assert.deepEqual(readAnswers({ ...copy, company_id: "x", role: "owner" }), a);
  assert.deepEqual(readAnswers(emptyAnswers(ID)), emptyAnswers(ID));
});

test("broken answers are refused", () => {
  for (const change of [
    { id: "1" },
    { name: 3 },
    { name: "a".repeat(1001) },
    { kind: "stolen" },
    { group: "drink" },
    { group: 1 },
    { baseUnit: "kg" },
    { baseUnit: undefined },
    { unitSize: { known: true, text: "1", unit: "oz", guess: false } },
    {
      unitSize: { known: true, text: "1".repeat(41), unit: "g", guess: false },
    },
    { unitSize: "50" },
    { levels: "Caixa" },
    { levels: [{ name: "Caixa" }] },
    { levels: [] },
    { packaged: false },
    { closed: "yes" },
    { count: 2 },
    { count: -1 },
    { count: 0.5 },
    { loss: { how: "magic" } },
    { loss: { how: "percent", text: 5, guess: false } },
    { levels: Array(6).fill({ name: "Caixa", quantity: null }) },
  ])
    assert.equal(
      readAnswers({ ...eggs(), ...change }),
      null,
      JSON.stringify(change),
    );
  for (const value of [null, undefined, "x", [], 1])
    assert.equal(readAnswers(value), null);
});

test("the server checks every answer again", () => {
  const message = (change) => toNewItem({ ...eggs(), ...change }).message;
  assert.match(message({ loss: null }), /Falta responder/);
  assert.match(message({ unitSize: typed("0", "g") }), /maior que zero/);
  assert.match(message({ unitSize: typed("5", "un") }), /Falta responder/);
  assert.match(
    message({ loss: { how: "percent", text: "95", guess: false } }),
    /0 a 90%/,
  );
  const [box, tray] = eggs().levels;
  assert.match(
    message({ levels: [box, { ...tray, name: "caixa" }] }),
    /já usou/,
  );
  assert.match(
    message({ levels: [{ ...box, quantity: typed("12", "kg") }, tray] }),
    /Falta responder/,
  );
  assert.ok(toFraction(item(eggs()).packages[0].quantity.value));
});
