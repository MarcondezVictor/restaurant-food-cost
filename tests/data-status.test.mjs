import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { DATA_STATUSES, weakestStatus } from "../lib/data-status.ts";

const [REAL, INFORMED, SIMULATED, MISSING] = DATA_STATUSES;

test("the statuses go from strongest to weakest", () => {
  assert.deepEqual(DATA_STATUSES, ["real", "informed", "simulated", "missing"]);
});

test("with no input the result is missing, never real", () => {
  assert.equal(weakestStatus([]), MISSING);
});

test("one input gives its own status", () => {
  for (const status of DATA_STATUSES) {
    assert.equal(weakestStatus([status]), status);
  }
});

test("for every pair, the weakest wins, in any order", () => {
  for (const [i, a] of DATA_STATUSES.entries()) {
    for (const [j, b] of DATA_STATUSES.entries()) {
      const expected = DATA_STATUSES[Math.max(i, j)];
      assert.equal(weakestStatus([a, b]), expected, `${a} + ${b}`);
      assert.equal(weakestStatus([b, a]), expected, `${b} + ${a}`);
    }
  }
});

test("one missing input makes the whole result missing", () => {
  assert.equal(weakestStatus([REAL, REAL, REAL, MISSING, REAL]), MISSING);
});

test("an estimated input makes a real result estimated", () => {
  assert.equal(weakestStatus([REAL, INFORMED, SIMULATED, REAL]), SIMULATED);
  assert.equal(weakestStatus([REAL, INFORMED, REAL]), INFORMED);
  assert.equal(weakestStatus([REAL, REAL]), REAL);
});

// The values come from the database, JSON and the spreadsheet: TypeScript
// does not check them at runtime. An unknown status never makes a number look
// surer (golden rule 2).
test("an unknown value makes the result missing", () => {
  assert.equal(weakestStatus([REAL, "estimated"]), MISSING);
  assert.equal(weakestStatus([REAL, undefined]), MISSING);
  assert.equal(weakestStatus([undefined, REAL]), MISSING);
  assert.equal(weakestStatus([REAL, null]), MISSING);
  assert.equal(weakestStatus([REAL, "Real"]), MISSING);
});

test("the input is not changed", () => {
  const input = Object.freeze([MISSING, REAL]);
  assert.equal(weakestStatus(input), MISSING);
  assert.deepEqual(input, [MISSING, REAL]);
});

// The Postgres enum must have the same values in the same order: in SQL,
// max(status) is the weakest only because of that order.
test("the order is the same as the Postgres enum public.data_status", () => {
  const dir = new URL("../supabase/migrations/", import.meta.url);
  const statement =
    /create\s+type\s+public\.data_status\s+as\s+enum\s*\(([^)]*)\)/i;
  const found = readdirSync(dir)
    .filter((file) => file.endsWith(".sql"))
    .flatMap((file) => {
      // Comments out, so a comment that quotes the statement does not count.
      const sql = readFileSync(new URL(file, dir), "utf8").replace(
        /--[^\n]*/g,
        "",
      );
      const match = sql.match(statement);
      return match ? [{ file, values: match[1] }] : [];
    });

  assert.equal(
    found.length,
    1,
    `expected exactly one "create type public.data_status as enum (...)" in supabase/migrations, found ${found.length}. ` +
      "If a migration changed the enum, update DATA_STATUSES in lib/data-status.ts and this test together.",
  );
  const sqlValues = [...found[0].values.matchAll(/'([^']*)'/g)].map(
    (m) => m[1],
  );
  assert.deepEqual(
    sqlValues,
    [...DATA_STATUSES],
    `${found[0].file} and lib/data-status.ts disagree on the data_status values or their order`,
  );
});

test("no migration alters the data_status enum", () => {
  const dir = new URL("../supabase/migrations/", import.meta.url);
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".sql"))) {
    const sql = readFileSync(new URL(file, dir), "utf8").replace(
      /--[^\n]*/g,
      "",
    );
    assert.doesNotMatch(
      sql,
      /alter\s+type\s+public\.data_status/i,
      `${file} alters public.data_status: update DATA_STATUSES in lib/data-status.ts and the order test together`,
    );
  }
});
