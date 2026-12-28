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

test("UI-04. The table of a page is a table on the computer and a list on the phone, from one markup", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/dev/ui");
  // The check at the top of the page draws its report 300 ms after the page
  // opens, and again at each new size, and the report is taller than its
  // "Conferindo…": what is below it moves. Measured before that, a row moved
  // between two reads (main at e4b258b).
  const checked = (width: RegExp) =>
    expect(page.getByText(width).filter({ visible: true })).toBeVisible();
  await checked(/^Largura 1\d{3} px:/);
  const table = page.getByRole("table", { name: "Insumos da contagem" });
  const header = (name: string) =>
    table.getByRole("columnheader", { name, exact: true });

  // Computer: the column names show, each row has its status, and the
  // numbers line up at the right of the name.
  await expect(header("Valor")).toBeVisible();
  await expect(header("Dado")).toBeVisible();
  const bacon = table.getByRole("row", { name: /^Bacon em cubos/ });
  await expect(bacon.getByText("Estimado", { exact: true })).toBeVisible();
  await expect(bacon.getByText("Contado:")).toBeHidden();
  const name = (await bacon.getByText("Bacon em cubos").boundingBox())!;
  const value = (await bacon.getByText("R$ 87,50").boundingBox())!;
  expect(Math.abs(value.y - name.y)).toBeLessThan(4);
  // The page actions sit at the top right, as wide as their words.
  const action = page.getByRole("link", { name: "Ver custo da comida" });
  await expect(action).toBeVisible();
  expect((await action.boundingBox())!.width).toBeLessThan(300);
  // An empty table says so in place of the rows.
  await expect(page.getByText("Nenhum insumo contado.")).toBeVisible();
  note("1280 px: table with column names, status per row");

  // Phone: the same rows, now a list: each other column is a line under the
  // name, and the column names are left to screen readers.
  await page.setViewportSize({ width: 390, height: 844 });
  await checked(/^Largura 3\d{2} px:/);
  await expect(bacon.getByText("Contado:")).toBeVisible();
  await expect(bacon.getByText("Estimado", { exact: true })).toBeVisible();
  const phoneName = (await bacon.getByText("Bacon em cubos").boundingBox())!;
  const phoneValue = (await bacon.getByText("R$ 87,50").boundingBox())!;
  expect(phoneValue.x).toBeGreaterThan(phoneName.x);
  expect(Math.abs(phoneValue.y - phoneName.y)).toBeLessThan(4);
  await expect(action).toBeHidden();
  await expect(page.getByText("sem rolagem para o lado.")).toBeVisible();
  await expectNoSideScroll(page, "dev-ui-table-phone");
  note("390 px: the same rows as a list, number at the right");
});
