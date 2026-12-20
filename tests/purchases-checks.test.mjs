// What does not add up in an invoice (modules/purchases/checks.ts). Cases:
// docs/unit-cases.md.
import assert from "node:assert/strict";
import { test } from "node:test";
import { toDecimal, toFraction } from "../modules/items/fraction.ts";
import { reviewInvoice, usualQuantity } from "../modules/purchases/checks.ts";

let next = 0;
// A line of a product, or with `name: null` of something that is not an item.
const line = (name, quantity, value, extra = {}) => ({
  id: `${name ?? "other"}-${(next += 1)}`,
  product: name && { id: name, itemId: `item ${name}` },
  quantity: name && quantity,
  value,
  discount: "0.00",
  base: name
    ? { value: String(Number(quantity) * 360), status: "real" }
    : { value: null, status: "missing" },
  priceConfirmed: false,
  quantityConfirmed: false,
  ...extra,
});
const invoice = (total, lines, extra = {}) => ({
  date: "2026-12-15",
  number: "1234",
  total,
  freight: "0.00",
  charges: "0.00",
  discount: "0.00",
  repeatConfirmed: false,
  lines,
  ...extra,
});
const bought = (total, quantity, quantities = [quantity]) => ({
  quantities,
  paid: total && { date: "2026-12-08", total, quantity },
});
const past = (products = {}, extra = {}) => ({
  products: new Map(Object.entries(products)),
  items: new Map(),
  sameNumber: null,
  sameDayAndTotal: null,
  ...extra,
});
const NOTHING = past();
const EGGS = past({ egg: bought("576.00", "2") });

const money = (value) => toDecimal(value, 2);
const review = (...args) => reviewInvoice(invoice(...args), NOTHING);

test("7b. discount on the whole invoice", () => {
  const found = reviewInvoice(
    invoice("518.40", [line("egg", "2", "576.00")], { discount: "57.60" }),
    EGGS,
  );
  // The checks compare the net value of the line, so there is nothing to ask.
  assert.equal(found.state, "checked");
  assert.equal(money(found.sum), "518.40");
  assert.deepEqual(found.prices, []);
});

test("7c. freight and charges", () => {
  const found = reviewInvoice(
    invoice("608.00", [line("egg", "2", "576.00")], {
      freight: "20.00",
      charges: "12.00",
    }),
    EGGS,
  );
  assert.equal(found.state, "checked");
  assert.deepEqual(found.prices, []);
});

test("7e. one cent off", () => {
  const eggs = line("egg", "2", "576.00");
  const found = review("576.01", [eggs]);
  assert.equal(toDecimal(found.difference, 2), "-0.01");
  assert.equal(found.state, "to_check");
  assert.deepEqual(found.pointed, []);
  // Nobody doubts this line, so its price counts.
  assert.deepEqual(found.inDoubt, []);
  assert.equal(review("576.00", [eggs]).state, "checked");
});

test("7f. price jump", () => {
  const asked = (value, extra) => {
    const eggs = line("egg", "1", value, extra);
    const found = reviewInvoice(invoice(value, [eggs]), EGGS);
    assert.equal(found.state, found.prices.length ? "to_check" : "checked");
    assert.deepEqual(found.inDoubt, found.prices.length ? [eggs.id] : []);
    return found.prices.map((one) => [
      one.per,
      money(one.before),
      money(one.now),
      toDecimal(one.change, 4),
    ]);
  };
  assert.deepEqual(asked("331.20"), []);
  assert.deepEqual(asked("331.21"), [
    ["product", "288.00", "331.21", "0.1500"],
  ]);
  assert.deepEqual(asked("244.80"), []);
  assert.deepEqual(asked("244.79"), [
    ["product", "288.00", "244.79", "-0.1500"],
  ]);
  assert.deepEqual(asked("345.60"), [
    ["product", "288.00", "345.60", "0.2000"],
  ]);
  // "Está certo".
  assert.deepEqual(asked("345.60", { priceConfirmed: true }), []);
  // Net of its own discount.
  const eggs = line("egg", "1", "345.60", { discount: "57.60" });
  assert.deepEqual(reviewInvoice(invoice("288.00", [eggs]), EGGS).prices, []);
});

