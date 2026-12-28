// What a count shows, what is still on the phone, and its sentences
// (modules/inventory/counting.ts and text.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import { toDecimal } from "../modules/items/fraction.ts";
import {
  answerFrom,
  chainsOf,
  countedItems,
  groupsOf,
  isSameAnswer,
  missingIn,
  nextMissing,
  NO_DRAFT,
  progressOf,
  putAnswer,
  readDraft,
  settle,
} from "../modules/inventory/counting.ts";
import {
  answerText,
  checkPlaceName,
  closedLabel,
  correctionPhrase,
  differencePhrase,
  finishedMessage,
  fixQuestion,
  looseLabel,
  resultLine,
  typedAs,
  understoodAnswer,
  unitsOf,
  unknownIn,
} from "../modules/inventory/text.ts";

const id = (end) => `e2e00000-0000-4000-8000-00000000${end}`;
const [COLD, DRY, BAR] = ["0a01", "0a02", "0a03"].map(id);
const [MILK, CHEESE, FLOUR, EGG] = ["0b01", "0b02", "0b03", "0b04"].map(id);
const [BOTTLE, BAG, TRAY, BOX] = ["0c01", "0c02", "0c03", "0c04"].map(id);

const pack = (one, name, value, ofPackageId = null) => ({
  id: one,
  name,
  quantity: { value, status: value === null ? "missing" : "real" },
  ofPackageId,
  archived: false,
});
const item = (one, name, baseUnit, packages = []) => ({
  id: one,
  name,
  baseUnit,
  archived: false,
  countPackageId: packages[0]?.id ?? null,
  packages,
});
const milk = item(MILK, "Leite", "ml", [pack(BOTTLE, "Garrafa", "1000")]);
const cheese = item(CHEESE, "Queijo", "g");
const flour = item(FLOUR, "Farinha", "g", [pack(BAG, "Saco", null)]);
const egg = item(EGG, "Ovo", "un", [
  pack(TRAY, "Bandeja", "30"),
  pack(BOX, "Caixa", "12", TRAY),
]);

const place = (one, name, archived = false) => ({ id: one, name, archived });
const kept = (placeId, itemId) => ({ placeId, itemId });
const line = (itemId, placeId, amounts = {}) => ({
  itemId,
  placeId,
  amounts: Object.entries(amounts).map(([key, quantity]) => ({
    packageId: key === "loose" ? null : key,
    quantity,
    base: { value: quantity, status: "real" },
  })),
});
const data = (change = {}) => ({
  count: { id: id("0d01"), date: "2026-12-19", finished: false },
  places: [],
  placeItems: [],
  items: [flour, milk, egg, cheese],
  lines: [],
  last: null,
  totals: [],
  ...change,
});
const show = (groups) =>
  groups.map((one) => [
    one.name,
    one.entries.map((entry) => [entry.item.name, entry.answer]),
  ]);
const shown = (one, draft = NO_DRAFT) => show(groupsOf(one, one.lines, draft));
const typed = (itemId, placeId, answer, unit = "g") => ({
  itemId,
  placeId,
  unit,
  answer,
});

test("with no places there is one list, with every item", () => {
  assert.deepEqual(shown(data({ lines: [line(MILK, null, { loose: "5" })] })), [
    [
      null,
      [
        ["Farinha", null],
        ["Leite", { loose: "5" }],
        ["Ovo", null],
        ["Queijo", null],
      ],
    ],
  ]);
  // Even when there is nothing to count.
  assert.deepEqual(shown(data({ items: [] })), [[null, []]]);
});

test("by place: the order of each one, and at the end what is in none", () => {
  const one = data({
    places: [place(COLD, "Câmara fria"), place(BAR, "Bar")],
    placeItems: [kept(COLD, MILK), kept(COLD, CHEESE), kept(BAR, MILK)],
    lines: [line(CHEESE, COLD, { loose: "0" })],
  });
  assert.deepEqual(shown(one), [
    [
      "Câmara fria",
      [
        ["Leite", null],
        ["Queijo", { loose: "0" }],
      ],
    ],
    ["Bar", [["Leite", null]]],
    [
      null,
      [
        ["Farinha", null],
        ["Ovo", null],
      ],
    ],
  ]);
  const groups = groupsOf(one, one.lines, NO_DRAFT);
  // An item in two places is one item.
  assert.deepEqual(progressOf(groups), { items: 4, counted: 1 });
  assert.equal(missingIn(groups).length, 4);
});

