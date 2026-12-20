// What a closed count is worth: the sentences and where each answer is given
// (modules/inventory/value.ts). The numbers are tested in pgTAP
// (r24_stock_value.test.sql).
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  byWeight,
  changedPhrase,
  closingPhrase,
  changePhrase,
  estimatedPhrase,
  groupName,
  inOrder,
  needsGroup,
  partialPhrase,
  pathOf,
  ranOut,
  recipePhrase,
  updatedMessage,
  updatePhrase,
  valueLine,
  whyPhrase,
} from "../modules/inventory/value.ts";

const plain = (text) => text.replaceAll("\u00a0", " ");
const total = (more) =>
  plain(
    partialPhrase({
      notCounted: 0,
      noValue: 0,
      known: "17900.00",
      estimated: 0,
      ...more,
    }),
  );

test("what is out of the total comes with what the rest adds up to", () => {
  assert.equal(
    total({ noValue: 3 }),
    "3 insumos ainda estão sem valor. Sem eles, o estoque soma R$ 17.900,00.",
  );
  assert.equal(
    total({ noValue: 1 }),
    "1 insumo ainda está sem valor. Sem ele, o estoque soma R$ 17.900,00.",
  );
  assert.equal(
    total({ notCounted: 4, estimated: 2 }),
    "4 insumos não foram contados. Sem eles, o estoque soma R$ 17.900,00, uma parte estimada.",
  );
  // One amount for both: one sentence.
  assert.equal(
    total({ notCounted: 1, noValue: 1 }),
    "1 insumo não foi contado e 1 ainda está sem valor. Sem eles, o estoque soma R$ 17.900,00.",
  );
  // Nothing has a value: R$ 0,00 would look like an answer.
  assert.equal(
    total({ noValue: 3, known: "0.00" }),
    "3 insumos ainda estão sem valor.",
  );
  assert.match(estimatedPhrase(1), /^o valor de 1 insumo não/);
  assert.match(estimatedPhrase(5), /^o valor de 5 insumos não/);
});

test("the groups are always in the same order, the items with none at the end", () => {
  const groups = [null, "other", "beverage", "food"].map((group) => ({
    group,
    value: "1.00",
    status: "real",
  }));
  assert.deepEqual(
    inOrder(groups).map((one) => groupName(one.group)),
    ["Comida", "Bebida", "Outros", "Sem grupo"],
  );
});

const worth = (itemId, value, status = "real", group = "food") => ({
  itemId,
  group,
  quantity: "1000",
  unitCost: "0.062",
  value,
  status,
  why: null,
});

test("no value first, then the estimates, then from the most expensive", () => {
  const values = [
    worth("cheap", "9.00"),
    worth("dear", "1000.00"),
    worth("guess", "20.00", "simulated"),
    worth("no group", "30.00", "real", null),
    worth("ran out, no group", "0.00", "real", null),
    worth("none", null, "missing"),
  ];
  assert.deepEqual(
    byWeight(values).map((one) => one.itemId),
    ["none", "no group", "guess", "dear", "cheap", "ran out, no group"],
  );
  assert.equal(needsGroup(worth("a", null, "missing", null)), true);
  assert.equal(needsGroup(worth("a", "0.00", "real", null)), false);
  assert.equal(needsGroup(worth("a", "5.00")), false);
});

test("the quantity and the cost, as people say them", () => {
  const line = (quantity, unitCost, unit) =>
    plain(valueLine({ quantity, unitCost }, unit) ?? "-");
  assert.equal(line("42000", "0.062", "g"), "42 kg × R$ 62,00 por quilo");
  assert.equal(line("30", "0.95", "un"), "30 unidades × R$ 0,95 por unidade");
  assert.equal(line("8500", null, "g"), "8,5 kg");
  assert.equal(line("0.000000", null, "g"), "Acabou");
  assert.equal(line(null, "0.062", "g"), "-");
});