test("7g. price from another supplier", () => {
  const history = past(
    {},
    {
      items: new Map([
        [
          "item egg",
          {
            date: "2026-12-10",
            cost: { value: toFraction("0.80"), status: "real" },
          },
        ],
      ]),
    },
  );
  const [asked] = reviewInvoice(
    invoice("360.00", [line("egg", "1", "360.00")]),
    history,
  ).prices;
  assert.equal(asked.per, "item");
  assert.equal(asked.date, "2026-12-10");
  assert.equal(money(asked.change), "0.25");
  // With no quantity in base units there is nothing to compare.
  const unknown = line("egg", "1", "360.00", {
    base: { value: null, status: "missing" },
  });
  const found = reviewInvoice(invoice("360.00", [unknown]), history);
  assert.deepEqual(found.prices, []);
  assert.deepEqual(found.noBaseQuantity, [unknown.id]);
  assert.equal(found.state, "checked");
});

test("7h. free goods", () => {
  const history = past({ egg: bought("576.00", "2", ["2", "2", "2", "2"]) });
  const lines = (free) => [
    line("egg", "2", "576.00"),
    line("egg", free, "0.00"),
  ];
  assert.equal(
    reviewInvoice(invoice("576.00", lines("1")), history).state,
    "checked",
  );
  const many = lines("5");
  const found = reviewInvoice(invoice("576.00", many), history);
  assert.deepEqual(found.prices, []);
  assert.deepEqual(
    found.quantities.map((one) => [
      one.lineIds,
      money(one.now),
      money(one.usual),
    ]),
    [[many.map((one) => one.id), "7.00", "2.00"]],
  );
});

const askedQuantity = (now, quantities, extra) => {
  const value = `${288 * Number(now)}.00`;
  const eggs = line("egg", now, value, extra);
  const found = reviewInvoice(
    invoice(value, [eggs]),
    past({ egg: bought("576.00", "2", quantities) }),
  );
  assert.equal(found.state, found.quantities.length ? "to_check" : "checked");
  return found.quantities.length > 0;
};

test("7i. usual quantity", () => {
  assert.equal(askedQuantity("6", ["2", "2", "3", "2"]), false);
  assert.equal(askedQuantity("7", ["2", "2", "3", "2"]), true);
  assert.equal(askedQuantity("70", ["2", "2", "3"]), false);
  assert.equal(
    askedQuantity("7", ["2", "2", "3", "2"], { quantityConfirmed: true }),
    false,
  );
});

test("7j. little came", () => {
  assert.equal(askedQuantity("2", ["6", "6", "6", "6"]), false);
  assert.equal(askedQuantity("1", ["6", "6", "6", "6"]), true);
});

test("the usual is the median of the last 8", () => {
  const usual = (...quantities) => {
    const value = usualQuantity(quantities);
    return value && money(value);
  };
  assert.equal(usual("1", "2", "3"), null);
  assert.equal(usual("1", "2", "3", "40"), "2.50");
  assert.equal(usual("3", "1", "2", "40", "2"), "2.00");
  assert.equal(usual(...Array(8).fill("2"), ...Array(9).fill("90")), "2.00");
});

// --- where the sum went wrong ------------------------------------------------

const point = (total, lines, history = NOTHING) =>
  reviewInvoice(invoice(total, lines), history).pointed.map((one) => [
    one.lineId.split("-")[0],
    one.why,
    one.expected,
  ]);

test("a line worth exactly what is left over", () => {
  const lines = [line("egg", "2", "576.00"), line("milk", "2", "108.00")];
  assert.deepEqual(point("576.00", lines), [["milk", "extra", null]]);
  // Two of them explain it: both are shown.
  assert.deepEqual(point("684.00", [...lines, line("milk", "2", "108.00")]), [
    ["milk", "extra", null],
    ["milk", "extra", null],
  ]);
  // Something that is not an item can be the one, too.
  assert.deepEqual(point("684.00", [...lines, line(null, null, "36.00")]), [
    ["other", "extra", null],
  ]);
});

test("the decimal point in the wrong place", () => {
  const milk = line("milk", "2", "108.00");
  assert.deepEqual(point("684.00", [line("egg", "2", "5760.00"), milk]), [
    ["egg", "decimal", "576.00"],
  ]);
  assert.deepEqual(point("684.00", [line("egg", "2", "5.76"), milk]), [
    ["egg", "decimal", "576.00"],
  ]);
  // Half a cent is no price.
  assert.deepEqual(
    point("100.55", [line("egg", "2", "5.55"), line("milk", "2", "100.00")]),
    [],
  );
});

