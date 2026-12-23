// The /dev/ui gallery (R4 PR A) on the production build with
// NEXT_PUBLIC_SHOW_DEV_UI=1: the page's own layout check at 390 px and the
// one-tap-one-request rule in a real browser. No accounts.
import { expect, test, type Page } from "@playwright/test";
import { expectNoSideScroll, note } from "./phone.ts";

async function layoutCheck(page: Page, textSize: string) {
  await page.goto(`/dev/ui?texto=${textSize}`);
  await expect(
    page.getByText("Conferência da página: tudo certo"),
  ).toBeVisible();
  await expect(page.getByText("Toques menores que 44 px: 0")).toBeVisible();
  await expect(
    page.getByText(
      "Textos menores que o mínimo (legenda 13 px, rótulo 14 px, resto 16 px): 0",
    ),
  ).toBeVisible();
  await expect(page.getByText("sem rolagem para o lado.")).toBeVisible();
  await expectNoSideScroll(page, `dev-ui-${textSize}`);
  note(`text ${textSize}%: "Conferência da página: tudo certo"`);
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
  const counters = page.getByText(/^Pedidos enviados: \d+$/);
  await expect(counters).toHaveCount(2);
  for (const name of ["Toque duas vezes", "Enviar formulário"]) {
    // Two clicks in the same tick, before React can re-render.
    await page
      .getByRole("button", { name })
      .evaluate((button: HTMLButtonElement) => {
        button.click();
        button.click();
      });
  }
  await expect(counters.nth(0)).toHaveText("Pedidos enviados: 1");
  await expect(counters.nth(1)).toHaveText("Pedidos enviados: 1");
  note("two clicks in the same tick: 1 request on each button");
});
