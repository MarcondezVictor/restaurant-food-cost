// What left the stock between two counts: the order, the sentences and the file
// for Excel (modules/inventory/usage.ts). The numbers are tested in pgTAP
// (stock_usage.test.sql).
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  comparePhrase,
  daysBetween,
  isTooMuch,
  missingPhrase,
  signedMoney,
  splitUsage,
  usageFile,
  usageFileName,
  usedPhrase,
} from "../modules/inventory/usage.ts";

const plain = (text) => text && text.replaceAll("\u00a0", " ");
const item = (more) => ({
  itemId: "1",
  name: "Picanha",
  unit: "g",
  kind: "purchased",
  group: "food",
  opening: "5000",
  bought: "40000",
  closing: "3000",
  used: "42000",
  unitCost: "0.069",
  value: "2898.00",
  status: "real",
  why: null,
  before: { used: "35000", value: "2135.00", status: "real", reason: null },
  ...more,
});
const last = (more) => ({ ...item().before, ...more });
const WEEK = { days: 7, daysBefore: 7, before: "1 Nov" };
const compared = (more, period = WEEK) =>
  plain(comparePhrase(item(more), period));

test("Conferir looks at the number, and not at the reason", () => {
  const why = (reason) => ({ reason });
  // A line in doubt, or an item never bought, has another reason.
  for (const reason of ["in_doubt", "no_purchase", "more_than_bought"])
    assert.ok(isTooMuch(item({ used: "-13000", why: why(reason) })), reason);
  // The missing invoice came in, and the cost was not updated yet.
  assert.ok(!isTooMuch(item({ used: "15000", why: why("more_than_bought") })));
  // More sauce was made: normal.
  assert.ok(!isTooMuch(item({ kind: "prepared", used: "-2000" })));
  assert.ok(!isTooMuch(item({ used: null })));
  assert.ok(!isTooMuch(item({ used: "0" })));
});

test("the list: what does not add up, then from the most expensive, then what is missing", () => {
  const all = [
    item({ name: "Water", used: "1", value: "9.50" }),
    item({ name: "Salt", used: null, value: null }),
    item({ name: "Soda", used: "-6", value: "-12.00" }),
    item({ name: "Cheese", used: "-1", value: null }),
    item({ name: "Garlic", used: "10", value: null }),
    item({ name: "Sauce", kind: "prepared", used: "-2000", value: "-24.00" }),
    item({ name: "Picanha", value: "100.00" }),
    item({ name: "Banana", used: "0", value: "0.00" }),
  ];
  const names = (list) => list.map((one) => one.name);
  const { check, known, missing } = splitUsage(all);
  assert.deepEqual(names(check), ["Soda", "Cheese"]);
  assert.deepEqual(names(known), ["Picanha", "Water", "Banana", "Sauce"]);
  assert.deepEqual(names(missing), ["Garlic", "Salt"]);
});

test("how much left, in kitchen language", () => {
  assert.equal(usedPhrase(item()), "42 kg");
  assert.equal(usedPhrase(item({ used: "0" })), "Nothing was used");
  assert.equal(usedPhrase(item({ used: null })), null);
  assert.equal(
    usedPhrase(item({ used: "-6", unit: "un" })),
    "6 units more than it could have",
  );
  const sauce = (used) => usedPhrase(item({ kind: "prepared", used }));
  assert.equal(sauce("-2000"), "2 kg more in stock");
  assert.equal(sauce("2000"), "2 kg less in stock");
  assert.equal(sauce("0"), "The stock did not change");
  assert.equal(plain(signedMoney("-24.00")), "−R$ 24.00");
  assert.equal(plain(signedMoney("2898.00")), "R$ 2,898.00");
});

test("with no number, it says which one is missing", () => {
  const says = (more) =>
    missingPhrase(item({ used: null, value: null, ...more }), {
      from: "8 Nov",
      to: "15 Nov",
    });
  assert.equal(says({ opening: null }), "Not counted on 8 Nov.");
  assert.equal(says({ closing: null }), "Not counted on 15 Nov.");
  assert.equal(
    says({ opening: null, closing: null }),
    "Missing: the quantity on 8 Nov and on 15 Nov.",
  );
  assert.equal(
    says({ closing: null, why: { reason: "count_size" } }),
    "Missing: the size of the package counted on 15 Nov.",
  );
  assert.equal(says({ bought: null }), "Missing: the size of a purchase.");
  assert.equal(says({ used: "42000" }), "Missing: the cost.");
});