const milk = { id: "milk", name: "Leite", kind: "purchased" };
const sauce = { id: "sauce", name: "Molho branco", kind: "prepared" };
const say = (reason, { item = milk, of = "milk", status, ...more } = {}) =>
  whyPhrase(
    { itemId: of, status: status ?? "missing" },
    { reason, item, ofCount: false, size: null, path: null, ...more },
  );

test("why there is no value, and the name of who has the answer", () => {
  assert.equal(
    say("purchase_size", { size: "Falta saber quanto vem em 1 garrafa." }),
    "Falta saber quanto vem em 1 garrafa. Toque para responder.",
  );
  assert.equal(
    say("purchase_size", {
      of: "sauce",
      size: "Falta saber quanto vem em 1 garrafa.",
    }),
    "Falta saber quanto vem em 1 garrafa de “Leite”. Toque para responder.",
  );
  assert.equal(
    say("no_purchase", { of: "sauce" }),
    "Falta uma nota de “Leite”. Toque para lançar.",
  );
  assert.equal(
    say("in_doubt", { status: "simulated" }),
    "Estimado: uma compra tem uma dúvida sem resposta. Toque para responder.",
  );
  assert.equal(
    say("more_than_bought", { of: "sauce", status: "simulated" }),
    "Estimado: tem mais de “Leite” do que entrou. Falta lançar uma nota? Toque para lançar.",
  );
});

test("a guess is never offered as a question to answer", () => {
  const guess = (more) => say("guess", { status: "simulated", ...more });
  assert.equal(
    guess({ ofCount: true }),
    "Estimado: a quantidade contada é um chute. Toque para corrigir a contagem.",
  );
  assert.equal(guess(), "Estimado: o custo usa um chute. Toque para ver.");
  assert.equal(
    guess({ of: "sauce" }),
    "Estimado: o custo de “Leite” usa um chute. Toque para ver.",
  );
  assert.equal(
    guess({ item: sauce, of: "sauce" }),
    "Estimado: a receita usa um chute. Toque para ver.",
  );
  for (const ofCount of [true, false])
    assert.doesNotMatch(guess({ ofCount }), /responder/);
});

test("each answer is given where it is asked", () => {
  const path = (reason, more) =>
    pathOf("/empresa/x", reason, "milk", {
      step: null,
      invoice: null,
      ...more,
    });
  const item = "/empresa/x/insumos/milk";
  assert.equal(
    path("purchase_size", { step: "quanto-1" }),
    `${item}?passo=quanto-1`,
  );
  assert.equal(path("purchase_size"), item);
  assert.equal(
    path("in_doubt", { invoice: "lancar/s/p?passo=conferir" }),
    "/empresa/x/compras/lancar/s/p?passo=conferir",
  );
  for (const reason of ["no_purchase", "more_than_bought", "later_price"])
    assert.equal(path(reason), "/empresa/x/compras/lancar");
  assert.equal(path("no_recipe"), `${item}/receita`);
  assert.equal(path("no_yield"), `${item}/receita?passo=rende&de=insumo`);
  assert.equal(path("loss"), `${item}?passo=perda`);
  assert.equal(path("guess"), item);
});

test("how many costs changed after a count closed", () => {
  assert.equal(
    changedPhrase(12),
    "O custo de 12 insumos mudou depois que esta contagem fechou.",
  );
  assert.equal(
    changedPhrase(1, "a contagem de 31/10"),
    "O custo de 1 insumo mudou depois que a contagem de 31/10 fechou.",
  );
});

