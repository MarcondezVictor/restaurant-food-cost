import assert from "node:assert/strict";
import test from "node:test";
import {
  checkSeedTarget,
  parseEnv,
  parseProjectId,
} from "../supabase/seed/guard.ts";

const OK = {
  statusOk: true,
  apiUrl: "http://127.0.0.1:54321",
  hasSecretKey: true,
  projectId: "restaurant-food-cost",
  runningContainers: ["supabase_db_restaurant-food-cost", "other"],
};

test("the local Supabase of this project is accepted", () => {
  assert.deepEqual(checkSeedTarget(OK), {
    ok: true,
    dbContainer: "supabase_db_restaurant-food-cost",
  });
  assert.equal(
    checkSeedTarget({ ...OK, apiUrl: "http://localhost:54321" }).ok,
    true,
  );
});

test("a stopped stack is refused with what to do", () => {
  const decision = checkSeedTarget({ ...OK, statusOk: false });
  assert.equal(decision.ok, false);
  assert.match(decision.reason, /npx supabase start/);
});

test("a remote or broken API URL is refused", () => {
  for (const apiUrl of [
    "https://abcd.supabase.co",
    "http://192.168.0.10:54321",
    "not a url",
    undefined,
  ]) {
    assert.equal(checkSeedTarget({ ...OK, apiUrl }).ok, false, String(apiUrl));
  }
});

test("no secret key, no project id or no database container is refused", () => {
  assert.equal(checkSeedTarget({ ...OK, hasSecretKey: false }).ok, false);
  assert.equal(checkSeedTarget({ ...OK, projectId: null }).ok, false);
  const other = checkSeedTarget({
    ...OK,
    runningContainers: ["supabase_db_uniportal"],
  });
  assert.equal(other.ok, false);
  assert.match(other.reason, /supabase_db_restaurant-food-cost is not running/);
});

test("parseEnv reads the supabase status output", () => {
  const env = parseEnv(
    'API_URL="http://127.0.0.1:54321"\r\nSECRET_KEY="sb_secret_x"\nNOISE line\nEMPTY=""\n',
  );
  assert.deepEqual(env, {
    API_URL: "http://127.0.0.1:54321",
    SECRET_KEY: "sb_secret_x",
    EMPTY: "",
  });
});

test("parseProjectId reads config.toml", () => {
  assert.equal(
    parseProjectId('# x\nproject_id = "restaurant-food-cost"\n'),
    "restaurant-food-cost",
  );
  assert.equal(parseProjectId("nothing here"), null);
});