test("an item in two places is counted only when both are", () => {
  const one = data({
    items: [milk],
    places: [place(COLD, "Câmara fria"), place(BAR, "Bar")],
    placeItems: [kept(COLD, MILK), kept(BAR, MILK)],
    lines: [line(MILK, COLD, { loose: "1" })],
  });
  assert.equal(progressOf(groupsOf(one, one.lines, NO_DRAFT)).counted, 0);
  const draft = putAnswer(
    NO_DRAFT,
    one.lines,
    typed(MILK, BAR, { loose: "2" }, "ml"),
  );
  assert.equal(progressOf(groupsOf(one, one.lines, draft)).counted, 1);
});

test("the table of a count: one row per item, its places added up, by name", () => {
  const one = data({
    places: [place(COLD, "Câmara fria"), place(BAR, "Bar")],
    placeItems: [
      kept(COLD, MILK),
      kept(BAR, MILK),
      kept(COLD, FLOUR),
      kept(BAR, CHEESE),
    ],
    lines: [
      line(MILK, COLD, { [BOTTLE]: "2" }),
      line(MILK, BAR, { loose: "500" }),
      line(FLOUR, COLD, { [BAG]: "1", loose: "300" }),
    ],
  });
  const draft = putAnswer(
    NO_DRAFT,
    one.lines,
    typed(EGG, null, { [TRAY]: "1" }, "un"),
  );
  const rows = countedItems(groupsOf(one, one.lines, draft));
  // Cheese was not counted anywhere: not a row.
  assert.deepEqual(
    rows.map(({ item, entries, counted }) => [
      item.name,
      entries.map((entry) => entry.placeId),
      counted.value === null ? null : toDecimal(counted.value, 0),
      counted.status,
    ]),
    [
      // The size of a bag is not known: missing, never the 300 g alone.
      ["Farinha", [COLD], null, "missing"],
      // Both places, in base units: 2 bottles of 1 l and 500 ml.
      ["Leite", [COLD, BAR], "2500", "real"],
      // What is on the phone counts too.
      ["Ovo", [null], "30", "real"],
    ],
  );
  // Nothing counted: no rows.
  assert.deepEqual(countedItems(groupsOf(data(), [], NO_DRAFT)), []);
});

test("the table of an open count: a place not counted yet makes the item missing", () => {
  const one = data({
    items: [milk],
    places: [place(COLD, "Câmara fria"), place(BAR, "Bar")],
    placeItems: [kept(COLD, MILK), kept(BAR, MILK)],
    lines: [line(MILK, COLD, { [BOTTLE]: "2" })],
  });
  const [row] = countedItems(groupsOf(one, one.lines, NO_DRAFT));
  // Never the 2 l of Câmara fria as if it were all of it.
  assert.deepEqual(row.counted, { value: null, status: "missing" });
  // Both places stay in the row, so each one says what is known.
  assert.deepEqual(
    row.entries.map((entry) => [entry.placeId, entry.answer]),
    [
      [COLD, { [BOTTLE]: "2" }],
      [BAR, null],
    ],
  );
});

test("an archived place shows up only with what was counted in it", () => {
  const one = data({
    items: [milk, cheese],
    places: [place(DRY, "Estoque seco"), place(COLD, "Câmara fria", true)],
    lines: [line(MILK, COLD, { loose: "1" })],
  });
  assert.deepEqual(shown(one), [
    ["Estoque seco", []],
    ["Câmara fria", [["Leite", { loose: "1" }]]],
    [null, [["Queijo", null]]],
  ]);
  assert.deepEqual(shown({ ...one, lines: [] })[1], [
    null,
    [
      ["Leite", null],
      ["Queijo", null],
    ],
  ]);
});

test("a closed count shows its lines and nothing else", () => {
  const one = data({
    count: { id: id("0d01"), date: "2026-12-13", finished: true },
    places: [place(COLD, "Câmara fria")],
    placeItems: [kept(COLD, EGG)],
    lines: [line(MILK, COLD, { loose: "1" }), line(CHEESE, null)],
  });
  assert.deepEqual(shown(one), [
    ["Câmara fria", [["Leite", { loose: "1" }]]],
    [null, [["Queijo", null]]],
  ]);
});

test("the next one with no answer, going around", () => {
  const one = data({ lines: [line(MILK, null, { loose: "5" })] });
  const [group] = groupsOf(one, one.lines, NO_DRAFT);
  assert.equal(nextMissing(group, FLOUR).item.id, EGG);
  assert.equal(nextMissing(group, CHEESE).item.id, FLOUR);
  const last = { ...group, entries: group.entries.slice(0, 2) };
  assert.equal(nextMissing(last, FLOUR), null);
});

