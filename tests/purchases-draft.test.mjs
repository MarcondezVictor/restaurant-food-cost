// The invoice while it is typed (modules/purchases/draft.ts) and the sentences
// of its screens (text.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import { toFraction } from "../modules/items/fraction.ts";
import {
  confirmLines,
  currentBase,
  isSameContent,
  MAX_LINES,
  newDraft,
  NO_LINES,
  putLine,
  putPaper,
  readDraft,
  removeLine,
  restoreLine,
  whatIsWrong,
} from "../modules/purchases/draft.ts";
import { checkLineQuantity } from "../modules/purchases/rules.ts";
import {
  arrivalPhrase,
  costPhrase,
  differencePhrase,
  costColumn,
  extrasNotes,
  lineStatus,
  unitCost,
  sharedPhrase,
  formatDay,
  formatMoney,
  isNumberTaken,
  lastTime,
  lineSummary,
  pointedPhrase,
  pricePhrase,
  pricePhrases,
  quantityLabel,
  quantityPhrases,
  toInvoiceProduct,
} from "../modules/purchases/text.ts";

const TODAY = "2026-12-19";
const id = (end) => `00000000-0000-4000-8000-${String(end).padStart(12, "0")}`;
const EGG = id(1);
const OIL = id(2);
const typed = (lineId, productId, quantity, value, discount = "0.00") => ({
  id: id(lineId),
  productId,
  description: null,
  quantity,
  value,
  discount,
});
const paper = {
  date: "2026-12-15",
  arrival: null,
  total: "900.00",
  number: "1234",
};

// Two lines of eggs and one of oil, with every question answered.
function answered() {
  const lines = [
    typed(11, EGG, "2", "576.00"),
    typed(12, EGG, "1", "288.00"),
    typed(13, OIL, "1500", "36.00"),
  ];
  const draft = lines.reduce(putLine, putPaper(newDraft(id(9)), paper));
  const ids = lines.map((one) => one.id);
  return {
    ...confirmLines(
      confirmLines(draft, "priceConfirmed", ids),
      "quantityConfirmed",
      ids,
    ),
    repeatConfirmed: true,
  };
}
const confirmed = (draft) =>
  draft.lines.map(
    (one) =>
      `${one.priceConfirmed ? "price" : "-"} ${one.quantityConfirmed ? "quantity" : "-"}`,
  );
const BOTH = "price quantity";

test("the same answers again keep every “Está certo”", () => {
  const draft = answered();
  assert.deepEqual(confirmed(draft), [BOTH, BOTH, BOTH]);
  const same = putPaper(putLine(draft, typed(11, EGG, "2", "576.00")), paper);
  assert.ok(isSameContent(same, draft));
});

test("another value or discount asks about the price of that line again", () => {
  for (const line of [
    typed(11, EGG, "2", "676.00"),
    typed(11, EGG, "2", "576.00", "10.00"),
  ])
    assert.deepEqual(confirmed(putLine(answered(), line)), [
      "- quantity",
      BOTH,
      BOTH,
    ]);
});

test("another quantity asks about the price, and about every line of the product", () => {
  assert.deepEqual(
    confirmed(putLine(answered(), typed(11, EGG, "3", "576.00"))),
    ["- -", "price -", BOTH],
  );
  // A new line, one taken out, and one put back change the quantity too.
  assert.deepEqual(
    confirmed(putLine(answered(), typed(14, EGG, "1", "288.00"))),
    ["price -", "price -", BOTH, "- -"],
  );
  const gone = answered().lines[0];
  const without = removeLine(answered(), gone.id);
  assert.deepEqual(confirmed(without), ["price -", BOTH]);
  const back = restoreLine(without, gone, 0);
  assert.deepEqual(
    back.lines.map((one) => one.id),
    [11, 12, 13].map(id),
  );
  assert.deepEqual(confirmed(back), ["price -", "price -", BOTH]);
  assert.equal(restoreLine(back, gone, 0), back);
});

test("another date asks everything again; another number or total, only about the repeated invoice", () => {
  const later = putPaper(answered(), { ...paper, date: "2026-12-16" });
  assert.deepEqual(confirmed(later), ["- -", "- -", "- -"]);
  assert.equal(later.repeatConfirmed, false);
  for (const change of [{ total: "901.00" }, { number: null }]) {
    const next = putPaper(answered(), { ...paper, ...change });
    assert.deepEqual(confirmed(next), [BOTH, BOTH, BOTH]);
    assert.equal(next.repeatConfirmed, false);
  }
});

