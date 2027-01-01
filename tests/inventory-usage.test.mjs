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
const WEEK = { days: 7, daysBefore: 7, before: "01/11" };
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
    item({ name: "Água", used: "1", value: "9.50" }),
    item({ name: "Sal", used: null, value: null }),
    item({ name: "Refrigerante", used: "-6", value: "-12.00" }),
    item({ name: "Queijo", used: "-1", value: null }),
    item({ name: "Alho", used: "10", value: null }),
    item({ name: "Molho", kind: "prepared", used: "-2000", value: "-24.00" }),
    item({ name: "Picanha", value: "100.00" }),
    item({ name: "Banana", used: "0", value: "0.00" }),
  ];
  const names = (list) => list.map((one) => one.name);
  const { check, known, missing } = splitUsage(all);
  assert.deepEqual(names(check), ["Refrigerante", "Queijo"]);
  assert.deepEqual(names(known), ["Picanha", "Água", "Banana", "Molho"]);
  assert.deepEqual(names(missing), ["Alho", "Sal"]);
});

test("how much left, in kitchen language", () => {
  assert.equal(usedPhrase(item()), "42 kg");
  assert.equal(usedPhrase(item({ used: "0" })), "Não saiu nada");
  assert.equal(usedPhrase(item({ used: null })), null);
  assert.equal(
    usedPhrase(item({ used: "-6", unit: "un" })),
    "6 unidades a mais do que podia ter",
  );
  const sauce = (used) => usedPhrase(item({ kind: "prepared", used }));
  assert.equal(sauce("-2000"), "2 kg a mais no estoque");
  assert.equal(sauce("2000"), "2 kg a menos no estoque");
  assert.equal(sauce("0"), "O estoque não mudou");
  assert.equal(plain(signedMoney("-24.00")), "−R$ 24,00");
  assert.equal(plain(signedMoney("2898.00")), "R$ 2.898,00");
});

test("with no number, it says which one is missing", () => {
  const says = (more) =>
    missingPhrase(item({ used: null, value: null, ...more }), {
      from: "08/11",
      to: "15/11",
    });
  assert.equal(says({ opening: null }), "Não foi contado em 08/11.");
  assert.equal(says({ closing: null }), "Não foi contado em 15/11.");
  assert.equal(
    says({ opening: null, closing: null }),
    "Falta a quantidade de 08/11 e a de 15/11.",
  );
  assert.equal(
    says({ closing: null, why: { reason: "count_size" } }),
    "Falta o tamanho da embalagem contada em 15/11.",
  );
  assert.equal(says({ bought: null }), "Falta a medida de uma compra.");
  assert.equal(says({ used: "42000" }), "Falta o custo.");
});

test("12a. The same number of days: the change is in the total", () => {
  assert.equal(
    compared(),
    "Na semana antes: 35 kg (R$ 2.135,00). Saíram 7 kg e R$ 763,00 a mais.",
  );
  assert.equal(
    compared({}, { ...WEEK, days: 10, daysBefore: 10 }),
    "No período antes: 35 kg (R$ 2.135,00). Saíram 7 kg e R$ 763,00 a mais.",
  );
  assert.equal(
    compared({ used: "34000", value: "2346.00" }),
    "Na semana antes: 35 kg (R$ 2.135,00). Saiu 1 kg a menos, mas custou R$ 211,00 a mais.",
  );
  assert.equal(
    compared({ used: "35000", value: "2135.00" }),
    "Na semana antes: 35 kg (R$ 2.135,00). Saiu o mesmo.",
  );
  assert.equal(
    compared({ used: "35000", value: "2100.00" }),
    "Na semana antes: 35 kg (R$ 2.135,00). Saiu o mesmo, e custou R$ 35,00 a menos.",
  );
  assert.equal(
    compared({ before: last({ value: null }) }),
    "Na semana antes: 35 kg. Saíram 7 kg a mais.",
  );
  assert.equal(
    compared({ before: last({ used: "0", value: "0.00" }) }),
    "Na semana antes: não saiu nada (R$ 0,00). Saíram 42 kg e R$ 2.898,00 a mais.",
  );
});