test("an answer remembers what was stored, also when it changes again", () => {
  const lines = [line(MILK, COLD, { loose: "5" })];
  const once = putAnswer(NO_DRAFT, lines, typed(MILK, COLD, { loose: "6" }));
  const twice = putAnswer(once, lines, typed(MILK, COLD, { loose: "7" }));
  assert.deepEqual(twice.answers, [
    { ...typed(MILK, COLD, { loose: "7" }), seen: { loose: "5" } },
  ]);
  // Back to what is stored: nothing to send.
  const back = putAnswer(twice, lines, typed(MILK, COLD, { loose: "5.0" }));
  assert.deepEqual(back.answers, []);
  // Taken back before it was ever sent.
  const other = putAnswer(once, [], typed(EGG, COLD, { loose: "1" }));
  assert.equal(putAnswer(other, [], typed(EGG, COLD, null)).answers.length, 1);
});

test("counted with no place and then in one: it moves, saved or not", () => {
  const one = data({
    items: [milk, cheese],
    places: [place(COLD, "Câmara fria")],
    lines: [line(MILK, null, { loose: "5" })],
  });
  const saved = putAnswer(
    NO_DRAFT,
    one.lines,
    typed(MILK, COLD, { loose: "5" }, "ml"),
  );
  assert.deepEqual(saved.answers[0].seen, { loose: "5" });
  assert.deepEqual(shown(one, saved), [
    ["Câmara fria", [["Leite", { loose: "5" }]]],
    [null, [["Queijo", null]]],
  ]);

  const onPhone = putAnswer(NO_DRAFT, [], typed(CHEESE, null, { loose: "9" }));
  const moved = putAnswer(onPhone, [], typed(CHEESE, COLD, { loose: "9" }));
  assert.deepEqual(moved.answers, [
    { ...typed(CHEESE, COLD, { loose: "9" }), seen: null },
  ]);
});

test("an item counted with no place and now kept in one is still missing there", () => {
  const one = data({
    items: [milk],
    places: [place(COLD, "Câmara fria")],
    placeItems: [kept(COLD, MILK)],
    lines: [line(MILK, null, { loose: "5" })],
  });
  assert.deepEqual(shown(one), [
    ["Câmara fria", [["Leite", null]]],
    [null, [["Leite", { loose: "5" }]]],
  ]);
  assert.equal(progressOf(groupsOf(one, one.lines, NO_DRAFT)).counted, 0);
});

test("after saving: only what changed meanwhile, or was refused, stays", () => {
  const put = (draft, ...spot) => putAnswer(draft, [], typed(...spot));
  let draft = put(NO_DRAFT, MILK, COLD, { loose: "1" });
  draft = put(draft, CHEESE, COLD, { loose: "2" });
  draft = put(draft, EGG, null, { loose: "3" });
  const sent = draft.answers;
  // While it was being sent.
  draft = put(draft, CHEESE, COLD, { loose: "4" });
  draft = put(draft, EGG, BAR, { loose: "3" });
  const conflict = { itemId: MILK, placeId: COLD, why: "changed" };
  assert.deepEqual(
    settle(draft, sent, [conflict]).answers.map(
      ({ itemId, placeId, answer, seen }) => [itemId, placeId, answer, seen],
    ),
    [
      [MILK, COLD, { loose: "1" }, null],
      [CHEESE, COLD, { loose: "4" }, { loose: "2" }],
      [EGG, BAR, { loose: "3" }, { loose: "3" }],
    ],
  );
  assert.deepEqual(settle({ ...draft, answers: sent }, sent, []).answers, []);
});

test("the fields turn into one answer", () => {
  assert.equal(answerFrom({ [BOX]: null, loose: null }), null);
  assert.deepEqual(answerFrom({ [BOX]: "0", loose: null }), { loose: "0" });
  assert.deepEqual(answerFrom({ [BOX]: "2", loose: "0" }), { [BOX]: "2" });
  assert.ok(isSameAnswer({ loose: "2.50" }, { loose: "2.5" }));
  assert.ok(!isSameAnswer({ loose: "2" }, { [BOX]: "2" }));
  assert.ok(!isSameAnswer(null, { loose: "0" }));
});

