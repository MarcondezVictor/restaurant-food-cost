// Decides whether `npm run seed` may write. Pure: no Docker, no network,
// only relative imports, so `node --test` loads it (tests/seed-guard.test.mjs).
// supabase/seed/run.ts gathers the facts and calls it before anything else.
//
// The seed resets the demo company, so it must only ever run against this
// project's local Supabase: `supabase status` answered, its API on 127.0.0.1
// or localhost, and this project's database container running. Messages never
// carry a key: only the URL, which is not secret.

export type SeedFacts = {
  // false when `npx supabase status -o env` failed (stack stopped, no Docker).
  statusOk: boolean;
  // API_URL from `supabase status`.
  apiUrl: string | undefined;
  // true when the status had a secret key (its value never comes here).
  hasSecretKey: boolean;
  // project_id from supabase/config.toml, or null when not found.
  projectId: string | null;
  // Names of the running Docker containers.
  runningContainers: readonly string[];
};

export type SeedDecision =
  | { ok: true; dbContainer: string }
  | { ok: false; reason: string };

const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost"]);

export function parseProjectId(configToml: string): string | null {
  const match = configToml.match(/^project_id\s*=\s*"([^"]+)"/m);
  return match ? match[1] : null;
}

// Reads `KEY="value"` lines (the output of `supabase status -o env`).
export function parseEnv(text: string): Record<string, string> {
  const env: Record<string, string> = {};
  for (const line of text.split(/\r?\n/)) {
    const match = line.match(/^([A-Z0-9_]+)=(?:"(.*)"|(.*))$/);
    if (match) env[match[1]] = match[2] ?? match[3] ?? "";
  }
  return env;
}

function isLocal(url: string | undefined): boolean {
  if (!url) return false;
  try {
    return LOCAL_HOSTS.has(new URL(url).hostname);
  } catch {
    return false;
  }
}

export function checkSeedTarget(facts: SeedFacts): SeedDecision {
  const refuse = (reason: string): SeedDecision => ({
    ok: false,
    reason: `Seed refused to run: ${reason}`,
  });

  if (!facts.statusOk) {
    return refuse(
      "`npx supabase status` failed. Start Docker, then run `npx supabase start`.",
    );
  }
  if (!isLocal(facts.apiUrl)) {
    return refuse(
      `the API URL is "${facts.apiUrl ?? ""}", not a local Supabase on 127.0.0.1 or localhost.`,
    );
  }
  if (!facts.hasSecretKey) {
    return refuse("`supabase status` gave no secret key.");
  }
  if (!facts.projectId) {
    return refuse("project_id not found in supabase/config.toml.");
  }
  const db = `supabase_db_${facts.projectId}`;
  if (!facts.runningContainers.includes(db)) {
    return refuse(
      `container ${db} is not running. Run \`npx supabase start\`.`,
    );
  }
  return { ok: true, dbContainer: db };
}