test("two digits swapped", () => {
  const eggs = line("egg", "2", "576.00");
  assert.deepEqual(point("684.00", [eggs, line("milk", "2", "180.00")]), [
    ["milk", "swapped", "108.00"],
  ]);
  assert.deepEqual(point("630.00", [eggs, line("mushroom", "1", "45.00")]), [
    ["mushroom", "swapped", "54.00"],
  ]);
  // The discount of the line has to fit in what it should be.
  assert.deepEqual(
    point("467.00", [
      eggs,
      line("milk", "2", "180.00", { discount: "109.00" }),
    ]),
    [],
  );
});

test("nothing explains it: the line furthest from its last price", () => {
  const history = past({
    egg: bought("576.00", "2"),
    milk: bought("108.00", "2"),
  });
  const lines = [line("egg", "2", "700.00"), line("milk", "2", "160.00")];
  const found = reviewInvoice(invoice("800.00", lines), history);
  assert.deepEqual(
    found.pointed.map((one) => [one.lineId, one.why]),
    [[lines[1].id, "far"]],
  );
  // That one is not asked about twice, and both wait for an answer.
  assert.deepEqual(
    found.prices.map((one) => one.lineId),
    [lines[0].id],
  );
  assert.deepEqual(
    found.inDoubt,
    lines.map((one) => one.id),
  );
  // All the prices look fine: no line is pointed to.
  assert.deepEqual(point("800.00", [line("egg", "2", "580.00")], history), []);
});

test("a price is pointed to only on the side of the difference", () => {
  const history = past({
    egg: bought("288.00", "1"),
    milk: bought("108.00", "2"),
  });
  const look = (total, lines) => {
    const found = reviewInvoice(invoice(total, lines), history);
    assert.equal(found.state, "to_check");
    // Pointed to or only asked about, the price waits for an answer.
    assert.deepEqual(
      found.inDoubt,
      lines.map((one) => one.id),
    );
    return {
      pointed: found.pointed.map((one) => [
        one.lineId.split("-")[0],
        one.why,
        money(one.price.before),
        money(one.price.now),
      ]),
      asked: found.prices.map((one) => one.lineId.split("-")[0]),
    };
  };
  const dear = line("egg", "1", "400.00");
  const cheap = line("egg", "1", "200.00");

  assert.deepEqual(look("500.00", [dear]), { pointed: [], asked: ["egg"] });
  assert.deepEqual(look("330.00", [dear]), {
    pointed: [["egg", "far", "288.00", "400.00"]],
    asked: [],
  });
  assert.deepEqual(look("330.00", [cheap]), {
    pointed: [["egg", "far", "288.00", "200.00"]],
    asked: [],
  });
  assert.deepEqual(look("170.00", [cheap]), { pointed: [], asked: ["egg"] });
  // The milk moved less, but to the side that explains it.
  assert.deepEqual(look("520.00", [dear, line("milk", "2", "80.00")]), {
    pointed: [["milk", "far", "54.00", "40.00"]],
    asked: ["egg"],
  });
});

test("an egg box typed ten times more expensive does not become a price", () => {
  const eggs = line("egg", "2", "5760.00");
  const milk = line("milk", "2", "108.00");
  const found = reviewInvoice(invoice("684.00", [eggs, milk]), EGGS);
  assert.equal(found.state, "to_check");
  assert.deepEqual(found.inDoubt, [eggs.id]);
});

// --- the same paper twice -----------------------------------------------------

test("the same number, or the same day and total with no number", () => {
  const other = {
    id: "x",
    number: "1234",
    date: "2026-12-15",
    total: "576.00",
  };
  const eggs = [line("egg", "2", "576.00")];
  const found = (extra, history) =>
    reviewInvoice(invoice("576.00", eggs, extra), past({}, history));
  const repeated = found({}, { sameNumber: other });
  assert.equal(repeated.sameNumber, other);
  assert.equal(repeated.state, "to_check");

  const unnumbered = { number: null };
  const maybe = found(unnumbered, { sameDayAndTotal: other });
  assert.equal(maybe.maybeSame, other);
  assert.equal(maybe.state, "to_check");
  // It says nothing about the price of a line.
  assert.deepEqual(maybe.inDoubt, []);
  assert.equal(
    found({ ...unnumbered, repeatConfirmed: true }, { sameDayAndTotal: other })
      .state,
    "checked",
  );
  // Two numbers that are different are two papers.
  assert.equal(
    found({ number: "99" }, { sameDayAndTotal: other }).state,
    "checked",
  );
});
