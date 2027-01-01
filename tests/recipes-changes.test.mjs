// Changing one answer of a recipe (modules/recipes/changes.ts). Every number
// is invented (Restaurant X).
import assert from "node:assert/strict";
import test from "node:test";
import {
  applyChange,
  CONFLICT,
  contentOf,
  MAX_LINES,
  readChange,
  readContent,
  toRows,
  typedBefore,
  wayInside,
} from "../modules/recipes/changes.ts";

const id = (n) => `7e570000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [PORTION, PIECE, SALT, OTHER, SAUCE, LADLE, OLD_POT] = [
  1, 2, 3, 4, 5, 6, 7,
].map(id);

const typed = (text, unit, guess = false) => ({
  known: true,
  text,
  unit,
  guess,
});
const UNKNOWN = { known: false };
const informed = (value) => ({ value, status: "informed" });
const missing = { value: null, status: "missing" };

const item = (itemId, more = {}) => ({
  id: itemId,
  kind: "purchased",
  baseUnit: "g",
  archived: false,
  ...more,
});
const portion = { id: PORTION, baseUnit: "un", packages: [] };
const sauce = {
  id: SAUCE,
  baseUnit: "g",
  packages: [
    { id: LADLE, archived: false },
    { id: OLD_POT, archived: true },
  ],
};
const line = (itemId, value, more = {}) => ({
  itemId,
  baseUnit: "g",
  quantity: informed(value),
  beforeCleaning: false,
  isPiece: false,
  ...more,
});
const piece = line(PIECE, "10000", { beforeCleaning: true, isPiece: true });
const portions = {
  yield: informed("32"),
  yieldPackageId: null,
  baseUnit: "un",
  lines: [piece, line(SALT, "200")],
};
const empty = contentOf(null);

const apply = (...args) => {
  const result = applyChange(...args);
  assert.ok(result.ok, result.message);
  return result.value;
};
const refused = (pattern, ...args) => {
  const result = applyChange(...args);
  assert.equal(result.ok, false);
  assert.match(result.message, pattern);
};

test("a first ingredient: in base units, informed, weighed clean", () => {
  const change = { kind: "line", itemId: SALT, quantity: typed("1.5", "kg") };
  const recipe = apply(empty, change, sauce, item(SALT));
  assert.deepEqual(recipe.lines, [line(SALT, "1500.000000")]);
  assert.deepEqual(recipe.yield, missing);
});

test("a guess is simulated and “Não sei” is missing, never zero", () => {
  const save = (quantity) =>
    apply(empty, { kind: "line", itemId: SALT, quantity }, sauce, item(SALT))
      .lines[0].quantity;
  assert.equal(save(typed("600", "g", true)).status, "simulated");
  assert.deepEqual(save(UNKNOWN), missing);
});

test("a corrected quantity keeps before_cleaning when nobody was asked", () => {
  const recipe = {
    ...empty,
    lines: [line(SALT, "200", { beforeCleaning: true }), line(OTHER, "5")],
  };
  const change = { kind: "line", itemId: SALT, quantity: typed("300", "g") };
  const kept = apply(recipe, change, sauce, item(SALT));
  assert.equal(kept.lines[0].beforeCleaning, true);
  assert.equal(kept.lines[0].quantity.value, "300.000000");
  assert.equal(kept.lines[1].itemId, OTHER, "the order stays");
  const asked = { ...change, beforeCleaning: false };
  assert.equal(
    apply(recipe, asked, sauce, item(SALT)).lines[0].beforeCleaning,
    false,
  );
});

test("the piece and the yield are saved together", () => {
  const change = {
    kind: "piece",
    itemId: PIECE,
    quantity: typed("12", "kg"),
    yield: typed("38", "un"),
  };
  const recipe = apply(portions, change, portion, item(PIECE));
  assert.deepEqual(recipe.lines[0], {
    ...piece,
    quantity: informed("12000.000000"),
  });
  assert.deepEqual(recipe.yield, informed("38.000000"));
  assert.equal(recipe.lines.length, 2);
});

test("neither the piece nor its yield is corrected alone", () => {
  const alone = { kind: "line", itemId: PIECE, quantity: typed("12", "kg") };
  refused(new RegExp(CONFLICT), portions, alone, portion, item(PIECE));
  const made = { kind: "yield", quantity: typed("38", "un"), packageId: null };
  refused(new RegExp(CONFLICT), portions, made, portion, undefined);
});

test("another piece takes the place of the first one", () => {
  const change = {
    kind: "piece",
    itemId: OTHER,
    quantity: typed("6", "kg"),
    yield: typed("20", "un"),
  };
  const recipe = apply(portions, change, portion, item(OTHER));
  assert.deepEqual(
    recipe.lines.map((one) => [one.itemId, one.isPiece]),
    [
      [OTHER, true],
      [SALT, false],
    ],
  );
  // It was already in the recipe, as an ordinary ingredient.
  const salt = apply(
    portions,
    { ...change, itemId: SALT },
    portion,
    item(SALT),
  );
  assert.deepEqual(
    salt.lines.map((one) => [one.itemId, one.isPiece, one.beforeCleaning]),
    [[SALT, true, true]],
  );
});

test("the yield is kept as it was typed, with the unit of the preparation", () => {
  const ladles = {
    kind: "yield",
    quantity: typed("120", "un"),
    packageId: LADLE,
  };
  const recipe = apply(empty, ladles, sauce, undefined);
  assert.deepEqual(recipe.yield, informed("120.000000"));
  assert.equal(recipe.yieldPackageId, LADLE);
  assert.equal(recipe.baseUnit, "g");
  // Unknown: no package and no unit, so the unit can still be corrected.
  const unknown = apply(
    recipe,
    { ...ladles, quantity: UNKNOWN },
    sauce,
    undefined,
  );
  assert.deepEqual(unknown, empty);
});

test("a package that was taken out stays only where it is used", () => {
  const change = {
    kind: "yield",
    quantity: typed("2", "un"),
    packageId: OLD_POT,
  };
  refused(/no longer on this/, empty, change, sauce, undefined);
  const used = {
    ...empty,
    yield: informed("3"),
    yieldPackageId: OLD_POT,
    baseUnit: "g",
  };
  assert.equal(apply(used, change, sauce, undefined).yieldPackageId, OLD_POT);
});

test("what cannot go in a recipe", () => {
  const change = { kind: "line", itemId: SALT, quantity: typed("1", "g") };
  refused(/not found/, empty, change, sauce, undefined);
  refused(/inside itself/, empty, change, sauce, item(SAUCE));
  refused(/archived/, empty, change, sauce, item(SALT, { archived: true }));
  refused(/unit changed/, empty, change, sauce, item(SALT, { baseUnit: "un" }));
  refused(
    /bought ingredient/,
    empty,
    { ...change, kind: "piece", yield: typed("1", "un") },
    portion,
    item(OTHER, { kind: "prepared" }),
  );
  const full = {
    ...empty,
    lines: Array.from({ length: MAX_LINES }, (_, n) => line(id(100 + n), "1")),
  };
  refused(/up to 100/, full, change, sauce, item(SALT));
  // An archived one that is already there can still be corrected.
  const old = { ...empty, lines: [line(SALT, "5")] };
  apply(old, change, sauce, item(SALT, { archived: true }));
});

// The fix of the review of #91: the piece taken out and brought back with no
// marks would count its trimming twice.
test("taking the piece out and undoing sends the two marks as they were", () => {
  const out = apply(portions, { kind: "out", itemId: PIECE }, portion);
  assert.deepEqual(
    out.lines.map((one) => one.itemId),
    [SALT],
  );
  assert.deepEqual(out.yield, portions.yield);

  const back = readContent(JSON.parse(JSON.stringify(contentOf(portions))));
  assert.deepEqual(back, portions);
  const [first, second] = toRows(back).lines;
  assert.equal(first.before_cleaning, true);
  assert.equal(first.is_piece, true);
  assert.equal(second.before_cleaning, false);
  assert.equal(second.is_piece, false);
});

test("an undo with a mark left out is refused, not guessed", () => {
  for (const mark of ["beforeCleaning", "isPiece"]) {
    const sent = structuredClone(portions);
    delete sent.lines[0][mark];
    assert.equal(readContent(sent), null, mark);
  }
});

test("an undo that contradicts itself is refused", () => {
  const broken = (change) =>
    readContent({ ...structuredClone(portions), ...change });
  assert.equal(broken({ yield: { value: null, status: "informed" } }), null);
  assert.equal(broken({ yield: missing }), null, "a unit with no yield");
  assert.equal(broken({ baseUnit: "kg" }), null);
  assert.equal(broken({ yieldPackageId: "x" }), null);
  assert.equal(broken({ yieldPackageId: undefined }), null);
  assert.equal(broken({ lines: null }), null);
  assert.equal(
    broken({ lines: [{ ...piece, quantity: informed("-1") }] }),
    null,
  );
  assert.deepEqual(readContent(empty), empty);
});

// The first "For later" of the review of #91: the database reads a quantity
// that is not there as "Não sei". The app refuses it before that.
test("an answer with no quantity is refused, and never erases the stored one", () => {
  for (const quantity of [undefined, null, 5, { text: "5" }, { known: true }])
    assert.equal(readChange({ kind: "line", itemId: SALT, quantity }), null);
  assert.equal(readChange({ kind: "yield", packageId: null }), null);
  assert.deepEqual(
    readChange({ kind: "line", itemId: SALT, quantity: UNKNOWN, extra: 1 }),
    { kind: "line", itemId: SALT, quantity: UNKNOWN },
  );
  const row = toRows({
    ...empty,
    lines: [line(SALT, null, { quantity: missing })],
  });
  assert.equal(row.lines[0].quantity_status, "missing");
  assert.equal(row.recipe.yield_status, "missing");
});

test("only whole answers are read", () => {
  const good = typed("1", "un");
  for (const change of [
    null,
    [],
    { kind: "delete", itemId: SALT, quantity: good },
    { kind: "out", itemId: "x" },
    { kind: "line", itemId: "x", quantity: good },
    { kind: "line", itemId: SALT, quantity: good, beforeCleaning: "yes" },
    { kind: "yield", quantity: good },
    { kind: "piece", itemId: PIECE, quantity: good },
    { kind: "piece", itemId: PIECE, quantity: good, yield: UNKNOWN },
    { kind: "piece", itemId: PIECE, quantity: UNKNOWN, yield: good },
  ])
    assert.equal(readChange(change), null, JSON.stringify(change));
});

test("a stored number opens the way people say it", () => {
  const opens = (value, unit, status = "informed") => {
    const { text, unit: said, guess } = typedBefore({ value, status }, unit);
    return [text, said, guess];
  };
  assert.deepEqual(opens("8000", "ml"), ["8", "L", false]);
  assert.deepEqual(opens("600", "g", "simulated"), ["600", "g", true]);
  assert.deepEqual(opens("1500", "g"), ["1.5", "kg", false]);
  assert.deepEqual(opens("1500", "un"), ["1,500", "un", false]);
  // In kilos it would lose a digit, and confirming would change it.
  assert.deepEqual(opens("1333.333333", "g"), ["1,333.333333", "g", false]);
  assert.equal(typedBefore(missing, "g"), null);
});

test("the way inside, for the message of a loop", () => {
  const recipes = new Map([
    [OTHER, { lines: [line(SALT, "1"), line(SAUCE, "1")] }],
    [SAUCE, { lines: [line(PORTION, "1")] }],
  ]);
  assert.deepEqual(wayInside(OTHER, PORTION, recipes), [OTHER, SAUCE, PORTION]);
  assert.deepEqual(wayInside(SAUCE, PORTION, recipes), [SAUCE, PORTION]);
  assert.equal(wayInside(PORTION, OTHER, recipes), null);
  // A loop that is already there does not hang it.
  recipes.set(PORTION, { lines: [line(OTHER, "1")] });
  assert.equal(wayInside(OTHER, PIECE, recipes), null);
});
