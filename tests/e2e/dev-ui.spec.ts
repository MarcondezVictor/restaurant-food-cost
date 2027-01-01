// The /dev/ui gallery (R4 PR A) on the production build with
// NEXT_PUBLIC_SHOW_DEV_UI=1: the page's own layout check at 390 px and the
// one-tap-one-request rule in a real browser. No accounts.
import { expect, test, type Page } from "@playwright/test";
import { expectNoSideScroll, note } from "./phone.ts";

async function layoutCheck(page: Page, textSize: string) {
  await page.goto(`/dev/ui?texto=${textSize}`);
  await expect(page.getByText("Page check: all good")).toBeVisible();
  await expect(page.getByText("Tap targets under 44 px: 0")).toBeVisible();
  await expect(
    page.getByText(
      "Text under the minimum (caption 13 px, label 14 px, rest 16 px): 0",
    ),
  ).toBeVisible();
  await expect(page.getByText("no sideways scroll.")).toBeVisible();
  await expectNoSideScroll(page, `dev-ui-${textSize}`);
  note(`text ${textSize}%: "Page check: all good"`);
}

test("UI-01. /dev/ui passes its own layout check at 390 px, text 100%", async ({
  page,
}) => {
  await layoutCheck(page, "100");
});

test("UI-02. /dev/ui passes its own layout check at 390 px, text 150%", async ({
  page,
}) => {
  await layoutCheck(page, "150");
  const rootFont = await page.evaluate(
    () => getComputedStyle(document.documentElement).fontSize,
  );
  expect(rootFont).toBe("24px");
  note(`root font size ${rootFont}`);
});

test("UI-03. A double tap sends one request, on a button and on a form", async ({
  page,
}) => {
  await page.goto("/dev/ui");
  const counters = page.getByText(/^Requests sent: \d+$/);
  await expect(counters).toHaveCount(2);
  for (const name of ["Tap twice", "Send form"]) {
    // Two clicks in the same tick, before React can re-render.
    await page
      .getByRole("button", { name })
      .evaluate((button: HTMLButtonElement) => {
        button.click();
        button.click();
      });
  }
  await expect(counters.nth(0)).toHaveText("Requests sent: 1");
  await expect(counters.nth(1)).toHaveText("Requests sent: 1");
  note("two clicks in the same tick: 1 request on each button");
});

test("UI-04. The table of a page is a table on the computer and a list on the phone, from one markup", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/dev/ui");
  // The check at the top of the page draws its report 300 ms after the page
  // opens, and again at each new size, and the report is taller than its
  // "Checking…": what is below it moves. Measured before that, a row moved
  // between two reads (main at e4b258b).
  const checked = (width: RegExp) =>
    expect(page.getByText(width).filter({ visible: true })).toBeVisible();
  await checked(/^Width 1\d{3} px:/);
  const table = page.getByRole("table", { name: "Ingredients of the count" });
  const header = (name: string) =>
    table.getByRole("columnheader", { name, exact: true });

  // Computer: the column names show, each row has its status, and the
  // numbers line up at the right of the name.
  await expect(header("Value")).toBeVisible();
  await expect(header("Status")).toBeVisible();
  const bacon = table.getByRole("row", { name: /^Diced bacon/ });
  await expect(bacon.getByText("Estimated", { exact: true })).toBeVisible();
  await expect(bacon.getByText("Counted:")).toBeHidden();
  const name = (await bacon.getByText("Diced bacon").boundingBox())!;
  const value = (await bacon.getByText("R$ 87.50").boundingBox())!;
  expect(Math.abs(value.y - name.y)).toBeLessThan(4);
  // The page actions sit at the top right, as wide as their words.
  const action = page.getByRole("link", { name: "See food cost" });
  await expect(action).toBeVisible();
  expect((await action.boundingBox())!.width).toBeLessThan(300);
  // An empty table says so in place of the rows.
  await expect(page.getByText("No ingredient counted.")).toBeVisible();
  note("1280 px: table with column names, status per row");

  // Phone: the same rows, now a list: each other column is a line under the
  // name, and the column names are left to screen readers.
  await page.setViewportSize({ width: 390, height: 844 });
  await checked(/^Width 3\d{2} px:/);
  await expect(bacon.getByText("Counted:")).toBeVisible();
  await expect(bacon.getByText("Estimated", { exact: true })).toBeVisible();
  const phoneName = (await bacon.getByText("Diced bacon").boundingBox())!;
  const phoneValue = (await bacon.getByText("R$ 87.50").boundingBox())!;
  expect(phoneValue.x).toBeGreaterThan(phoneName.x);
  expect(Math.abs(phoneValue.y - phoneName.y)).toBeLessThan(4);
  await expect(action).toBeHidden();
  await expect(page.getByText("no sideways scroll.")).toBeVisible();
  await expectNoSideScroll(page, "dev-ui-table-phone");
  note("390 px: the same rows as a list, number at the right");
});
