// Database access for the E2E: runs a versioned SQL file as postgres inside
// this project's local Supabase container. Every call checks the target
// first (tests/e2e/target.ts) and refuses anything that is not the local
// Supabase of this project.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { MAILPIT_URL } from "./mailpit.ts";
import { checkTarget, parseProjectId, type TargetFacts } from "./target.ts";

const ROOT = join(__dirname, "..", "..");

function docker(args: string[]): string {
  return execFileSync("docker", args, { encoding: "utf8" });
}

function publishedPorts(container: string): string[] {
  try {
    // "8000/tcp -> 0.0.0.0:54321" per line
    return docker(["port", container])
      .split("\n")
      .map((line) => line.split("->")[1]?.trim())
      .filter((hostPort): hostPort is string => Boolean(hostPort));
  } catch {
    return [];
  }
}

export function gatherFacts(): TargetFacts {
  const projectId = parseProjectId(
    readFileSync(join(ROOT, "supabase", "config.toml"), "utf8"),
  );
  const runningContainers = docker(["ps", "--format", "{{.Names}}"])
    .split("\n")
    .map((name) => name.trim())
    .filter(Boolean);
  const kong = `supabase_kong_${projectId}`;
  const mailpit = `supabase_inbucket_${projectId}`;
  return {
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
    mailpitUrl: MAILPIT_URL,
    projectId,
    runningContainers,
    publishedPorts: {
      [kong]: publishedPorts(kong),
      [mailpit]: publishedPorts(mailpit),
    },
  };
}

function localDbContainer(): string {
  const decision = checkTarget(gatherFacts());
  if (!decision.ok) throw new Error(decision.reason);
  return decision.dbContainer;
}

// Runs a file from tests/fixtures/ and returns what psql printed (tuples
// only, unaligned).
export function runFixture(name: string): string {
  const container = localDbContainer();
  const sql = readFileSync(join(ROOT, "tests", "fixtures", name), "utf8");
  return execFileSync(
    "docker",
    [
      "exec",
      "-i",
      container,
      "psql",
      "-U",
      "postgres",
      "-v",
      "ON_ERROR_STOP=1",
      "-q",
      "-t",
      "-A",
    ],
    { input: sql, encoding: "utf8" },
  ).trim();
}

// Runs one query as postgres and returns the rows, "|" between columns.
export function query(sql: string): string[] {
  const container = localDbContainer();
  return execFileSync(
    "docker",
    ["exec", "-i", container, "psql", "-U", "postgres", "-q", "-t", "-A"],
    { input: sql, encoding: "utf8" },
  )
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}
