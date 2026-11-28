import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { checkTarget, parseProjectId } from "./e2e/target.ts";

const GOOD = {
  supabaseUrl: "http://127.0.0.1:54321",
  mailpitUrl: "http://127.0.0.1:54324",
  projectId: "restaurant-food-cost",
  runningContainers: [
    "supabase_db_restaurant-food-cost",
    "supabase_kong_restaurant-food-cost",
    "supabase_inbucket_restaurant-food-cost",
    // another local project, running at the same time
    "supabase_db_other-project",
    "supabase_kong_other-project",
  ],
  publishedPorts: {
    "supabase_kong_restaurant-food-cost": ["0.0.0.0:54321"],
    "supabase_inbucket_restaurant-food-cost": ["0.0.0.0:54324"],
    "supabase_kong_other-project": ["0.0.0.0:55321"],
  },
};

function refused(facts) {
  const decision = checkTarget(facts);
  assert.equal(decision.ok, false);
  assert.match(decision.reason, /^E2E refused to run: /);
  return decision.reason;
}

test("the local Supabase of this project is accepted", () => {
  assert.deepEqual(checkTarget(GOOD), {
    ok: true,
    dbContainer: "supabase_db_restaurant-food-cost",
  });
  assert.equal(
    checkTarget({ ...GOOD, supabaseUrl: "http://localhost:54321" }).ok,
    true,
  );
});

test("a hosted Supabase is refused", () => {
  const reason = refused({
    ...GOOD,
    supabaseUrl: "https://abcdefghijklmnop.supabase.co",
  });
  assert.match(reason, /not a local Supabase/);
});

test("a missing or broken URL is refused", () => {
  refused({ ...GOOD, supabaseUrl: undefined });
  refused({ ...GOOD, supabaseUrl: "" });
  refused({ ...GOOD, supabaseUrl: "not a url" });
});

test("a Mailpit that is not local is refused", () => {
  assert.match(
    refused({ ...GOOD, mailpitUrl: "https://mail.example.com" }),
    /Mailpit/,
  );
});

test("another local project's Supabase is refused", () => {
  const reason = refused({ ...GOOD, supabaseUrl: "http://127.0.0.1:55321" });
  assert.match(reason, /does not belong to supabase_kong_restaurant-food-cost/);
});

test("a stopped database is refused", () => {
  const reason = refused({
    ...GOOD,
    runningContainers: GOOD.runningContainers.filter(
      (name) => name !== "supabase_db_restaurant-food-cost",
    ),
  });
  assert.match(reason, /is not running/);
});

test("a config without project_id is refused", () => {
  refused({ ...GOOD, projectId: null });
});

test("project_id is read from supabase/config.toml", () => {
  assert.equal(parseProjectId("[api]\nport = 1\n"), null);
  assert.equal(parseProjectId('project_id = "abc"\n'), "abc");
  const config = readFileSync(
    new URL("../supabase/config.toml", import.meta.url),
    "utf8",
  );
  assert.equal(parseProjectId(config), "restaurant-food-cost");
});