test("12a. The same number of days: the change is in the total", () => {
  assert.equal(
    compared(),
    "The week before: 35 kg (R$ 2,135.00). 7 kg and R$ 763.00 more.",
  );
  assert.equal(
    compared({}, { ...WEEK, days: 10, daysBefore: 10 }),
    "The period before: 35 kg (R$ 2,135.00). 7 kg and R$ 763.00 more.",
  );
  assert.equal(
    compared({ used: "34000", value: "2346.00" }),
    "The week before: 35 kg (R$ 2,135.00). 1 kg less, but it cost R$ 211.00 more.",
  );
  assert.equal(
    compared({ used: "35000", value: "2135.00" }),
    "The week before: 35 kg (R$ 2,135.00). The same amount.",
  );
  assert.equal(
    compared({ used: "35000", value: "2100.00" }),
    "The week before: 35 kg (R$ 2,135.00). The same amount, and it cost R$ 35.00 less.",
  );
  assert.equal(
    compared({ before: last({ value: null }) }),
    "The week before: 35 kg. 7 kg more.",
  );
  assert.equal(
    compared({ before: last({ used: "0", value: "0.00" }) }),
    "The week before: nothing was used (R$ 0.00). 42 kg and R$ 2,898.00 more.",
  );
});

test("12i. Another number of days: the change is per day", () => {
  const LONG = { ...WEEK, days: 10 };
  // 50 kg against 35 kg is not 15 kg more.
  assert.equal(
    compared({ used: "50000" }, LONG),
    "The period before: 35 kg in 7 days (R$ 2,135.00). Per day: 5 kg now, 5 kg before.",
  );
  assert.match(
    compared({ used: "31000" }, { ...WEEK, days: 7, daysBefore: 21 }),
    /Per day: 4\.43 kg now, 1\.67 kg before\.$/,
  );
  assert.match(
    compared({ used: "3500", before: last({ used: "2" }) }, LONG),
    /Per day: 350 g now, under 1 g before\.$/,
  );
  const units = (used, was) =>
    compared({ unit: "un", used, before: last({ used: was }) }, LONG);
  assert.match(units("15", "7"), /Per day: 1\.5 units now, 1 unit before\.$/);
  // In the list, only that.
  assert.equal(
    plain(comparePhrase(item({ used: "50000" }), LONG, true)),
    "Per day: 5 kg now, 5 kg before.",
  );
  assert.equal(daysBetween("2026-11-08", "2026-11-18"), 10);
  // Over the change of the clocks, and of the year.
  assert.equal(daysBetween("2026-12-28", "2027-01-04"), 7);
});

test("with nothing to compare with, it says why", () => {
  // Said once for the whole list.
  assert.equal(compared({ before: null }), null);
  assert.equal(compared({}, { ...WEEK, daysBefore: null }), null);
  const without = (reason) =>
    compared({
      before: { used: null, value: null, status: "missing", reason },
    });
  assert.equal(without("not_counted"), "No comparison: not counted on 1 Nov.");
  assert.equal(
    without("count_size"),
    "No comparison: missing the size of the package counted on 1 Nov.",
  );
  assert.equal(
    without("purchase_size"),
    "No comparison: missing the size of a purchase in the period before.",
  );
  assert.equal(
    compared({ before: last({ used: "-1000" }) }),
    "No comparison: in the period before, the numbers did not add up.",
  );
  assert.equal(compared({ used: "-6000" }), null);
  // How much a sauce changed is not how much was used.
  assert.equal(
    compared({ kind: "prepared", before: last({ used: "1000" }) }),
    "The week before: 1 kg less in stock.",
  );
});

test("the file opens in Excel, with every item", () => {
  const usage = {
    from: { id: "2", date: "2026-11-08" },
    to: "2026-11-15",
    before: "2026-11-01",
    items: [
      item({
        name: "Soda",
        unit: "un",
        opening: "24",
        bought: "0",
        closing: "30",
        used: "-6",
        unitCost: "2.5",
        value: "-15.00",
        status: "simulated",
        group: "beverage",
        before: last({ used: null, value: null, status: "missing" }),
      }),
      item(),
      item({
        name: '=1+1,"Milk"',
        bought: null,
        used: null,
        unitCost: null,
        value: null,
        status: "missing",
        group: null,
      }),
    ],
  };
  assert.equal(usageFileName(usage), "stock-used-2026-11-08-to-2026-11-15.csv");
  const file = usageFile(usage);
  assert.equal(file.codePointAt(0), 0xfeff);
  assert.deepEqual(file.slice(1).split("\r\n"), [
    "Ingredient,Group,Unit,Stock on 8 Nov 2026,Purchases,Stock on 15 Nov 2026,Used,Average cost (R$),Value used (R$),Status,Used from 1 Nov 2026 to 8 Nov 2026,Value used from 1 Nov 2026 to 8 Nov 2026 (R$),Status from 1 Nov 2026 to 8 Nov 2026",
    "Soda,Beverage,un,24,0,30,-6,2.5,-15,Estimated,,,Missing",
    "Picanha,Food,kg,5,40,3,42,69,2898,Real,35,2135,Real",
    // Not a formula, and what is not known is empty, never 0.
    `"'=1+1,""Milk""",No group,kg,5,,3,,,,Missing,35,2135,Real`,
    "",
  ]);
  const first = usageFile({
    ...usage,
    before: null,
    items: [item({ name: "Garlic", used: "333.333333", before: null })],
  });
  assert.deepEqual(first.slice(1).split("\r\n").slice(1), [
    "Garlic,Food,kg,5,40,3,0.333333,69,2898,Real",
    "",
  ]);
});
