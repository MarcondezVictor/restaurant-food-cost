import assert from "node:assert/strict";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  DATA_STATUSES,
  STATUS_CLASSES,
  STATUS_LABELS,
} from "../components/ui/rules.ts";
import { COLORS, TAP_PX, TEXT_PX } from "../components/ui/tokens.ts";
import { checkColors, findColorLiterals } from "../scripts/check-colors.mjs";

const CSS = readFileSync(
  new URL("../app/globals.css", import.meta.url),
  "utf8",
);
const ROOT_PX = 16;

// --- contrast (WCAG 2.x) ----------------------------------------------------

function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

// Every text color on every background it is drawn on: the page (bg),
// cards and inputs (surface) and a row under the mouse (hover). The side
// menu (sidebar) and its current item (brand-50) carry only ink, captions
// and links.
const TEXT_ON_BACKGROUND = [
  ...[
    "fg",
    "muted",
    "brand-text",
    "real",
    "informed",
    "simulated",
    "missing",
  ].flatMap((text) =>
    ["bg", "surface", "hover"].map((background) => [text, background]),
  ),
  ...["fg", "muted", "brand-text"].map((text) => [text, "sidebar"]),
  ["fg", "brand-50"],
  ["fg-inverse", "fg"], // primary button label
  ["bg", "fg"], // the picked chip
  // A light status background carries ink, never its own status color
  // (real on real-bg is only 4.41:1).
  ...["real-bg", "informed-bg", "simulated-bg", "missing-bg"].map(
    (background) => ["fg", background],
  ),
];

for (const [text, background] of TEXT_ON_BACKGROUND) {
  test(`contrast ${text} on ${background} is at least 4.5:1`, () => {
    const ratio = contrast(COLORS[text], COLORS[background]);
    assert.ok(
      ratio >= 4.5,
      `${text} (${COLORS[text]}) on ${background} (${COLORS[background]}) is ${ratio.toFixed(2)}:1`,
    );
  });
}

// Outlines of what you tap (fields, secondary buttons, chips, + and -), the
// focus ring and the mark of the current tab (brand) must stand out from the
// screen and the card: WCAG 1.4.11 asks 3:1 for non-text parts of a control.
// `border` is left out on purpose: it is decorative only (card outlines,
// dividers), so it needs no minimum and must never outline something you
// tap. `control` on the side menu is 2.96:1: the side menu (#85) outlines
// its buttons in fg.
const CONTROL_ON_BACKGROUND = [
  ["control", "bg"],
  ["control", "surface"],
  ["brand", "bg"],
  ["brand", "surface"],
  ["brand", "sidebar"],
];

for (const [outline, background] of CONTROL_ON_BACKGROUND) {
  test(`contrast ${outline} on ${background} is at least 3:1`, () => {
    const ratio = contrast(COLORS[outline], COLORS[background]);
    assert.ok(
      ratio >= 3,
      `${outline} (${COLORS[outline]}) on ${background} (${COLORS[background]}) is ${ratio.toFixed(2)}:1`,
    );
  });
}

// The data status badge (R5): a dot and a word. For each status, the color
// it really uses is at least 4.5:1 on the screen, a card and a row under the
// mouse (the word is text; the dot needs only 3:1). Read from the badge's
// class names, so changing a status color is checked too.
for (const status of DATA_STATUSES) {
  const { text: textClass, dot: dotClass } = STATUS_CLASSES[status];
  const text = textClass.match(/^text-([a-z0-9-]+)$/)?.[1];
  const dot = dotClass.match(/^bg-([a-z0-9-]+)$/)?.[1];

  test(`the "${STATUS_LABELS[status]}" badge uses theme colors`, () => {
    assert.ok(text in COLORS, `${textClass} is not a color token`);
    assert.ok(dot in COLORS, `${dotClass} is not a color token`);
  });

  for (const background of ["bg", "surface", "hover"]) {
    test(`the "${STATUS_LABELS[status]}" badge on ${background}: word 4.5:1, dot 3:1`, () => {
      const textRatio = contrast(COLORS[text], COLORS[background]);
      const dotRatio = contrast(COLORS[dot], COLORS[background]);
      assert.ok(
        textRatio >= 4.5,
        `${textClass} on ${background} is ${textRatio.toFixed(2)}:1`,
      );
      assert.ok(
        dotRatio >= 3,
        `${dotClass} on ${background} is ${dotRatio.toFixed(2)}:1`,
      );
    });
  }
}