test("the arrival is not on the paper: it asks nothing again, and the same day is empty", () => {
  const later = putPaper(answered(), { ...paper, arrival: "2026-12-17" });
  assert.equal(later.arrival, "2026-12-17");
  assert.deepEqual(confirmed(later), [BOTH, BOTH, BOTH]);
  assert.equal(later.repeatConfirmed, true);
  assert.equal(isSameContent(later, answered()), false);
  const same = putPaper(later, { ...paper, arrival: paper.date });
  assert.equal(same.arrival, null);
  assert.ok(isSameContent(same, answered()));
  // The invoice date moved to the arrival: the same day now.
  const moved = putPaper(later, {
    ...paper,
    date: "2026-12-17",
    arrival: "2026-12-17",
  });
  assert.equal(moved.arrival, null);
});

test("a draft saved before the arrival existed is read as the same day", () => {
  const { arrival, ...old } = answered();
  assert.equal(arrival, null);
  assert.deepEqual(readDraft(JSON.parse(JSON.stringify(old))), answered());
  assert.equal(readDraft({ ...old, arrival: 20261217 }), null);
  assert.equal(readDraft({ ...old, arrival: "x".repeat(201) }), null);
});

test("a draft from outside is read only when every part has the right shape", () => {
  const draft = answered();
  assert.deepEqual(readDraft(JSON.parse(JSON.stringify(draft))), draft);
  const line = draft.lines[0];
  const bad = [
    null,
    "nota",
    [],
    { ...draft, id: "1" },
    { ...draft, version: 0 },
    { ...draft, version: 1.5 },
    { ...draft, total: "NaN" },
    { ...draft, total: 900 },
    { ...draft, freight: "-1.00" },
    { ...draft, discount: null },
    { ...draft, repeatConfirmed: "true" },
    { ...draft, lines: {} },
    { ...draft, lines: Array(MAX_LINES + 1).fill(line) },
    ...[
      { value: "Infinity" },
      { value: "1.5" },
      { quantity: "0" },
      { quantity: "-2" },
      { quantity: "1e3" },
      { quantity: null },
      { description: "Ovo" },
      { productId: null },
      { priceConfirmed: 1 },
    ].map((change) => ({ ...draft, lines: [{ ...line, ...change }] })),
  ];
  for (const one of bad) assert.equal(readDraft(one), null);
});

test("the action checks every answer again", () => {
  const draft = answered();
  const wrong = (change, products = [EGG, OIL]) =>
    whatIsWrong({ ...draft, ...change }, products, TODAY);
  assert.equal(wrong({}), null);
  assert.equal(wrong({ date: TODAY }), null);
  assert.match(wrong({ date: "2026-12-20" }), /ainda não chegou/);
  assert.match(wrong({ date: "2026-02-31" }), /Confira a data/);
  assert.match(wrong({ date: null }), /Confira a data/);
  assert.equal(wrong({ arrival: "2026-12-17" }), null);
  assert.match(wrong({ arrival: "2026-12-20" }), /ainda não chegou/);
  assert.match(wrong({ arrival: "2027-01-17" }), /ainda não chegou/);
  assert.match(wrong({ arrival: "2026-11-13" }), /mais de 31 dias/);
  assert.match(
    wrong({ arrival: "17/12" }),
    /Confira o dia em que a mercadoria/,
  );
  assert.match(wrong({ total: "0.00" }), /maior que zero/);
  assert.match(wrong({ number: "12345678901" }), /até 9 algarismos/);
  assert.equal(wrong({ lines: [] }), NO_LINES);
  assert.match(wrong({}, [EGG]), /não é deste fornecedor/);
  assert.match(
    wrong({ lines: [{ ...draft.lines[0], discount: "576.01" }] }),
    /desconto é maior/,
  );
  const other = { ...draft.lines[0], productId: null, quantity: null };
  assert.match(
    wrong({ lines: [{ ...other, description: "Pix 11 91234-5678" }] }),
    /parece telefone/,
  );
});

