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
    "3 ingredients have no value yet. Without them, the stock adds up to R$ 17,900.00.",
  );
  assert.equal(
    total({ noValue: 1 }),
    "1 ingredient has no value yet. Without it, the stock adds up to R$ 17,900.00.",
  );
  assert.equal(
    total({ notCounted: 4, estimated: 2 }),
    "4 ingredients were not counted. Without them, the stock adds up to R$ 17,900.00, part of it estimated.",
  );
  // One amount for both: one sentence.
  assert.equal(
    total({ notCounted: 1, noValue: 1 }),
    "1 ingredient was not counted and 1 has no value yet. Without them, the stock adds up to R$ 17,900.00.",
  );
  // Nothing has a value: R$ 0.00 would look like an answer.
  assert.equal(
    total({ noValue: 3, known: "0.00" }),
    "3 ingredients have no value yet.",
  );
  assert.match(estimatedPhrase(1), /^the value of 1 ingredient is not/);
  assert.match(estimatedPhrase(5), /^the value of 5 ingredients is not/);
});

test("the groups are always in the same order, the items with none at the end", () => {
  const groups = [null, "other", "beverage", "food"].map((group) => ({
    group,
    value: "1.00",
    status: "real",
  }));
  assert.deepEqual(
    inOrder(groups).map((one) => groupName(one.group)),
    ["Food", "Beverage", "Other", "No group"],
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
  assert.equal(line("42000", "0.062", "g"), "42 kg × R$ 62.00 per kilo");
  assert.equal(line("30", "0.95", "un"), "30 units × R$ 0.95 per unit");
  assert.equal(line("8500", null, "g"), "8.5 kg");
  assert.equal(line("0.000000", null, "g"), "None left");
  assert.equal(line(null, "0.062", "g"), "-");
});

const milk = { id: "milk", name: "Milk", kind: "purchased" };
const sauce = { id: "sauce", name: "White sauce", kind: "prepared" };
const say = (reason, { item = milk, of = "milk", status, ...more } = {}) =>
  whyPhrase(
    { itemId: of, status: status ?? "missing" },
    { reason, item, ofCount: false, size: null, path: null, ...more },
  );

test("why there is no value, and the name of who has the answer", () => {
  assert.equal(
    say("purchase_size", { size: "Missing: how much comes in 1 bottle." }),
    "Missing: how much comes in 1 bottle. Tap to answer.",
  );
  assert.equal(
    say("purchase_size", {
      of: "sauce",
      size: "Missing: how much comes in 1 bottle.",
    }),
    "Missing: how much comes in 1 bottle of “Milk”. Tap to answer.",
  );
  assert.equal(
    say("no_purchase", { of: "sauce" }),
    "Missing: an invoice of “Milk”. Tap to add.",
  );
  assert.equal(
    say("in_doubt", { status: "simulated" }),
    "Estimated: a purchase has a question with no answer. Tap to answer.",
  );
  assert.equal(
    say("more_than_bought", { of: "sauce", status: "simulated" }),
    "Estimated: there is more of “Milk” than came in. Is an invoice missing? Tap to add.",
  );
});

test("a guess is never offered as a question to answer", () => {
  const guess = (more) => say("guess", { status: "simulated", ...more });
  assert.equal(
    guess({ ofCount: true }),
    "Estimated: the counted quantity is a guess. Tap to correct the count.",
  );
  assert.equal(guess(), "Estimated: the cost uses a guess. Tap to see.");
  assert.equal(
    guess({ of: "sauce" }),
    "Estimated: the cost of “Milk” uses a guess. Tap to see.",
  );
  assert.equal(
    guess({ item: sauce, of: "sauce" }),
    "Estimated: the recipe uses a guess. Tap to see.",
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
    "The cost of 12 ingredients changed after this count closed.",
  );
  assert.equal(
    changedPhrase(1, "the count of 31 Oct"),
    "The cost of 1 ingredient changed after the count of 31 Oct closed.",
  );
});

test("the update says what the total becomes, and what is out of it", () => {
  const sum = (value, known = value) => ({ value, known });
  const phrase = (now, next) => plain(updatePhrase(now, next));
  assert.equal(
    phrase(sum("17900.00"), sum("18420.50")),
    "The stock goes from R$ 17,900.00 to R$ 18,420.50.",
  );
  assert.equal(
    phrase(sum("40.00"), sum("40.00")),
    "The stock stays at R$ 40.00.",
  );
  // With something out of one of them, they are not the same thing.
  for (const [now, next] of [
    [sum(null, "182.00"), sum(null, "191.00")],
    [sum(null, "182.00"), sum("191.00")],
    [sum("182.00"), sum(null, "191.00")],
  ])
    assert.equal(
      phrase(now, next),
      "What can be added up goes from R$ 182.00 to R$ 191.00.",
    );
  assert.equal(
    phrase(sum(null, "182.00"), sum(null, "182.00")),
    "What can be added up stays at R$ 182.00.",
  );
  assert.equal(
    plain(updatedMessage(sum("18420.50"))),
    "Value updated. The stock is worth R$ 18,420.50.",
  );
  assert.equal(
    plain(updatedMessage(sum(null, "191.00"))),
    "Value updated. What can be added up is R$ 191.00.",
  );
});

test("what changed in one item, also when only the status did", () => {
  const change = (then, unitCost, status = "real") =>
    plain(changePhrase({ unitCost: then }, { unitCost, status }, "g"));
  assert.equal(
    change("0.062", "0.064"),
    "Changed after it closed: now R$ 64.00 per kilo.",
  );
  assert.equal(
    change(null, "0.0036"),
    "The cost is known now: R$ 3.60 per kilo.",
  );
  assert.equal(
    change("0.062", "0.062", "simulated"),
    "Changed after it closed: the cost is now estimated.",
  );
  assert.equal(
    change("0.062", "0.062"),
    "Changed after it closed: the cost is now certain.",
  );
  assert.equal(
    change("0.062", null, "missing"),
    "Changed after it closed: today the cost is not known.",
  );
});

test("the recipe of today, next to the one that is stored", () => {
  const today = (then, unitCost, status = "informed") =>
    plain(recipePhrase({ unitCost: then }, { unitCost, status }, "g"));
  assert.equal(today("0.01", "0.012"), "Today it would be R$ 12.00 per kilo.");
  assert.equal(today(null, "0.012"), "Today it would be R$ 12.00 per kilo.");
  assert.equal(
    today("0.012", "0.012", "simulated"),
    "Today it would be the same, R$ 12.00 per kilo, but estimated.",
  );
  assert.equal(
    today("0.012", "0.012"),
    "Today it would be the same, R$ 12.00 per kilo, and not estimated.",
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
    "When it closed: R$ 780.00.",
  );
  assert.equal(said("180", "180", { value: "180.00", known: "180.00" }), null);
  assert.equal(
    said("780", "780", { value: null, known: "100.00" }),
    "When it closed: R$ 780.00.",
  );
  assert.equal(
    said(null, "100", { value: null, known: "160.00" }),
    "When it closed, what could be added up was R$ 100.00.",
  );
  assert.equal(said(null, "100", { value: null, known: "100.00" }), null);
  assert.equal(
    said(null, "100", { value: "160.00", known: "160.00" }),
    "When it closed, what could be added up was R$ 100.00.",
  );
});