test("12i. Another number of days: the change is per day", () => {
  const LONG = { ...WEEK, days: 10 };
  // 50 kg against 35 kg is not 15 kg more.
  assert.equal(
    compared({ used: "50000" }, LONG),
    "No período antes: 35 kg em 7 dias (R$ 2.135,00). Por dia: 5 kg agora, 5 kg antes.",
  );
  assert.match(
    compared({ used: "31000" }, { ...WEEK, days: 7, daysBefore: 21 }),
    /Por dia: 4,43 kg agora, 1,67 kg antes\.$/,
  );
  assert.match(
    compared({ used: "3500", before: last({ used: "2" }) }, LONG),
    /Por dia: 350 g agora, menos de 1 g antes\.$/,
  );
  const units = (used, was) =>
    compared({ unit: "un", used, before: last({ used: was }) }, LONG);
  assert.match(
    units("15", "7"),
    /Por dia: 1,5 unidades agora, 1 unidade antes\.$/,
  );
  // In the list, only that.
  assert.equal(
    plain(comparePhrase(item({ used: "50000" }), LONG, true)),
    "Por dia: 5 kg agora, 5 kg antes.",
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
  assert.equal(
    without("not_counted"),
    "Sem comparação: não foi contado em 01/11.",
  );
  assert.equal(
    without("count_size"),
    "Sem comparação: falta o tamanho da embalagem contada em 01/11.",
  );
  assert.equal(
    without("purchase_size"),
    "Sem comparação: falta o tamanho de uma compra do período antes.",
  );
  assert.equal(
    compared({ before: last({ used: "-1000" }) }),
    "Sem comparação: no período antes, a conta não fechou.",
  );
  assert.equal(compared({ used: "-6000" }), null);
  // How much a sauce changed is not how much was used.
  assert.equal(
    compared({ kind: "prepared", before: last({ used: "1000" }) }),
    "Na semana antes: 1 kg a menos no estoque.",
  );
});

test("the file opens in Excel in Portuguese, with every item", () => {
  const usage = {
    from: { id: "2", date: "2026-11-08" },
    to: "2026-11-15",
    before: "2026-11-01",
    items: [
      item({
        name: "Refrigerante",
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
        name: '=1+1;"Leite"',
        bought: null,
        used: null,
        unitCost: null,
        value: null,
        status: "missing",
        group: null,
      }),
    ],
  };
  assert.equal(
    usageFileName(usage),
    "saiu-do-estoque-2026-11-08-a-2026-11-15.csv",
  );
  const file = usageFile(usage);
  assert.equal(file.codePointAt(0), 0xfeff);
  assert.deepEqual(file.slice(1).split("\r\n"), [
    "Insumo;Grupo;Unidade;Tinha em 08/11/2026;Entrou;Ficou em 15/11/2026;Saiu;Custo médio (R$);Valor que saiu (R$);Situação;Saiu de 01/11/2026 a 08/11/2026;Valor que saiu de 01/11/2026 a 08/11/2026 (R$);Situação de 01/11/2026 a 08/11/2026",
    "Refrigerante;Bebida;un;24;0;30;-6;2,5;-15;Estimated;;;Missing",
    "Picanha;Comida;kg;5;40;3;42;69;2898;Real;35;2135;Real",
    // Not a formula, and what is not known is empty, never 0.
    `"'=1+1;""Leite""";Sem grupo;kg;5;;3;;;;Missing;35;2135;Real`,
    "",
  ]);
  const first = usageFile({
    ...usage,
    before: null,
    items: [item({ name: "Alho", used: "333.333333", before: null })],
  });
  assert.deepEqual(first.slice(1).split("\r\n").slice(1), [
    "Alho;Comida;kg;5;40;3;0,333333;69;2898;Real",
    "",
  ]);
});