test("a line is old only when the package of today says something else", () => {
  const size = (value) => ({ size: { value, status: "real" } });
  const line = (base) => ({
    quantity: "2",
    base: { value: base, status: base === null ? "missing" : "real" },
  });
  const product = size(toFraction("300"));
  assert.equal(currentBase(line("720"), product), "600.000000");
  assert.equal(currentBase(line("600.000000"), product), null);
  assert.equal(currentBase(line(null), product), null);
  assert.equal(currentBase(line("720"), size(null)), null);
});

test("only the repeated number means that the invoice is already there", () => {
  const error = (constraint) => ({
    code: "23505",
    message: `duplicate key value violates unique constraint "${constraint}"`,
  });
  assert.ok(isNumberTaken(error("purchases_supplier_number_key")));
  assert.ok(!isNumberTaken(error("purchase_lines_pkey")));
  assert.ok(!isNumberTaken(error("purchases_pkey")));
  assert.ok(
    !isNumberTaken({ ...error("purchases_supplier_number_key"), code: "1" }),
  );
  assert.ok(!isNumberTaken(null));
});

test("the quantity of a line, in the measure it is stored in", () => {
  const read = (...args) => checkLineQuantity(...args);
  assert.deepEqual(read("1.5", "kg"), { ok: true, value: "1500" });
  assert.deepEqual(read("1,500", "g"), { ok: true, value: "1500" });
  assert.deepEqual(read("350", "g"), { ok: true, value: "350" });
  assert.deepEqual(read("2", null), { ok: true, value: "2" });
  for (const [text, says] of [
    ["", /quanto veio/],
    ["0", /quanto veio/],
    ["duas", /só o número/],
    ["0.0000001", /casas demais/],
    // A decimal comma is refused, never read as another number.
    ["1,5", /só o número/],
    ["99999999999", /grande demais/],
  ])
    assert.match(read(text, null).message, says);
});

// --- sentences --------------------------------------------------------------

const real = (value) => ({ value, status: "real" });
const TRAY = {
  id: id(31),
  name: "Tray",
  quantity: real("30"),
  ofPackageId: null,
};
const eggs = (box = real("12"), packages = {}) => ({
  id: id(21),
  name: "Ovo",
  baseUnit: "un",
  unitSize: { value: null, status: "missing" },
  packages: [
    TRAY,
    { id: id(32), name: "Box", quantity: box, ofPackageId: TRAY.id },
  ],
  ...packages,
});
const product = (way, wayLabel, item) =>
  toInvoiceProduct(
    { id: EGG, itemId: item.id, way, wayLabel, mark: null, archived: false },
    item,
  );
const boxOf = (item) =>
  product({ packageId: id(32), looseUnit: null }, "Box", item);
const BOX = boxOf(eggs());
const BANANA = product(
  { packageId: null, looseUnit: "g" },
  "Solto, por quilo",
  { ...eggs(), name: "Banana", packages: [] },
);
const plain = (text) => text.replaceAll("\u00a0", " ");

test("money and dates are written as on the invoice", () => {
  assert.equal(plain(formatMoney("1038.00")), "R$ 1,038.00");
  assert.equal(plain(formatMoney("9999999.99")), "R$ 9,999,999.99");
  assert.equal(formatDay("2026-12-15", TODAY), "15/12");
  assert.equal(formatDay("2025-12-15", TODAY), "15/12/2025");
  assert.equal(
    plain(costPhrase(toFraction("0.036"), "g")),
    "R$ 36.00 por quilo",
  );
  assert.equal(
    plain(costPhrase(toFraction("0.001"), "un")),
    "menos de R$ 0.01 por unidade",
  );
});

test("a product says what is bought, its price, and what is missing", () => {
  assert.equal(BOX.title, "Ovo, box");
  assert.equal(BOX.missing, null);
  assert.equal(quantityLabel(BOX), "How many boxes");
  assert.equal(
    plain(pricePhrase(BOX, toFraction("288"))),
    "R$ 288.00 cada box",
  );
  assert.equal(quantityLabel(BANANA), "Quanto pesou");
  assert.equal(
    plain(pricePhrase(BANANA, toFraction("0.005"))),
    "R$ 5.00 cada quilo",
  );
  assert.equal(BANANA.missing.step, "peso");
  const unknown = boxOf(eggs({ value: null, status: "missing" }));
  assert.equal(unknown.missing.step, `quanto-${id(32)}`);
  assert.match(
    unknown.missing.sentence,
    /^Missing: how many trays come in 1 box\.$/,
  );
});

