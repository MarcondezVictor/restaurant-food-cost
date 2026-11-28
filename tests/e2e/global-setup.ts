// Before the run: refuse anything that is not this project's local Supabase,
// then delete what earlier E2E runs left (e2e- accounts, e2e00000-
// companies) and say what was deleted, in one line.
import { runFixture } from "./db.ts";

export default function globalSetup() {
  console.log(runFixture("e2e-cleanup.sql"));
}