test("the update says what the total becomes, and what is out of it", () => {
  const sum = (value, known = value) => ({ value, known });
  const phrase = (now, next) => plain(updatePhrase(now, next));
  assert.equal(
    phrase(sum("17900.00"), sum("18420.50")),
    "O estoque vai de R$ 17.900,00 para R$ 18.420,50.",
  );
  assert.equal(
    phrase(sum("40.00"), sum("40.00")),
    "O estoque continua em R$ 40,00.",
  );
  // With something out of one of them, they are not the same thing.
  for (const [now, next] of [
    [sum(null, "182.00"), sum(null, "191.00")],
    [sum(null, "182.00"), sum("191.00")],
    [sum("182.00"), sum(null, "191.00")],
  ])
    assert.equal(
      phrase(now, next),
      "O que dá para somar vai de R$ 182,00 para R$ 191,00.",
    );
  assert.equal(
    phrase(sum(null, "182.00"), sum(null, "182.00")),
    "O que dá para somar continua em R$ 182,00.",
  );
  assert.equal(
    plain(updatedMessage(sum("18420.50"))),
    "Valor atualizado. O estoque vale R$ 18.420,50.",
  );
  assert.equal(
    plain(updatedMessage(sum(null, "191.00"))),
    "Valor atualizado. O que dá para somar é R$ 191,00.",
  );
});

test("what changed in one item, also when only the status did", () => {
  const change = (then, unitCost, status = "real") =>
    plain(changePhrase({ unitCost: then }, { unitCost, status }, "g"));
  assert.equal(
    change("0.062", "0.064"),
    "Mudou depois que fechou: agora R$ 64,00 por quilo.",
  );
  assert.equal(
    change(null, "0.0036"),
    "Já dá para saber o custo: R$ 3,60 por quilo.",
  );
  assert.equal(
    change("0.062", "0.062", "simulated"),
    "Mudou depois que fechou: o custo agora é estimado.",
  );
  assert.equal(
    change("0.062", "0.062"),
    "Mudou depois que fechou: o custo agora é certo.",
  );
  assert.equal(
    change("0.062", null, "missing"),
    "Mudou depois que fechou: hoje não dá para saber o custo.",
  );
});

test("the recipe of today, next to the one that is stored", () => {
  const today = (then, unitCost, status = "informed") =>
    plain(recipePhrase({ unitCost: then }, { unitCost, status }, "g"));
  assert.equal(today("0.01", "0.012"), "Hoje daria R$ 12,00 por quilo.");
  assert.equal(today(null, "0.012"), "Hoje daria R$ 12,00 por quilo.");
  assert.equal(
    today("0.012", "0.012", "simulated"),
    "Hoje daria o mesmo, R$ 12,00 por quilo, mas estimado.",
  );
  assert.equal(
    today("0.012", "0.012"),
    "Hoje daria o mesmo, R$ 12,00 por quilo, e sem estimativa.",
  );
});

test("what ran out, and what was not counted", () => {
  assert.equal(ranOut({ quantity: "0.000000" }), true);
  assert.equal(ranOut({ quantity: "5" }), false);
  assert.equal(ranOut({ quantity: null }), false);
});

test("what it was worth when it closed, only when it changed", () => {
  const closing = (value, known, now) =>
    closingPhrase({ ...now, closing: { value, known } });
  const said = (...args) => {
    const text = closing(...args);
    return text && plain(text);
  };
  assert.equal(
    closingPhrase({ value: "180.00", known: "180.00", closing: null }),
    null,
  );
  assert.equal(
    said("780", "780", { value: "180.00", known: "180.00" }),
    "Quando fechou: R$ 780,00.",
  );
  assert.equal(said("180", "180", { value: "180.00", known: "180.00" }), null);
  assert.equal(
    said("780", "780", { value: null, known: "100.00" }),
    "Quando fechou: R$ 780,00.",
  );
  assert.equal(
    said(null, "100", { value: null, known: "160.00" }),
    "Quando fechou, o que dava para somar era R$ 100,00.",
  );
  assert.equal(said(null, "100", { value: null, known: "100.00" }), null);
  assert.equal(
    said(null, "100", { value: "160.00", known: "160.00" }),
    "Quando fechou, o que dava para somar era R$ 100,00.",
  );
});