test("what the phone kept is checked before it is used", () => {
  const good = {
    ...typed(MILK, COLD, { [BOTTLE]: "3" }, "ml"),
    seen: null,
    fix: null,
  };
  const read = (answers) => readDraft({ answers, goOn: null });
  assert.deepEqual(read([good]).answers, [good]);
  // Kept before there were reasons.
  const old = { ...good };
  delete old.fix;
  assert.deepEqual(read([old]).answers, [good]);
  const fixed = (fix) => read([{ ...good, fix }])?.answers[0].fix;
  assert.deepEqual(fixed({ reason: "typed_wrong" }), {
    reason: "typed_wrong",
    note: null,
  });
  assert.deepEqual(fixed({ reason: "other", note: "  caiu  no chão " }), {
    reason: "other",
    note: "caiu no chão",
  });
  for (const wrong of [
    { ...good, itemId: "1" },
    { ...good, placeId: undefined },
    { ...good, unit: "kg" },
    { ...good, answer: {} },
    { ...good, answer: { loose: "NaN" } },
    { ...good, answer: { loose: "-1" } },
    { ...good, answer: { other: "1" } },
    { ...good, seen: "3" },
    { ...good, fix: { reason: "late" } },
    { ...good, fix: { reason: "package" } },
    { ...good, fix: { reason: "other" } },
    { ...good, fix: { reason: "other", note: "   " } },
    { ...good, fix: { reason: "other", note: "a".repeat(121) } },
    { ...good, fix: { reason: "typed_wrong", note: "não" } },
    { ...good, fix: "typed_wrong" },
    null,
  ])
    assert.equal(read([wrong]), null, JSON.stringify(wrong));
  assert.equal(readDraft("{}"), null);
  assert.equal(read("no"), null);
});

test("what was counted, in words", () => {
  assert.equal(
    answerText({ loose: "500", [BOTTLE]: "3" }, milk),
    "3 garrafas + 500 ml",
  );
  assert.equal(
    answerText({ [TRAY]: "1", [BOX]: "2", loose: "4" }, egg),
    "2 caixas + 1 bandeja + 4 unidades",
  );
  assert.equal(answerText({ loose: "0" }, milk), "Acabou");
  const understood = (answer, one, text = "", unit = "g") =>
    understoodAnswer(answer, one, { text, unit });
  assert.equal(
    understood({ [BOTTLE]: "3", loose: "500" }, milk),
    "Entendi: 3 garrafas + 500 ml = 3,5 L.",
  );
  assert.equal(
    understood({ loose: "1500" }, cheese, "1,5", "kg"),
    "Entendi: 1,5 kg = 1.500 g.",
  );
  assert.equal(understood({ [BAG]: "2" }, flour), "Entendi: 2 sacos.");
  assert.equal(understood({ loose: "0" }, milk), "Entendi: acabou.");
});

test("the package nobody knows the size of", () => {
  assert.equal(unknownIn({ [BAG]: "2" }, flour.packages).name, "Saco");
  // None of it: the size does not matter.
  assert.equal(unknownIn({ [BAG]: "0" }, flour.packages), null);
  assert.equal(unknownIn({ [BOX]: "2" }, egg.packages), null);
  const inside = [pack(TRAY, "Bandeja", null), pack(BOX, "Caixa", "12", TRAY)];
  assert.equal(unknownIn({ [BOX]: "2" }, inside).name, "Bandeja");
});

test("the labels and the unit of each field", () => {
  assert.equal(closedLabel("Caixa de 20"), "Caixas de 20 fechadas");
  assert.equal(closedLabel("Saco"), "Sacos fechados");
  assert.equal(closedLabel("Engradado"), "“Engradado”, sem abrir");
  assert.equal(looseLabel("kg", false), "Quantos quilos");
  assert.equal(looseLabel("ml", true), "Aberto ou solto");
  assert.equal(looseLabel("un", true), "Unidades soltas");
  assert.deepEqual(unitsOf("g", false), ["kg", "g"]);
  assert.deepEqual(unitsOf("ml", true), ["ml", "L"]);
  assert.deepEqual(typedAs("1500", ["kg", "g"]), { text: "1,5", unit: "kg" });
  assert.deepEqual(typedAs("500", ["kg", "g"]), { text: "500", unit: "g" });
  assert.deepEqual(typedAs("7", ["un"]), { text: "7", unit: "un" });
  assert.deepEqual(typedAs(undefined, ["kg", "g"]), { text: "", unit: "kg" });
});

test("how a count ended, and the name of a place", () => {
  assert.equal(resultLine({ notCounted: 0 }), "Completa");
  assert.equal(resultLine({ notCounted: 1 }), "Parcial, faltou 1");
  assert.equal(
    finishedMessage(2),
    "Contagem terminada. Ficou parcial: faltaram 2 insumos.",
  );
  assert.deepEqual(checkPlaceName("  Câmara \t fria "), {
    ok: true,
    value: "Câmara fria",
  });
  assert.equal(checkPlaceName(" ").ok, false);
  assert.equal(checkPlaceName("a".repeat(61)).ok, false);
});