test("a line says how much came and what it cost, net", () => {
  const summary = (...args) => plain(lineSummary(...args));
  assert.equal(
    summary(typed(1, EGG, "2", "576.00"), BOX),
    "2 boxes · R$ 576.00",
  );
  assert.equal(
    summary(typed(1, EGG, "1500", "10.00", "2.50"), BANANA),
    "1.5 kg · R$ 7.50",
  );
  assert.equal(
    summary(typed(1, EGG, "1", "5.00", "5.00"), BOX),
    "1 box · de graça",
  );
  assert.equal(
    summary({ quantity: null, value: "54.00", discount: "0.00" }),
    "Não é insumo · R$ 54.00",
  );
  const paid = { date: "2026-12-08", quantity: "2", total: "576.00" };
  assert.equal(
    plain(lastTime(BOX, { quantities: [], paid })),
    "Última vez: 2 boxes por R$ 576.00.",
  );
  assert.equal(lastTime(BOX, undefined), null);
});

test("the sum says what is missing or left over", () => {
  const phrase = (value) => {
    const difference = toFraction(value.replace("-", ""));
    return differencePhrase(
      value.startsWith("-")
        ? { ...difference, top: -difference.top }
        : difference,
    );
  };
  assert.equal(phrase("0"), null);
  assert.equal(plain(phrase("-54")), "Faltam R$ 54.00.");
  assert.equal(plain(phrase("-1")), "Falta R$ 1.00.");
  assert.equal(plain(phrase("0.01")), "Sobraram R$ 0.01.");
});

test("the price of an item says if the freight of the invoice is in it", () => {
  const note = (...purchases) =>
    extrasNotes(purchases.map(([addsUp, ...extras]) => ({ addsUp, extras })));
  assert.deepEqual(note([true]), []);
  assert.deepEqual(note([true, "freight"], [true, "freight"]), [
    "Já com a parte do frete da nota.",
  ]);
  assert.deepEqual(note([true, "discount", "freight", "charges"]), [
    "Já com a parte do frete, dos impostos e do desconto da nota.",
  ]);
  assert.deepEqual(note([false, "freight"]), [
    "A soma da nota não bate, então o frete ainda não entrou neste preço.",
  ]);
  assert.deepEqual(note([true, "freight"], [false, "charges"]), [
    "Já com a parte do frete da nota.",
    "A soma da nota não bate, então os impostos ainda não entraram neste preço.",
  ]);
});

test("the saved invoice says where its freight, taxes and discount went", () => {
  const said = (total, extras, values = ["576.00", "144.00"]) =>
    sharedPhrase({
      freight: "0.00",
      charges: "0.00",
      discount: "0.00",
      ...extras,
      total,
      lines: values.map((value) => ({ value, discount: "0.00" })),
    });
  assert.equal(said("720.00", {}), null);
  assert.equal(
    said("750.00", { freight: "30.00" }),
    "O frete foi dividido entre as linhas, pelo valor de cada uma.",
  );
  const all = { freight: "30.00", charges: "24.00", discount: "18.00" };
  assert.equal(
    said("756.00", all),
    "O frete, os impostos e o desconto foram divididos entre as linhas, pelo valor de cada uma.",
  );
  assert.equal(
    said("756.00", { ...all, freight: "3000.00" }),
    "A soma da nota não bate, então o frete, os impostos e o desconto ainda não entraram nos preços. Confira a nota.",
  );
  assert.equal(
    said("756.00", { ...all, discount: "1800.00" }),
    "O desconto é maior que a nota inteira. Confira o desconto.",
  );
  assert.equal(
    said("20.00", { freight: "20.00" }, ["0.00"]),
    "Tudo veio de graça, então o frete não entrou em nenhum preço.",
  );
});

