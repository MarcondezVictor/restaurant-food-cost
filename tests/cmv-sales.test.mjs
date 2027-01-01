// The sales of a period and the food cost as a percentage of them (#113):
// modules/cmv/rules.ts and the sentences of modules/cmv/text.ts. The
// percentage itself is tested in pgTAP (food_cost_sales.test.sql).
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  beverageOf,
  checkFood,
  checkSales,
  dayAfter,
  isAboveSales,
  percentGap,
  percentOf,
  isDay,
  readSalesInput,
} from "../modules/cmv/rules.ts";
import {
  aboveSalesPhrase,
  daysChangedMessage,
  formatPercent,
  percentGapPhrase,
  restLine,
  salesDays,
  salesLine,
  salesMeaning,
  salesQuestion,
} from "../modules/cmv/text.ts";

const TODAY = "2026-12-30";
const plain = (text) => text && text.replaceAll("\u00a0", " ");
const PERIOD = { openingId: "x", opening: "2026-12-01", closing: "2026-12-29" };

test("the sales are read as they are typed", () => {
  assert.deepEqual(checkSales("110,000.00"), { ok: true, value: "110000.00" });
  assert.deepEqual(checkSales("110000"), { ok: true, value: "110000.00" });
  assert.deepEqual(checkSales("0.01"), { ok: true, value: "0.01" });
  assert.deepEqual(checkSales("100,000,000"), {
    ok: true,
    value: "100000000.00",
  });
});

test("sales that cannot be saved say what to do", () => {
  assert.deepEqual(checkSales(" "), {
    ok: false,
    message: "Type how much the house sold.",
  });
  assert.deepEqual(checkSales("0"), {
    ok: false,
    message: "The sales must be more than zero.",
  });
  assert.equal(checkSales("100,000,000.01").ok, false);
  assert.equal(checkSales("1.234").ok, false);
  // A decimal comma is refused, never read as another number.
  assert.equal(checkSales("110.000,00").ok, false);
  assert.equal(checkSales("0,01").ok, false);
  assert.equal(checkSales("-5").ok, false);
  assert.equal(checkSales("NaN").ok, false);
  assert.equal(checkSales("Infinity").ok, false);
});

test("food goes from zero to the total, and beverage is the rest", () => {
  assert.deepEqual(checkFood("88,000", "110000.00"), {
    ok: true,
    value: "88000.00",
  });
  assert.deepEqual(checkFood("0", "110000.00"), { ok: true, value: "0.00" });
  assert.deepEqual(checkFood("110,000.00", "110000.00"), {
    ok: true,
    value: "110000.00",
  });
  assert.deepEqual(checkFood("110,000.01", "110000.00"), {
    ok: false,
    message: "The food is more than the total. Check both.",
  });
  assert.equal(checkFood("", "100.00").ok, false);
  assert.equal(beverageOf("110000.00", "88000.00"), "22000.00");
  assert.equal(beverageOf("100.00", "100.00"), "0.00");
});

test("the server reads the total, the food only when it was typed, and the two days", () => {
  const days = { opening: "2026-12-01", closing: "2026-12-29" };
  assert.deepEqual(readSalesInput({ total: "100,000", food: null, ...days }), {
    ok: true,
    value: { total: "100000.00", food: null, ...days },
  });
  assert.deepEqual(
    readSalesInput({ total: "100000.00", food: "80000.00", ...days }),
    { ok: true, value: { total: "100000.00", food: "80000.00", ...days } },
  );
  assert.equal(readSalesInput({ total: 100, ...days }).ok, false);
  assert.equal(readSalesInput({ total: "100", food: 50, ...days }).ok, false);
  assert.equal(
    readSalesInput({ total: "100", food: "101", ...days }).ok,
    false,
  );
});

test("the percentage before saving, and the cost above the sales", () => {
  assert.equal(percentOf("28000.00", "100000.00"), "28.000000");
  assert.equal(percentOf("28000.00", "25000.00"), "112.000000");
  assert.equal(isAboveSales("28000.00", "25000.00"), true);
  assert.equal(isAboveSales("28000.00", "28000.00"), false);
  assert.equal(isAboveSales(null, "1.00"), false);
  assert.equal(
    aboveSalesPhrase(percentOf("28000.00", "25000.00")),
    "The cost is more than the sales (112%). Check the total you typed.",
  );
});

