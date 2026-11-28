// The R2 flow from the PR #12 run, versioned (#14). Synthetic accounts only:
// e2e-...@restaurante-x.test. Selectors by role, label and visible text,
// never by CSS class.
import { expect, test } from "@playwright/test";

test.describe.configure({ mode: "serial" });

test("01. Signed out: / sends to the sign-in screen", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/entrar$/);
  await expect(page.getByLabel("Seu e-mail")).toBeVisible();
});