const stored = (one, change = {}) => ({
  id: id(one),
  itemId: EGG,
  placeId: null,
  replacesId: null,
  reason: null,
  note: null,
  on: "2026-12-05",
  by: null,
  amounts: [],
  ...change,
});
const amount = (packageId, quantity) => ({
  packageId,
  quantity,
  base: { value: null, status: "missing" },
});

test("each chain ends in the newest line and keeps what came before", () => {
  const first = stored("0e01", { amounts: [amount(BOX, "13")] });
  const other = stored("0e02", { itemId: MILK });
  const fix = stored("0e03", {
    replacesId: first.id,
    reason: "typed_wrong",
    on: "2026-12-06",
    by: "me",
    amounts: [amount(BOX, "3")],
  });
  const late = stored("0e04", {
    itemId: MILK,
    replacesId: other.id,
    reason: "late",
    amounts: [amount(null, "500")],
  });
  const lines = chainsOf([first, other, fix, late]);
  assert.deepEqual(
    lines.map((one) => one.id),
    [fix.id, late.id],
  );
  assert.deepEqual(lines[0].closing, { [BOX]: "13" });
  assert.deepEqual(lines[0].corrections, [
    {
      reason: "typed_wrong",
      note: null,
      on: "2026-12-06",
      by: "me",
      answer: { [BOX]: "3" },
    },
  ]);
  assert.equal(lines[1].closing, null);
  const [alone] = chainsOf([first]);
  assert.deepEqual(alone.corrections, []);
  assert.equal(alone.id, first.id);
});

test("what changed after closing, in words", () => {
  const who = { today: "2026-12-20", userId: "me" };
  const fix = (reason, answer, change = {}) => ({
    reason,
    note: null,
    on: "2026-12-05",
    by: "me",
    answer,
    ...change,
  });
  const said = (closing, ...corrections) =>
    correctionPhrase({ closing, corrections }, egg, who);
  assert.equal(said({ [BOX]: "13" }), null);
  assert.equal(
    said({ [BOX]: "13" }, fix("typed_wrong", { [BOX]: "3" })),
    "Na contagem: 13 caixas. Corrigido em 05/12, por você: 3 caixas (10 caixas a menos). Digitei errado.",
  );
  assert.equal(
    said(
      { [BOX]: "13" },
      fix("counted_wrong", { [BOX]: "3" }),
      fix("other", { [BOX]: "4" }, { note: "caixa escondida", by: "other" }),
    ),
    "Na contagem: 13 caixas. Corrigido 2 vezes, a última em 05/12, por outra pessoa: 4 caixas (1 caixa a mais). “caixa escondida”",
  );
  assert.equal(
    said(null, fix("late", { loose: "6" }, { on: "2025-12-31", by: null })),
    "Não foi contado. Entrou depois de fechar, em 31/12/2025.",
  );
  assert.equal(
    said({ [BOX]: "2" }, fix("package", { [BOX]: "2" })),
    "Na contagem: 2 caixas. Corrigido em 05/12, por você, com a embalagem de hoje.",
  );
  assert.equal(
    said(null, fix("late", { loose: "6" }), fix("typed_wrong", { loose: "8" })),
    "Na contagem: não foi contado. Corrigido 2 vezes, a última em 05/12, por você: 8 unidades (2 unidades a mais). Digitei errado.",
  );
});

test("how much it changed, and the question of why", () => {
  assert.equal(differencePhrase({ [BOX]: "13" }, { [BOX]: "13" }, egg), null);
  assert.equal(
    differencePhrase({ loose: "1500" }, { loose: "1000" }, cheese),
    "500 g a menos",
  );
  // Two packages: it is said in the base unit.
  assert.equal(
    differencePhrase({ [BOX]: "1" }, { [TRAY]: "1" }, egg),
    "330 unidades a menos",
  );
  // A package nobody knows the size of cannot be compared.
  assert.equal(differencePhrase({ [BAG]: "1" }, { loose: "500" }, flour), null);
  assert.equal(
    fixQuestion({ [BOX]: "13" }, { [BOX]: "3" }, egg),
    "Na contagem: 13 caixas. Agora: 3 caixas (10 caixas a menos).",
  );
  assert.equal(
    fixQuestion({ [BOX]: "13" }, null, egg),
    "Na contagem: 13 caixas. Agora: sem contar.",
  );
  assert.equal(
    fixQuestion({ [BOX]: "3" }, { [BOX]: "4" }, egg, true),
    "Já corrigido para 3 caixas. Agora: 4 caixas (1 caixa a mais).",
  );
});
