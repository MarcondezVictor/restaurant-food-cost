// Decides whether the E2E may touch a database. Pure: no Docker, no
// network, only relative imports, so `node --test` loads it
// (tests/e2e-target.test.mjs). tests/e2e/db.ts gathers the facts and calls it
// before deleting anything.
//
// The E2E deletes its own data (e2e- accounts, e2e00000- companies), so it
// must only ever run against this project's local Supabase: both URLs on
// 127.0.0.1 or localhost, and the ports published by this project's
// containers (another local Supabase project may be running too).

export type TargetFacts = {
  // NEXT_PUBLIC_SUPABASE_URL, as the app under test uses it.
  supabaseUrl: string | undefined;
  // Mailpit, where the sign-in codes arrive.
  mailpitUrl: string;
  // project_id from supabase/config.toml, or null when not found.
  projectId: string | null;
  // Names of the running Docker containers.
  runningContainers: readonly string[];
  // Host ports each container publishes, as "host:port" ("0.0.0.0:54321").
  publishedPorts: Readonly<Record<string, readonly string[]>>;
};

export type TargetDecision =
  | { ok: true; dbContainer: string }
  | { ok: false; reason: string };

const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost"]);

export function parseProjectId(configToml: string): string | null {
  const match = configToml.match(/^project_id\s*=\s*"([^"]+)"/m);
  return match ? match[1] : null;
}

function localPort(url: string | undefined): string | null {
  if (!url) return null;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (!LOCAL_HOSTS.has(parsed.hostname)) return null;
  return parsed.port || (parsed.protocol === "https:" ? "443" : "80");
}

function publishes(ports: readonly string[] | undefined, port: string) {
  return (ports ?? []).some((hostPort) => hostPort.endsWith(`:${port}`));
}

export function checkTarget(facts: TargetFacts): TargetDecision {
  const refuse = (reason: string): TargetDecision => ({
    ok: false,
    reason: `E2E refused to run: ${reason}`,
  });

  const apiPort = localPort(facts.supabaseUrl);
  if (!apiPort) {
    return refuse(
      `NEXT_PUBLIC_SUPABASE_URL is "${facts.supabaseUrl ?? ""}", not a local Supabase on 127.0.0.1 or localhost.`,
    );
  }
  const mailPort = localPort(facts.mailpitUrl);
  if (!mailPort) {
    return refuse(
      `the Mailpit URL is "${facts.mailpitUrl}", not on 127.0.0.1 or localhost.`,
    );
  }
  if (!facts.projectId) {
    return refuse("project_id not found in supabase/config.toml.");
  }

  const db = `supabase_db_${facts.projectId}`;
  const kong = `supabase_kong_${facts.projectId}`;
  const mailpit = `supabase_inbucket_${facts.projectId}`;

  if (!facts.runningContainers.includes(db)) {
    return refuse(
      `container ${db} is not running. Run \`npx supabase start\`.`,
    );
  }
  if (!publishes(facts.publishedPorts[kong], apiPort)) {
    return refuse(
      `port ${apiPort} of NEXT_PUBLIC_SUPABASE_URL does not belong to ${kong}; it may be another project's Supabase.`,
    );
  }
  if (!publishes(facts.publishedPorts[mailpit], mailPort)) {
    return refuse(
      `port ${mailPort} of the Mailpit URL does not belong to ${mailpit}.`,
    );
  }
  return { ok: true, dbContainer: db };
}
