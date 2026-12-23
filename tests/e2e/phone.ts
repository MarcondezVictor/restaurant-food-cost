// Helpers shared by the E2E specs: a phone per person, sign-in by e-mail
// code, and the no-sideways-scroll check. Selectors by role, label and
// visible text only.
import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Page,
} from "@playwright/test";
import { clearInbox, waitForCode } from "./mailpit.ts";

export const X = "e2e00000-0000-0000-0000-000000000001"; // Restaurante X
export const Y = "e2e00000-0000-0000-0000-000000000002"; // Restaurante Y

export const EMAIL = {
  dono: "e2e-dono@restaurante-x.test",
  outro: "e2e-outro@restaurante-x.test",
  gerente: "e2e-gerente@restaurante-x.test",
  chef: "e2e-chef@restaurante-x.test",
  cozinha: "e2e-cozinha@restaurante-x.test",
} as const;

// One browser context per person, with the project's phone settings, so
// each person has their own cookies.
export async function newPhone(
  browser: Browser,
): Promise<{ context: BrowserContext; page: Page }> {
  const use = test.info().project.use;
  const context = await browser.newContext({
    baseURL: use.baseURL,
    viewport: use.viewport,
    isMobile: use.isMobile,
    hasTouch: use.hasTouch,
    locale: use.locale,
  });
  return { context, page: await context.newPage() };
}

export function note(line: string) {
  console.log(`    ${line}`);
}

// Asks for a code on /entrar and lands on the code screen. Returns the code
// from Mailpit.
export async function askForCode(page: Page, email: string): Promise<string> {
  await clearInbox(email);
  await page.goto("/entrar");
  await page.getByLabel("Seu e-mail").fill(email);
  await page.getByRole("button", { name: "Mandar código" }).click();
  await expect(page).toHaveURL(/\/entrar\/codigo\?email=/);
  const { code, subject } = await waitForCode(email);
  note(`mail to ${email}: "${subject}", code ${code}`);
  return code;
}

export async function typeCode(page: Page, code: string) {
  await page.getByLabel("Código de 6 números").fill(code);
  await page.getByRole("button", { name: "Entrar" }).click();
}

export async function signIn(page: Page, email: string) {
  const code = await askForCode(page, email);
  await typeCode(page, code);
  await expect(page).not.toHaveURL(/\/entrar/);
}

// AGENTS.md section 9.6: nothing scrolls sideways at 390 px.
export async function expectNoSideScroll(page: Page, screen: string) {
  const { scroll, client } = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth,
  }));
  expect(scroll, `${screen} scrolls sideways`).toBeLessThanOrEqual(client);
  note(`${screen}: no horizontal scroll (${scroll} <= ${client})`);
}

// Visible only: on the phone a list can also be on the page of what was
// chosen in it, hidden until the computer (ListDetail.tsx).
export async function expectMessage(page: Page, text: string) {
  await expect(
    page.getByText(text, { exact: true }).filter({ visible: true }),
  ).toBeVisible();
  note(`message: "${text}"`);
}

// The company header (company name and role) and the bottom tab bar.
export function header(page: Page) {
  return page.getByRole("banner");
}

export function tabBar(page: Page) {
  return page.getByRole("navigation", { name: "Telas" });
}