test("the contrast formula matches known values", () => {
  assert.equal(contrast("#000000", "#ffffff").toFixed(2), "21.00");
  assert.equal(contrast("#777777", "#ffffff").toFixed(2), "4.48");
});

// --- CSS <-> tokens.ts mirror ----------------------------------------------

function themeValues(prefix) {
  const values = {};
  const regex = new RegExp(`--${prefix}-([a-z0-9-]+):\\s*([^;]+);`, "g");
  for (const [, name, value] of CSS.matchAll(regex)) {
    if (name.includes("--")) continue; // e.g. --text-body--line-height
    values[name] = value.trim();
  }
  return values;
}

test("colors in globals.css and tokens.ts are the same", () => {
  assert.deepEqual(themeValues("color"), { ...COLORS });
});

test("type sizes in globals.css and tokens.ts are the same", () => {
  const css = Object.fromEntries(
    Object.entries(themeValues("text"))
      .filter(([name]) => !name.endsWith("-line-height"))
      .map(([name, value]) => [name, parseFloat(value) * ROOT_PX]),
  );
  assert.deepEqual(css, { ...TEXT_PX });
});

test("type sizes are in rem, so the root font size scales them", () => {
  for (const [name, value] of Object.entries(themeValues("text"))) {
    assert.match(value, /^[\d.]+rem$/, `--text-${name} is ${value}`);
  }
});

test("nothing is smaller than 13 px; only captions and labels are under 16 px", () => {
  for (const [name, px] of Object.entries(TEXT_PX)) {
    assert.ok(px >= 13, `${name} is ${px} px`);
    if (name === "caption" || name === "label") continue;
    assert.ok(px >= 16, `${name} is ${px} px`);
  }
});

test("the tap size is 44 px in globals.css and tokens.ts", () => {
  assert.equal(TAP_PX, 44);
  assert.equal(parseFloat(themeValues("spacing").tap) * ROOT_PX, TAP_PX);
});

test("Tailwind's default colors, sizes and radii are turned off", () => {
  for (const namespace of ["color", "text", "radius"]) {
    assert.match(CSS, new RegExp(`--${namespace}-\\*:\\s*initial;`));
  }
});

// --- colors outside the tokens ---------------------------------------------

test("findColorLiterals finds hex and color functions, with line numbers", () => {
  const text = [
    'const a = "#fff";',
    "style={{ color: 'rgb(1, 2, 3)' }}",
    "bg-[#0a0a0bcc] oklch(0.5 0.1 20)",
    'href="#main" id="#add-item" className="bg-surface"',
  ].join("\n");
  assert.deepEqual(findColorLiterals(text), [
    { line: 1, value: "#fff" },
    { line: 2, value: "rgb(" },
    { line: 3, value: "#0a0a0bcc" },
    { line: 3, value: "oklch(" },
  ]);
});

test("checkColors flags a color in a screen and allows the token files", () => {
  const root = mkdtempSync(join(tmpdir(), "check-colors-"));
  try {
    mkdirSync(join(root, "app"), { recursive: true });
    mkdirSync(join(root, "components", "ui"), { recursive: true });
    writeFileSync(join(root, "app", "globals.css"), "--color-bg: #0a0a0b;");
    writeFileSync(join(root, "components", "ui", "tokens.ts"), 'bg: "#0a0a0b"');
    writeFileSync(
      join(root, "app", "page.tsx"),
      'export default () => <p className="text-[#ff0000]">oi</p>;',
    );
    const problems = checkColors(root);
    assert.equal(problems.length, 1);
    assert.match(problems[0], /^app\/page\.tsx:1 {2}"#ff0000"/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

// --- install as an app -------------------------------------------------------

test("the manifest uses the page color of the theme", () => {
  const manifest = JSON.parse(
    readFileSync(
      new URL("../public/manifest.webmanifest", import.meta.url),
      "utf8",
    ),
  );
  assert.equal(manifest.theme_color.toLowerCase(), COLORS.bg);
  assert.equal(manifest.background_color.toLowerCase(), COLORS.bg);
});
