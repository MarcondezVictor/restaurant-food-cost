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
  readSalesInput,
} from "../modules/cmv/rules.ts";
import {
  aboveSalesPhrase,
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
  assert.deepEqual(checkSales("110.000,00"), { ok: true, value: "110000.00" });
  assert.deepEqual(checkSales("110000"), { ok: true, value: "110000.00" });
  assert.deepEqual(checkSales("0,01"), { ok: true, value: "0.01" });
  assert.deepEqual(checkSales("100.000.000"), {
    ok: true,
    value: "100000000.00",
  });
});

test("sales that cannot be saved say what to do", () => {
  assert.deepEqual(checkSales(" "), {
    ok: false,
    message: "Escreva quanto a casa vendeu.",
  });
  assert.deepEqual(checkSales("0"), {
    ok: false,
    message: "As vendas precisam ser maiores que zero.",
  });
  assert.equal(checkSales("100.000.000,01").ok, false);
  assert.equal(checkSales("1,234").ok, false);
  assert.equal(checkSales("-5").ok, false);
  assert.equal(checkSales("NaN").ok, false);
  assert.equal(checkSales("Infinity").ok, false);
});

test("food goes from zero to the total, and beverage is the rest", () => {
  assert.deepEqual(checkFood("88.000", "110000.00"), {
    ok: true,
    value: "88000.00",
  });
  assert.deepEqual(checkFood("0", "110000.00"), { ok: true, value: "0.00" });
  assert.deepEqual(checkFood("110.000,00", "110000.00"), {
    ok: true,
    value: "110000.00",
  });
  assert.deepEqual(checkFood("110.000,01", "110000.00"), {
    ok: false,
    message: "A comida deu mais que o total. Confira os dois.",
  });
  assert.equal(checkFood("", "100.00").ok, false);
  assert.equal(beverageOf("110000.00", "88000.00"), "22000.00");
  assert.equal(beverageOf("100.00", "100.00"), "0.00");
});

test("the server reads the total, and the food only when it was typed", () => {
  assert.deepEqual(readSalesInput({ total: "100.000", food: null }), {
    ok: true,
    value: { total: "100000.00", food: null },
  });
  assert.deepEqual(readSalesInput({ total: "100000.00", food: "80000.00" }), {
    ok: true,
    value: { total: "100000.00", food: "80000.00" },
  });
  assert.equal(readSalesInput({ total: 100 }).ok, false);
  assert.equal(readSalesInput({ total: "100", food: 50 }).ok, false);
  assert.equal(readSalesInput({ total: "100", food: "101" }).ok, false);
});

test("the percentage before saving, and the cost above the sales", () => {
  assert.equal(percentOf("28000.00", "100000.00"), "28.000000");
  assert.equal(percentOf("28000.00", "25000.00"), "112.000000");
  assert.equal(isAboveSales("28000.00", "25000.00"), true);
  assert.equal(isAboveSales("28000.00", "28000.00"), false);
  assert.equal(isAboveSales(null, "1.00"), false);
  assert.equal(
    aboveSalesPhrase(percentOf("28000.00", "25000.00")),
    "O custo deu mais que as vendas (112%). Confira se digitou o total certo.",
  );
});

test("the percentage has one decimal, with a comma", () => {
  assert.equal(formatPercent("28.40000000000000000000"), "28,4%");
  assert.equal(formatPercent("28"), "28,0%");
  assert.equal(formatPercent("21.95"), "22,0%");
  assert.equal(formatPercent("-0.5"), "-0,5%");
});

test("the days to add up start the day after the opening count", () => {
  assert.equal(dayAfter("2026-12-31"), "2027-01-01");
  assert.equal(dayAfter("2028-02-28"), "2028-02-29");
  assert.equal(salesDays(PERIOD, TODAY), "02/12 a 29/12");
  assert.equal(
    salesQuestion(PERIOD, TODAY),
    "Quanto a casa vendeu de 02/12 a 29/12?",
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
  assert.equal(
    percentGapPhrase("no_sales", "total"),
    "Falta digitar as vendas.",
  );
  assert.equal(
    percentGapPhrase("not_split", "food"),
    "Separe as vendas para ver.",
  );
  assert.equal(
    percentGapPhrase("no_sales_here", "beverage"),
    "Não teve venda de bebida no período.",
  );
  assert.equal(
    percentGapPhrase("no_sold", "total"),
    "Falta o custo do período.",
  );
});

test("the sales in a sentence", () => {
  assert.equal(
    plain(salesMeaning("total", "110000.00")),
    "Vendas: R$ 110.000,00.",
  );
  assert.equal(
    plain(salesMeaning("beverage", "22000.00")),
    "Vendas de bebida: R$ 22.000,00.",
  );
  assert.equal(plain(restLine("22000.00")), "Bebida: R$ 22.000,00, o resto.");
  assert.equal(salesLine(null), "Falta digitar. Toque para digitar.");
  assert.equal(
    plain(salesLine({ id: "x", total: "110000.00", food: null })),
    "R$ 110.000,00, sem separar comida e bebida.",
  );
  assert.equal(
    plain(salesLine({ id: "x", total: "110000.00", food: "88000.00" })),
    "R$ 110.000,00: comida R$ 88.000,00 e bebida R$ 22.000,00.",
  );
});
