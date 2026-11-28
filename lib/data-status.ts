// Data status (AGENTS.md section 7, golden rule 2): how sure a number is.
// Pure: no Next.js, no Supabase, only relative imports, so `node --test`
// loads it directly. Every module uses it; the screen labels and colors are
// in components/ui/rules.ts.

// Strongest to weakest, the same order as the Postgres enum
// public.data_status (supabase/migrations/20261129000000_r5_data_status.sql).
// The order is the meaning: a unit test compares the two.
export const DATA_STATUSES = [
  "real", // from a document or a count
  "informed", // someone said it
  "simulated", // estimated; "Estimado" on screen
  "missing", // unknown: no number is shown
] as const;

export type DataStatus = (typeof DATA_STATUSES)[number];

// The weakest status of the inputs is the status of the result. With no
// input there is nothing to base a number on, so the result is "missing",
// never "real" (in SQL: coalesce(max(status), 'missing')).
export function weakestStatus(statuses: readonly DataStatus[]): DataStatus {
  let weakest = -1;
  for (const status of statuses) {
    weakest = Math.max(weakest, DATA_STATUSES.indexOf(status));
  }
  return weakest < 0 ? "missing" : DATA_STATUSES[weakest];
}
