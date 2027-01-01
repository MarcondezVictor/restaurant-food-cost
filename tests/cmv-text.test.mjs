// The sentences of the food cost (modules/cmv/text.ts). The numbers are tested
// in pgTAP (food_cost.test.sql).
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  amountQuestion,
  costQuestion,
  crossingPhrase,
  enteredMessage,
  gapPhrase,
  groupLines,
  isOf,
  maybePhrase,
  missingPhrase,
  noPeriodPhrase,
  notItemsPhrase,
  noValueLine,
  outflowLine,
  soldReason,
  takenOutMessage,
  transferLine,
} from "../modules/cmv/text.ts";

const TODAY = "2026-12-21";
const plain = (text) => text && text.replaceAll("\u00a0", " ");

const sum = (more) => ({
  opening: "4000.00",
  bought: "2600.00",
  closing: "3600.00",
  consumed: "3000.00",
  consumedStatus: "real",
  known: "3000.00",
  noValue: 0,
  estimated: 0,
  staff: "0.00",
  courtesy: "0.00",
  transfer: "0.00",
  sold: "3000.00",
  soldStatus: "simulated",
  ...more,
});
const cost = (more) => ({
  period: { openingId: "1", opening: "2026-12-13", closing: "2026-12-20" },
  total: sum(),
  groups: { food: sum(), beverage: sum() },
  noGroup: null,
  isConfirmed: true,
  notItems: "0.00",
  items: [],
  outflows: [],
  crossings: [],
  ...more,
});
const entry = (more) => ({
  id: "1",
  kind: "staff_meal",
  date: "2026-12-18",
  from: "food",
  item: null,
  value: "180.00",
  status: "informed",
  isTooMuch: false,
  ...more,
});
const lemon = {
  itemId: "1",
  name: "Limão",
  kind: "to_bar",
  into: ["Suco de limão"],
  isCertain: true,
};

test("what is out of the sum, with what the rest adds up to", () => {
  const say = (more) => plain(missingPhrase(sum({ consumed: null, ...more })));
  assert.equal(
    say({ noValue: 4, known: "807.34" }),
    "Falta o valor de 4 ingredients. Sem eles, o que saiu do estoque soma R$ 807.34.",
  );
  assert.equal(
    say({ noValue: 1, known: "-12.00" }),
    "Falta o valor de 1 ingredient. Sem ele, o que saiu do estoque soma −R$ 12.00.",
  );
  assert.equal(
    say({ noValue: 1, known: "0.00" }),
    "Falta o valor de 1 ingredient.",
  );
  // The stock adds up, and what was entered has no cost.
  assert.equal(
    missingPhrase(sum({ sold: null })),
    "Falta o custo de um insumo que você lançou.",
  );
});

test("why it is an estimate: first what a person can do now", () => {
  const no = { isConfirmed: false };
  assert.match(soldReason(cost(no), "total"), /se tudo foi lançado/);
  // The total does not change with what crossed.
  const crossed = cost({ ...no, crossings: [lemon] });
  assert.match(soldReason(crossed, "food"), /falta lançar uma troca/);
  assert.match(soldReason(crossed, "total"), /se tudo foi lançado/);
  // Nobody knows if it was made: it does not hold the answer.
  assert.match(
    soldReason(cost({ crossings: [{ ...lemon, isCertain: false }] }), "food"),
    /não é certo/,
  );
  assert.match(
    soldReason(cost({ ...no, total: sum({ sold: "-10.00" }) }), "total"),
    /Confira os lançamentos/,
  );
  // Too much food says nothing about the beverage.
  const much = cost({ outflows: [entry({ isTooMuch: true })] });
  assert.match(soldReason(much, "food"), /Confira os lançamentos/);
  assert.doesNotMatch(soldReason(much, "beverage"), /Confira/);
  assert.equal(
    soldReason(
      cost({
        items: [{ gap: { kind: "no_group" } }],
        total: sum({ estimated: 2 }),
      }),
      "total",
    ),
    "falta dizer se 1 ingredient é comida ou bebida. Veja abaixo.",
  );
  assert.equal(
    soldReason(cost({ total: sum({ estimated: 2 }) }), "total"),
    "o valor de 2 ingredients não é certo. Veja abaixo o motivo.",
  );
});

test("on the home, the reason does not point below: the answer is on another screen", () => {
  const no = { isConfirmed: false };
  assert.equal(
    soldReason(cost(no), "total", false),
    "falta dizer se tudo foi lançado.",
  );
  assert.equal(
    soldReason(cost({ crossings: [lemon] }), "food", false),
    "falta lançar uma troca entre a cozinha e o bar.",
  );
  assert.equal(
    soldReason(cost({ total: sum({ estimated: 2 }) }), "total", false),
    "o valor de 2 ingredients não é certo.",
  );
  // Only what has no group is asked: the rest of FoodCost is not needed.
  assert.equal(
    soldReason(
      { ...cost(), items: [{ gap: { kind: "no_group" } }] },
      "total",
      false,
    ),
    "falta dizer se 1 ingredient é comida ou bebida.",
  );
});

test("the card of the home: by group only when there is more than one", () => {
  assert.equal(groupLines(cost({ groups: { food: sum() } })), null);
  // What has no group alone is the total.
  assert.equal(groupLines(cost({ groups: {}, noGroup: sum() })), null);
  assert.deepEqual(
    groupLines(cost({ groups: { food: sum() }, noGroup: sum() })).map(
      (one) => one.label,
    ),
    ["Comida", "Sem grupo"],
  );
  assert.deepEqual(
    groupLines(cost()).map((one) => one.key),
    ["food", "beverage"],
  );
  // An item with no group and nothing sold of it is not news.
  assert.deepEqual(
    groupLines(cost({ noGroup: sum({ sold: "0.000000" }) })).map(
      (one) => one.key,
    ),
    ["food", "beverage"],
  );
  // With no value it is kept: it is what is missing.
  assert.deepEqual(
    groupLines(
      cost({ noGroup: sum({ sold: null, soldStatus: "missing" }) }),
    ).map((one) => one.key),
    ["food", "beverage", "none"],
  );
});

