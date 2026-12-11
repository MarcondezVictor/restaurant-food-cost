import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";

// Every ADR follows the template and can be reached from the README.
const ADR_DIR = new URL("../docs/adr/", import.meta.url);
const TEMPLATE = "0000-template.md";

const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");
const adrs = readdirSync(ADR_DIR)
  .filter((name) => name.endsWith(".md") && name !== TEMPLATE)
  .sort();

test("there are ADRs to check", () => {
  assert.ok(adrs.length > 0);
});

for (const name of adrs) {
  const lines = readFileSync(new URL(name, ADR_DIR), "utf8").split(/\r?\n/);

  test(`${name} is linked from the README`, () => {
    assert.ok(
      readme.includes(`](docs/adr/${name})`),
      `add a link to docs/adr/${name} in README.md, "Technical decisions"`,
    );
  });

  test(`${name} follows the template`, () => {
    assert.match(name, /^\d{4}-[a-z0-9-]+\.md$/);
    assert.ok(lines[0].startsWith(`# ${name.slice(0, 4)}. `), "title number");
    assert.match(
      lines[2],
      /^Date: \d{4}-\d{2}-\d{2} · Status: (proposed|accepted|superseded by \d{4})$/,
    );
    assert.deepEqual(
      lines.filter((line) => line.startsWith("## ")),
      ["## Context", "## Decision", "## Consequences"],
    );
  });
}
