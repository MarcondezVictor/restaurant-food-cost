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
  name: "Lime",
  kind: "to_bar",
  into: ["Lime juice"],
  isCertain: true,
};

test("what is out of the sum, with what the rest adds up to", () => {
  const say = (more) => plain(missingPhrase(sum({ consumed: null, ...more })));
  assert.equal(
    say({ noValue: 4, known: "807.34" }),
    "Missing: the value of 4 ingredients. Without them, what was used from stock adds up to R$ 807.34.",
  );
  assert.equal(
    say({ noValue: 1, known: "-12.00" }),
    "Missing: the value of 1 ingredient. Without it, what was used from stock adds up to −R$ 12.00.",
  );
  assert.equal(
    say({ noValue: 1, known: "0.00" }),
    "Missing: the value of 1 ingredient.",
  );
  // The stock adds up, and what was entered has no cost.
  assert.equal(
    missingPhrase(sum({ sold: null })),
    "Missing: the cost of an ingredient you added.",
  );
});

test("why it is an estimate: first what a person can do now", () => {
  const no = { isConfirmed: false };
  assert.match(soldReason(cost(no), "total"), /is everything added/);
  // The total does not change with what crossed.
  const crossed = cost({ ...no, crossings: [lemon] });
  assert.match(
    soldReason(crossed, "food"),
    /a transfer between kitchen and bar/,
  );
  assert.match(soldReason(crossed, "total"), /is everything added/);
  // Nobody knows if it was made: it does not hold the answer.
  assert.match(
    soldReason(cost({ crossings: [{ ...lemon, isCertain: false }] }), "food"),
    /is not certain/,
  );
  assert.match(
    soldReason(cost({ ...no, total: sum({ sold: "-10.00" }) }), "total"),
    /Check the entries/,
  );
  // Too much food says nothing about the beverage.
  const much = cost({ outflows: [entry({ isTooMuch: true })] });
  assert.match(soldReason(much, "food"), /Check the entries/);
  assert.doesNotMatch(soldReason(much, "beverage"), /Confira/);
  assert.equal(
    soldReason(
      cost({
        items: [{ gap: { kind: "no_group" } }],
        total: sum({ estimated: 2 }),
      }),
      "total",
    ),
    "say if 1 ingredient is food or beverage. See below.",
  );
  assert.equal(
    soldReason(cost({ total: sum({ estimated: 2 }) }), "total"),
    "the value of 2 ingredients is not certain. See the reason below.",
  );
});

test("on the home, the reason does not point below: the answer is on another screen", () => {
  const no = { isConfirmed: false };
  assert.equal(soldReason(cost(no), "total", false), "is everything added?");
  assert.equal(
    soldReason(cost({ crossings: [lemon] }), "food", false),
    "a transfer between kitchen and bar is not added.",
  );
  assert.equal(
    soldReason(cost({ total: sum({ estimated: 2 }) }), "total", false),
    "the value of 2 ingredients is not certain.",
  );
  // Only what has no group is asked: the rest of FoodCost is not needed.
  assert.equal(
    soldReason(
      { ...cost(), items: [{ gap: { kind: "no_group" } }] },
      "total",
      false,
    ),
    "say if 1 ingredient is food or beverage.",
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
    ["Food", "No group"],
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
  assert.match(noPeriodPhrase(false), /^Count the stock to start\./);
  assert.match(noPeriodPhrase(true), /^Finish the next count/);
  assert.equal(
    noValueLine(1),
    "1 ingredient with no value was left out. Tap to see.",
  );
  assert.equal(
    noValueLine(3),
    "3 ingredients with no value were left out. Tap to see.",
  );
});

test("what crossed, seen from each side, and never in the total", () => {
  assert.equal(transferLine("total", "80.00"), null);
  assert.equal(transferLine("food", "0.00"), null);
  assert.deepEqual(transferLine("food", "-80.00"), {
    label: "To the bar",
    isIn: false,
    value: "80.00",
  });
  assert.deepEqual(transferLine("beverage", "80.00"), {
    label: "From the kitchen",
    isIn: true,
    value: "80.00",
  });
  assert.equal(transferLine("food", "5.00").label, "From the bar");
  assert.equal(transferLine("beverage", "-5.00").label, "To the kitchen");
  // The ingredient has no cost.
  assert.equal(transferLine("food", null).value, null);
  assert.ok(isOf("beverage", { kind: "to_bar", from: "food" }));
  assert.ok(!isOf("beverage", { kind: "staff_meal", from: "food" }));
});

test("the ingredient that went to the other side", () => {
  assert.equal(
    crossingPhrase(lemon),
    "Lime juice is beverage and uses Lime, which is food.",
  );
  assert.equal(
    crossingPhrase({ ...lemon, into: ["Lime juice", "Syrup"] }),
    "Lime juice and Syrup are beverage and use Lime, which is food.",
  );
  assert.equal(
    maybePhrase({
      ...lemon,
      name: "Wine",
      kind: "to_kitchen",
      into: ["Sauce"],
    }),
    "Sauce is food and uses Wine, which is beverage. If some was made in this period, add what went to the kitchen.",
  );
  assert.equal(
    amountQuestion("to_bar", "Lime"),
    "How much lime went to the bar?",
  );
  assert.equal(
    amountQuestion("staff_meal", "Egg"),
    "How much egg left the stock?",
  );
  assert.equal(
    costQuestion("to_kitchen", null),
    "How much did the beverage that went to the kitchen cost?",
  );
  assert.equal(
    costQuestion("courtesy", "beverage"),
    "How much did the beverage cost?",
  );
});

test("an entry, in the list and after it is saved", () => {
  assert.equal(outflowLine(entry()), "Food");
  assert.equal(outflowLine(entry({ from: "beverage" })), "Beverage");
  assert.equal(outflowLine(entry({ kind: "to_bar" })), "Value only");
  assert.equal(
    outflowLine(
      entry({ item: { name: "Egg", unit: "un", quantity: "12.000000" } }),
    ),
    "12 units of egg",
  );
  const base = { id: "1", date: TODAY };
  assert.equal(
    plain(
      enteredMessage(
        { ...base, kind: "staff_meal", group: "food", value: "180.00" },
        null,
      ),
    ),
    "Added: staff meals, R$ 180.00.",
  );
  assert.equal(
    enteredMessage(
      { ...base, kind: "to_bar", itemId: "1", unit: "g", quantity: "1500" },
      "Lime",
    ),
    "Added: kitchen to bar, 1.5 kg of lime.",
  );
  assert.equal(takenOutMessage(false), "Entry removed.");
  assert.match(takenOutMessage(true), /That is all/);
});

test("what is missing in an item says the day and the tap", () => {
  const { period } = cost();
  const say = (gap, isMissing = true) =>
    gapPhrase({ itemId: "1", isMissing, gap }, period, TODAY);
  assert.equal(
    say({ kind: "no_line", side: "opening" }),
    "Not in the count of 13 Dec. Tap to say if there was any.",
  );
  assert.equal(
    say({ kind: "no_line", side: "closing" }),
    "Not in the count of 20 Dec. Tap to say if any was left.",
  );
  assert.equal(
    say({ kind: "count", side: "opening", isSize: false }),
    "Not counted on 13 Dec. Tap to count.",
  );
  assert.match(
    say({ kind: "count", side: "closing", isSize: true }),
    /the size of the package counted on 20 Dec/,
  );
  const why = {
    reason: "no_purchase",
    ofCount: false,
    item: { id: "1", name: "Bread", kind: "purchased" },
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
    "R$ 80.00 of purchases that are not ingredients was left out.",
  );
});