test("the cost of a line per kilo, litre or unit, never per package", () => {
  const line = (more) => ({
    value: "600.00",
    discount: "24.00",
    cost: null,
    base: { value: "720", status: "real" },
    ...more,
  });
  // 576.00 for 720 eggs.
  assert.equal(plain(unitCost(line(), BOX)), "R$ 0.80/un");
  // With its part of the freight.
  assert.equal(plain(unitCost(line({ cost: "594.29" }), BOX)), "R$ 0.83/un");
  // 2.5 kg of bananas for R$ 15.00, stored as 2500 g.
  assert.equal(
    plain(
      unitCost(
        line({
          value: "15.00",
          discount: "0.00",
          base: { value: 2500, status: "real" },
        }),
        { baseUnit: "g" },
      ),
    ),
    "R$ 6.00/kg",
  );
  // Free, and less than a cent.
  assert.equal(
    plain(unitCost(line({ value: "24.00", discount: "24.00" }), BOX)),
    "R$ 0.00/un",
  );
  assert.equal(
    plain(
      unitCost(
        line({
          value: "1.00",
          discount: "0.00",
          base: { value: "1000", status: "real" },
        }),
        BOX,
      ),
    ),
    "menos de R$ 0.01/un",
  );
  // Nothing to divide by: the size is not known, or it is not an item.
  const unknown = line({ base: { value: null, status: "missing" } });
  assert.equal(unitCost(unknown, BOX), null);
  assert.equal(unitCost(line(), undefined), null);
  assert.equal(
    unitCost(line({ base: { value: "0", status: "real" } }), BOX),
    null,
  );
});

test("a line is as sure as its quantity, its doubt and the sum of the invoice", () => {
  const line = (status, inDoubt = false) => ({
    base: { value: status === "missing" ? null : "720", status },
    inDoubt,
  });
  assert.equal(lineStatus(line("real"), true), "real");
  assert.equal(lineStatus(line("informed"), true), "informed");
  assert.equal(lineStatus(line("real", true), true), "simulated");
  assert.equal(lineStatus(line("real"), false), "simulated");
  assert.equal(lineStatus(line("missing"), true), "missing");
  assert.equal(lineStatus(line("missing", true), false), "missing");
  // A stored status with no quantity is still missing.
  assert.equal(
    lineStatus({ base: { value: null, status: "real" }, inDoubt: false }, true),
    "missing",
  );
});

test("the column of the cost with the freight is there only when a line has a part", () => {
  const invoice = (cost) => ({
    freight: "30.00",
    charges: "24.00",
    discount: "0.00",
    lines: [{ cost }, { cost: null }],
  });
  assert.equal(costColumn(invoice("604.80")), "Com frete e impostos");
  assert.equal(costColumn(invoice(null)), null);
});

test("the questions say both numbers", () => {
  const price = {
    lineId: id(11),
    per: "product",
    date: "2026-12-08",
    before: toFraction("288"),
    now: toFraction("360"),
    change: toFraction("0.25"),
  };
  const history = (from) => ({
    items: new Map([[BOX.itemId, { date: "2026-12-08", from }]]),
  });
  const said = (question, from) => {
    const { title, line } = pricePhrases(question, BOX, history(from), TODAY);
    return plain(`${title} ${line}`);
  };
  assert.equal(
    said(price, null),
    "O preço de “Ovo” subiu 25%. Era R$ 288.00 cada box em 08/12, agora é R$ 360.00.",
  );
  const pointed = { lineId: id(11), why: "far", expected: null, price };
  const eggs = typed(11, EGG, "1", "360.00");
  assert.equal(
    plain(pointedPhrase(pointed, eggs, BOX, history(null), TODAY)),
    "O preço de “Ovo” subiu 25%. Era R$ 288.00 cada box em 08/12, agora é R$ 360.00. Confira essa linha.",
  );
  const perUnit = {
    ...price,
    per: "item",
    before: toFraction("1"),
    now: toFraction("0.80"),
    change: { top: BigInt(-1), bottom: BigInt(5) },
  };
  assert.equal(
    said(perUnit, "Granja Exemplo"),
    "O preço de “Ovo” está 20% abaixo de “Granja Exemplo”. Lá foi R$ 1.00 por unidade em 08/12, aqui é R$ 0.80.",
  );
  const quantity = quantityPhrases(
    {
      productId: EGG,
      lineIds: [],
      usual: toFraction("2"),
      now: toFraction("20"),
    },
    BOX,
  );
  assert.equal(quantity.title, "Veio mais “Ovo” que o normal.");
  assert.equal(quantity.line, "O normal é 2 boxes, e aqui tem 20 boxes.");
});

test("the arrival is said only when it is another day", () => {
  assert.equal(arrivalPhrase(null, TODAY), null);
  assert.equal(arrivalPhrase("2026-12-17", TODAY), "chegou em 17/12");
  assert.equal(arrivalPhrase("2027-01-02", TODAY), "chegou em 02/01/2027");
});
