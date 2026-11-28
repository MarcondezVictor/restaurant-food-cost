// `npm run seed`: builds the demo of the fictitious Restaurante X on this
// project's local Supabase (ADR 0004, supabase/seed/README.md).
//
// 1. Checks the target (guard.ts): local Supabase of this project, running.
// 2. Creates or finds the two demo accounts through the Auth Admin API (an
//    account cannot be made reliably by SQL).
// 3. Runs restaurante-x.sql as postgres in the database container: company,
//    memberships, and the reset of the demo company.
//
// The secret key is read from `npx supabase status -o env` at run time, kept
// in memory, and never printed or written, not even in an error.
import { execFileSync, execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { checkSeedTarget, parseEnv, parseProjectId } from "./guard.ts";

const ROOT = new URL("../../", import.meta.url);

const ACCOUNTS = [
  {
    key: "owner_id",
    email: "demo-dono@restaurante-x.test",
    id: "de300000-0000-4000-8000-0000000000a1",
    role: "owner",
  },
  {
    key: "admin_id",
    email: "demo-admin@restaurante-x.test",
    id: "de300000-0000-4000-8000-0000000000a2",
    role: "admin",
  },
] as const;

function readStatus(): Record<string, string> | null {
  try {
    const out = execSync("npx supabase status -o env", {
      cwd: ROOT,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
    return parseEnv(out);
  } catch {
    return null;
  }
}

function runningContainers(): string[] {
  try {
    return execFileSync("docker", ["ps", "--format", "{{.Names}}"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    })
      .split("\n")
      .map((name) => name.trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

async function main(): Promise<void> {
  const status = readStatus();
  const decision = checkSeedTarget({
    statusOk: status !== null,
    apiUrl: status?.API_URL,
    hasSecretKey: Boolean(status?.SECRET_KEY),
    projectId: parseProjectId(
      readFileSync(new URL("supabase/config.toml", ROOT), "utf8"),
    ),
    runningContainers: runningContainers(),
  });
  if (!decision.ok || !status) {
    console.error(decision.ok ? "Seed refused to run." : decision.reason);
    process.exitCode = 1;
    return;
  }

  const admin = createClient(status.API_URL, status.SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Existing demo accounts, by e-mail.
  const existing = new Map<string, string>();
  for (let page = 1; ; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({
      page,
      perPage: 200,
    });
    if (error) throw new Error(`listing accounts failed: ${error.message}`);
    for (const user of data.users) {
      if (user.email) existing.set(user.email, user.id);
    }
    if (data.users.length < 200) break;
  }

  const ids: Record<string, string> = {};
  const accountLines: string[] = [];
  let accountsCreated = 0;
  for (const account of ACCOUNTS) {
    let id = existing.get(account.email);
    if (id) {
      accountLines.push(`${account.email} (${account.role}, existed)`);
    } else {
      const { data, error } = await admin.auth.admin.createUser({
        id: account.id,
        email: account.email,
        email_confirm: true,
      });
      if (error || !data.user) {
        throw new Error(
          `creating ${account.email} failed: ${error?.message ?? "no user"}`,
        );
      }
      id = data.user.id;
      accountsCreated += 1;
      accountLines.push(`${account.email} (${account.role}, created)`);
    }
    ids[account.key] = id;
  }

  const sql = readFileSync(new URL("supabase/seed/restaurante-x.sql", ROOT));
  const changes = execFileSync(
    "docker",
    [
      "exec",
      "-i",
      decision.dbContainer,
      "psql",
      "-U",
      "postgres",
      "-v",
      "ON_ERROR_STOP=1",
      "-v",
      `owner_id=${ids.owner_id}`,
      "-v",
      `admin_id=${ids.admin_id}`,
      "-q",
      "-t",
      "-A",
    ],
    { input: sql, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] },
  )
    .trim()
    .split("\n")
    .at(-1);

  const nothingChanged =
    accountsCreated === 0 && !/: [1-9]/.test(changes ?? "");
  console.log(`Seed: Restaurante X (de300000-0000-4000-8000-000000000001)`);
  console.log(`  accounts: ${accountLines.join(", ")}`);
  console.log(`  ${changes}`);
  console.log(nothingChanged ? "  nothing changed" : "  changed (see above)");
}

main().catch((error: unknown) => {
  // Only the message: never the status output or the client config.
  const message = error instanceof Error ? error.message : "unknown error";
  console.error(`Seed failed: ${message}`);
  process.exitCode = 1;
});