test("the percentage has one decimal, with a dot", () => {
  assert.equal(formatPercent("28.40000000000000000000"), "28.4%");
  assert.equal(formatPercent("28"), "28.0%");
  assert.equal(formatPercent("21.95"), "22.0%");
  assert.equal(formatPercent("-0.5"), "-0.5%");
});

test("the days to add up start the day after the opening count", () => {
  assert.equal(dayAfter("2026-12-31"), "2027-01-01");
  assert.equal(dayAfter("2028-02-28"), "2028-02-29");
  assert.equal(salesDays(PERIOD, TODAY), "2 Dec to 29 Dec");
  assert.equal(
    salesQuestion(PERIOD, TODAY),
    "How much did the house sell from 2 Dec to 29 Dec?",
  );
});

const cost = (more) => ({
  percent: null,
  sales: null,
  sold: "28000.00",
  soldStatus: "real",
  ...more,
});

test("why there is no percentage (14c, 14d, 14l)", () => {
  assert.equal(
    percentGap(cost({ percent: "28" }), { food: null }, "total"),
    null,
  );
  assert.equal(percentGap(cost(), null, "total"), "no_sales");
  assert.equal(percentGap(cost(), null, "food"), "no_sales");
  assert.equal(percentGap(cost(), { food: null }, "food"), "not_split");
  assert.equal(
    percentGap(cost({ sales: "0.00" }), { food: "100.00" }, "beverage"),
    "no_sales_here",
  );
  assert.equal(
    percentGap(
      cost({ sold: null, soldStatus: "missing", sales: "1.00" }),
      { food: null },
      "total",
    ),
    "no_sold",
  );
  assert.equal(percentGapPhrase("no_sales", "total"), "Missing: the sales.");
  assert.equal(
    percentGapPhrase("not_split", "food"),
    "Split the sales to see it.",
  );
  // One group and items with no group: the sales screen does not ask to split,
  // so the way there is to answer the group first (review of PR #118).
  assert.equal(
    percentGapPhrase("not_split", "food", false),
    "Say first which ingredients are food or beverage. Then the sales can be split.",
  );
  assert.equal(
    percentGapPhrase("no_sales_here", "beverage"),
    "No beverage sales in the period.",
  );
  assert.equal(
    percentGapPhrase("no_sold", "total"),
    "Missing: the cost of the period.",
  );
});

test("the sales in a sentence", () => {
  assert.equal(
    plain(salesMeaning("total", "110000.00")),
    "Sales: R$ 110,000.00.",
  );
  assert.equal(
    plain(salesMeaning("beverage", "22000.00")),
    "Beverage sales: R$ 22,000.00.",
  );
  assert.equal(
    plain(restLine("22000.00")),
    "Beverage: R$ 22,000.00, the rest.",
  );
  assert.equal(salesLine(null), "Not typed yet. Tap to type.");
  assert.equal(
    plain(salesLine({ id: "x", total: "110000.00", food: null })),
    "R$ 110,000.00, food and beverage not split.",
  );
  assert.equal(
    plain(salesLine({ id: "x", total: "110000.00", food: "88000.00" })),
    "R$ 110,000.00: food R$ 88,000.00 and beverage R$ 22,000.00.",
  );
});

test("the days the screen asked about must be real days", () => {
  assert.equal(isDay("2026-12-20"), true);
  assert.equal(isDay("2028-02-29"), true);
  for (const wrong of [
    "2026-02-30",
    "2026-12-1",
    "20/12/2026",
    "",
    null,
    20261220,
  ])
    assert.equal(isDay(wrong), false, String(wrong));
  const days = { opening: "2026-12-01", closing: "2026-12-29" };
  for (const sent of [
    { closing: days.closing },
    { opening: days.opening },
    { ...days, closing: "yesterday" },
  ])
    assert.equal(readSalesInput({ total: "100", ...sent }).ok, false);
});

test("the period changed while the sales were typed", () => {
  assert.equal(
    daysChangedMessage(
      { openingId: "x", opening: "2026-12-16", closing: "2026-12-20" },
      TODAY,
    ),
    "The days changed while you were typing: now from 17 Dec to 20 Dec. Check the sales of these days.",
  );
});