test("the home with no period says what to do, and what has no value is not hidden", () => {
  assert.match(noPeriodPhrase(false), /^Conte o estoque para começar./);
  assert.match(noPeriodPhrase(true), /^Feche a próxima contagem/);
  assert.equal(
    noValueLine(1),
    "1 insumo sem valor ficou de fora. Toque para ver.",
  );
  assert.equal(
    noValueLine(3),
    "3 insumos sem valor ficaram de fora. Toque para ver.",
  );
});

test("what crossed, seen from each side, and never in the total", () => {
  assert.equal(transferLine("total", "80.00"), null);
  assert.equal(transferLine("food", "0.00"), null);
  assert.deepEqual(transferLine("food", "-80.00"), {
    label: "Foi para o bar",
    isIn: false,
    value: "80.00",
  });
  assert.deepEqual(transferLine("beverage", "80.00"), {
    label: "Veio da cozinha",
    isIn: true,
    value: "80.00",
  });
  assert.equal(transferLine("food", "5.00").label, "Veio do bar");
  assert.equal(transferLine("beverage", "-5.00").label, "Foi para a cozinha");
  // The ingredient has no cost.
  assert.equal(transferLine("food", null).value, null);
  assert.ok(isOf("beverage", { kind: "to_bar", from: "food" }));
  assert.ok(!isOf("beverage", { kind: "staff_meal", from: "food" }));
});

test("the ingredient that went to the other side", () => {
  assert.equal(
    crossingPhrase(lemon),
    "Suco de limão é bebida e leva Limão, que é comida.",
  );
  assert.equal(
    crossingPhrase({ ...lemon, into: ["Suco de limão", "Xarope"] }),
    "Suco de limão and Xarope são bebida e levam Limão, que é comida.",
  );
  assert.equal(
    maybePhrase({
      ...lemon,
      name: "Vinho",
      kind: "to_kitchen",
      into: ["Molho"],
    }),
    "Molho é comida e leva Vinho, que é bebida. Se foi feito neste período, lance o que foi para a cozinha.",
  );
  assert.equal(
    amountQuestion("to_bar", "Limão"),
    "Quanto de limão foi para o bar?",
  );
  assert.equal(
    amountQuestion("staff_meal", "Ovo"),
    "Quanto de ovo saiu do estoque?",
  );
  assert.equal(
    costQuestion("to_kitchen", null),
    "Quanto custou o que foi para a cozinha?",
  );
  assert.equal(costQuestion("courtesy", "beverage"), "Quanto custou a bebida?");
});

test("an entry, in the list and after it is saved", () => {
  assert.equal(outflowLine(entry()), "Comida");
  assert.equal(outflowLine(entry({ from: "beverage" })), "Bebida");
  assert.equal(outflowLine(entry({ kind: "to_bar" })), "Só o valor");
  assert.equal(
    outflowLine(
      entry({ item: { name: "Ovo", unit: "un", quantity: "12.000000" } }),
    ),
    "12 units de ovo",
  );
  const base = { id: "1", date: TODAY };
  assert.equal(
    plain(
      enteredMessage(
        { ...base, kind: "staff_meal", group: "food", value: "180.00" },
        null,
      ),
    ),
    "Lançado: comida da equipe, R$ 180.00.",
  );
  assert.equal(
    enteredMessage(
      { ...base, kind: "to_bar", itemId: "1", unit: "g", quantity: "1500" },
      "Limão",
    ),
    "Lançado: da cozinha para o bar, 1.5 kg de limão.",
  );
  assert.equal(takenOutMessage(false), "Lançamento tirado.");
  assert.match(takenOutMessage(true), /já lançou tudo/);
});

test("what is missing in an item says the day and the tap", () => {
  const { period } = cost();
  const say = (gap, isMissing = true) =>
    gapPhrase({ itemId: "1", isMissing, gap }, period, TODAY);
  assert.equal(
    say({ kind: "no_line", side: "opening" }),
    "Não estava na contagem de 13 Dec. Toque para dizer se tinha.",
  );
  assert.equal(
    say({ kind: "no_line", side: "closing" }),
    "Não estava na contagem de 20 Dec. Toque para dizer se ficou.",
  );
  assert.equal(
    say({ kind: "count", side: "opening", isSize: false }),
    "Não foi contado em 13 Dec. Toque para contar.",
  );
  assert.match(
    say({ kind: "count", side: "closing", isSize: true }),
    /tamanho da embalagem contada em 20 Dec/,
  );
  const why = {
    reason: "no_purchase",
    ofCount: false,
    item: { id: "1", name: "Pão", kind: "purchased" },
    size: null,
    path: "/",
  };
  assert.equal(say({ kind: "why", why }), "Missing: an invoice. Tap to add.");
  assert.match(say({ kind: "why", why }, false), /^Estimated\. Missing: /);
});

test("what is not an ingredient is said only when there is some", () => {
  assert.equal(notItemsPhrase("0"), null);
  assert.equal(
    plain(notItemsPhrase("80.00")),
    "R$ 80.00 em compras que não são insumos ficaram de fora.",
  );
});
