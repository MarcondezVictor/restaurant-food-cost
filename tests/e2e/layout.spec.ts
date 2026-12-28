// Where things go on a screen (#57), on a common and on a small phone: the
// main button in sight without scrolling, also with the keyboard open, and
// nothing left behind a fixed bar, the toast with "Desfazer" included.
// Self-contained: its own company (Restaurante T) and account (e2e-l-dono).
import { expect, test, type Page } from "@playwright/test";
import { runFixture } from "./db.ts";
import {
  expectMessage,
  expectNoSideScroll,
  header,
  newPhone,
  note,
  signIn,
  tabBar,
} from "./phone.ts";

test.describe.configure({ mode: "serial" });

const T = "e2e00000-0000-0000-0000-000000000007";
const LIST = `/empresa/${T}/insumos`;
const EGGS = "e2e00000-0000-4000-8000-000000000701";
const BOX = "e2e00000-0000-4000-8000-000000000711";
const TRAY = "e2e00000-0000-4000-8000-000000000712";

// Made in the house: a sauce, and portions cut from a piece.
const SAUCE = `${LIST}/e2e00000-0000-4000-8000-000000000705`;
const PORTION = `${LIST}/e2e00000-0000-4000-8000-000000000706`;
const LETTUCE = "e2e00000-0000-4000-8000-000000000703";

const SUPPLIERS = `/empresa/${T}/compras/fornecedores`;
const SUPPLIER = `${SUPPLIERS}/e2e00000-0000-4000-8000-000000000721`;
const PRODUCT = `${SUPPLIER}/e2e00000-0000-4000-8000-000000000731`;

const PURCHASES = `/empresa/${T}/compras`;
const INVOICE = "e2e00000-0000-4000-8000-000000000741";
const ENTER = `${PURCHASES}/lancar/e2e00000-0000-4000-8000-000000000721`;
const EDIT = `${ENTER}/${INVOICE}`;
const LINE = "e2e00000-0000-4000-8000-000000000751";

const STOCK = `/empresa/${T}/estoque`;
const COUNT = "e2e00000-0000-4000-8000-000000000771";

const COMMON = { width: 390, height: 844 };
const SMALL = { width: 360, height: 640 };
// What is left of the small phone while a number is typed.
const KEYBOARD = { width: 360, height: 400 };

let page: Page;

test.beforeAll(async ({ browser }) => {
  ({ page } = await newPhone(browser));
});

test.afterAll(async () => {
  await page.context().close();
});

const button = (name: string) =>
  page.getByRole("button", { name, exact: true });

// Brings each thing you tap into view and looks at what is in its middle: if
// it is something else, it is covered. Also the sizes of AGENTS.md 9.6.
async function expectClear(screen: string) {
  const problems = await page.evaluate(() => {
    const found: string[] = [];
    const name = (element: Element) =>
      `${element.tagName} "${(element.textContent || element.getAttribute("name") || "").trim().slice(0, 40)}"`;
    for (const target of document.querySelectorAll<HTMLElement>(
      "button, a[href], label:has(> input), input:not([type=radio], [type=checkbox], [type=hidden])",
    )) {
      if (!target.checkVisibility({ visibilityProperty: true })) continue;
      target.scrollIntoView({ block: "nearest" });
      const box = target.getBoundingClientRect();
      if (box.height < 44)
        found.push(`${name(target)} is ${box.height} px high`);
      const top = document.elementFromPoint(
        box.x + box.width / 2,
        box.y + box.height / 2,
      );
      if (!top || !(target.contains(top) || top.contains(target)))
        found.push(`${name(target)} is behind ${top ? name(top) : "the edge"}`);
    }
    const texts = document.createTreeWalker(
      document.body,
      NodeFilter.SHOW_TEXT,
    );
    while (texts.nextNode()) {
      const holder = texts.currentNode.parentElement!;
      if (
        !texts.currentNode.textContent?.trim() ||
        !holder.checkVisibility({ visibilityProperty: true })
      )
        continue;
      // Captions 13 px, labels 14 px, the rest 16 px (AGENTS.md 9.6).
      const sized = holder.closest(".text-caption, .text-label");
      const least = !sized
        ? 16
        : sized.classList.contains("text-caption")
          ? 13
          : 14;
      const size = parseFloat(getComputedStyle(holder).fontSize);
      if (size < least) found.push(`${name(holder)} is ${size} px text`);
    }
    return found;
  });
  expect(problems, screen).toEqual([]);
  await expectNoSideScroll(page, screen);
}

test("L-01. On both phones the main button is in sight and nothing is covered", async () => {
  await signIn(page, "e2e-l-dono@restaurante-x.test");
  note(`psql: ${runFixture("e2e-layout.sql") || "DO"}`);

  // Path, the main button if there is one, and whether it has the tab bar.
  const screens: [string, string | null, boolean][] = [
    [`/empresa/${T}`, null, true],
    [LIST, "Cadastrar insumo", true],
    [`${LIST}?mostrar=falta`, "Cadastrar insumo", true],
    [`${LIST}/${EGGS}`, null, true],
    [`${LIST}/arquivados`, null, true],
    [`/empresa/${T}/convites`, "Criar convite", true],
    [`${LIST}/novo`, "Continuar", false],
    [`${LIST}/${EGGS}?passo=quanto-${BOX}`, "Continuar", false],
    [`${LIST}/${EGGS}?passo=perda`, null, false],
    [`${LIST}/${EGGS}?passo=embalagem`, null, false],
    [`${LIST}/${EGGS}?passo=tirar-${TRAY}`, null, false],
    [`${LIST}/${EGGS}?passo=embalagens-tiradas`, null, true],
    [SAUCE, null, true],
    [PORTION, null, true],
    [`${SAUCE}/receita`, "Já pus tudo", false],
    [`${SAUCE}/receita?passo=quanto-${LETTUCE}`, "Salvar", false],
    [`${SAUCE}/receita?passo=rende`, "Salvar", false],
    [`${SAUCE}/receita/insumo-novo`, "Continuar", false],
    [`${PORTION}/receita?passo=rende`, "Salvar", false],
    [`${PORTION}/receita?passo=pecas`, "Cadastrar insumo novo", false],
    [SUPPLIERS, "Cadastrar fornecedor", true],
    [`${SUPPLIERS}/novo`, "Salvar", false],
    [`${SUPPLIERS}/arquivados`, null, true],
    [SUPPLIER, "Colocar produto", true],
    [`${SUPPLIER}?passo=nome`, "Salvar", false],
    [`${SUPPLIER}/saiu`, null, true],
    [`${SUPPLIER}/colocar`, "Cadastrar insumo novo", false],
    [`${SUPPLIER}/colocar?insumo=${EGGS}`, null, false],
    [`${SUPPLIER}/insumo-novo`, "Continuar", false],
    [PRODUCT, null, true],
    [`${PRODUCT}?passo=nota`, "Salvar", false],
    [PURCHASES, "Lançar nota", true],
    [`${PURCHASES}?mostrar=conferir`, "Lançar nota", true],
    [`${PURCHASES}/canceladas`, null, true],
    [`${PURCHASES}/lancar`, "Cadastrar fornecedor novo", false],
    [`${PURCHASES}/nota/${INVOICE}`, "Conferir", true],
    [`${PURCHASES}/nota/${INVOICE}?pagina=2`, "Conferir", true],
    [`${ENTER}/nova`, "Continuar", false],
    [EDIT, "Conferir", false],
    [`${EDIT}?passo=linha-${LINE}`, "Pronto", false],
    [`${EDIT}?passo=outra`, null, false],
    [`${EDIT}?passo=nao-insumo`, "Pronto", false],
    [`${EDIT}?passo=extras`, "Pronto", false],
    [`${EDIT}?passo=conferir`, "Salvar para conferir", false],
    [`${EDIT}/colocar`, "Cadastrar insumo novo", false],
    [`${EDIT}/insumo-novo`, "Continuar", false],
    [STOCK, "Contar estoque", true],
    [`${STOCK}/${COUNT}`, null, true],
  ];
  for (const size of [COMMON, SMALL]) {
    await page.setViewportSize(size);
    for (const [path, main, tabs] of screens) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      // One header: the company's, or the one with the way back.
      await expect(header(page)).toHaveCount(1);
      await expect(tabBar(page)).toBeVisible({ visible: tabs });
      if (main)
        await expect(
          page
            .getByRole("main")
            .getByRole("button", { name: main, exact: true })
            .or(page.getByRole("link", { name: main, exact: true })),
        ).toBeInViewport({ ratio: 1 });
      await expectClear(`${path.slice(T.length + 9) || "/"} ${size.height}`);
    }
  }
});

test("L-02. With the keyboard open, the field and the button are both in sight", async () => {
  // The phone shrinks the page by the height of the keyboard.
  await expect(page.locator("meta[name=viewport]")).toHaveAttribute(
    "content",
    /interactive-widget=resizes-content/,
  );
  await page.setViewportSize(SMALL);
  await page.goto(`${LIST}/${EGGS}?passo=quanto-${BOX}`);
  const field = page.getByLabel("Quantidade", { exact: true });
  await expect(field).toBeFocused();
  await page.setViewportSize(KEYBOARD);
  await field.fill("10");
  await expect(field).toBeInViewport({ ratio: 1 });
  await expect(button("Continuar")).toBeInViewport({ ratio: 1 });
  await expectClear("number with keyboard");

  // Two fields on a line of an invoice.
  await page.setViewportSize(SMALL);
  await page.goto(`${EDIT}?passo=linha-${LINE}`);
  await expect(
    page.getByLabel("Quantas caixas", { exact: true }),
  ).toBeFocused();
  await page.setViewportSize(KEYBOARD);
  const value = page.getByLabel("Valor da linha", { exact: true });
  await value.fill("580");
  await expect(value).toBeInViewport({ ratio: 1 });
  await expect(button("Pronto")).toBeInViewport({ ratio: 1 });
  await expectClear("line with keyboard");
});

test("L-03. The toast stays above the button and the tab bar, and covers nothing", async () => {
  await page.setViewportSize(SMALL);
  await page.goto(`${LIST}/${EGGS}`);
  await button("Arquivar insumo").click();
  await expectMessage(page, "“Ovo” arquivado.");
  await button("Desfazer").click();
  await expectMessage(page, "“Ovo” voltou.");
  await button("Vai para o lixo Nada, usa tudo").click();
  await button("Sim, mas não sei quanto").click();
  await expect(button("Desfazer")).toBeVisible();
  await expectClear("item with toast");

  // On a question, above two buttons.
  await page.goto(`${LIST}/novo`);
  await page.getByLabel("Nome", { exact: true }).fill("Suco");
  await button("Continuar").click();
  await page.goto(`${LIST}/novo`);
  await button("Começar de novo").click();
  await expectMessage(page, "Cadastro novo.");
  await expectClear("question with toast");
  await button("Desfazer").click();
  await expect(
    page.getByRole("heading", { name: "É comida ou bebida?" }),
  ).toBeVisible();
});

test("L-04. The search has a name, and the way back returns to the same list", async () => {
  await page.goto(`${LIST}?mostrar=falta`);
  await page
    .getByRole("searchbox", { name: "Procurar pelo nome" })
    .fill("alface");
  await page.getByRole("link", { name: /^Alface/ }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Alface" }),
  ).toBeVisible();
  await header(page).getByRole("link", { name: "Insumos" }).click();
  await expect(page).toHaveURL(/mostrar=falta$/);
  await expect(button("Mostrar todos")).toBeVisible();
});

test("L-05. On the computer the side menu takes the place of the bars, by mouse and by keyboard", async () => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(LIST);
  const menu = page.getByRole("navigation", { name: "Menu" });
  const link = (name: string) => menu.getByRole("link", { name, exact: true });

  // The same screens as the tab bar, by group; no tab bar, no company header.
  await expect(tabBar(page)).toBeHidden();
  await expect(header(page)).toBeHidden();
  await expect(
    page.getByText("Restaurante T", { exact: true }).filter({ visible: true }),
  ).toHaveCount(1);
  for (const name of [
    "Início",
    "Notas",
    "Fornecedores",
    "Contagens",
    "Insumos",
    "Convites",
  ])
    await expect(link(name)).toBeVisible();
  await expect(link("Insumos")).toHaveAttribute("aria-current", "page");
  await expectClear("computer list");

  // A click goes there and marks it.
  await link("Fornecedores").click();
  await expect(page).toHaveURL(new RegExp(`${SUPPLIERS}$`));
  await expect(link("Fornecedores")).toHaveAttribute("aria-current", "page");
  await expect(link("Insumos")).not.toHaveAttribute("aria-current");

  // A group closes and opens from the keyboard.
  const purchases = menu.getByRole("button", { name: "Compras", exact: true });
  await purchases.focus();
  await page.keyboard.press("Enter");
  await expect(purchases).toHaveAttribute("aria-expanded", "false");
  await expect(link("Notas")).toBeHidden();
  await page.keyboard.press("Enter");
  await expect(purchases).toHaveAttribute("aria-expanded", "true");
  await expect(link("Notas")).toBeVisible();

  // Collapsed from the keyboard: icons only, with their names, and it stays
  // so after a reload. The width moves; the icons stay where they were.
  const iconAt = async (name: string) =>
    (await menu
      .getByRole("button", { name, exact: true })
      .or(link(name))
      .locator("svg")
      .first()
      .boundingBox())!;
  const before = await iconAt("Estoque");
  expect(
    await menu.evaluate(
      (element) => getComputedStyle(element.parentElement!).transitionProperty,
    ),
  ).toContain("width");
  await page.getByRole("button", { name: "Recolher menu" }).focus();
  await page.keyboard.press("Enter");
  await expect(link("Estoque")).toBeVisible();
  await expect.poll(async () => (await iconAt("Estoque")).x).toBe(before.x);
  await expect(page.getByRole("button", { name: "Abrir menu" })).toBeFocused();
  await expect(
    page.getByText("Restaurante T", { exact: true }).filter({ visible: true }),
  ).toHaveCount(0);
  for (const name of ["Início", "Compras", "Estoque", "Insumos", "Equipe"])
    await expect(link(name)).toBeVisible();
  await expect(link("Compras")).toHaveAttribute("aria-current", "page");
  await page.reload();
  await expect(page.getByRole("button", { name: "Abrir menu" })).toBeVisible();
  await expectClear("computer collapsed");

  // With reduced motion it only changes.
  await page.emulateMedia({ reducedMotion: "reduce" });
  expect(
    await menu.evaluate(
      (element) => getComputedStyle(element.parentElement!).transitionProperty,
    ),
  ).toBe("none");
  await page.emulateMedia({ reducedMotion: null });

  // Before the page's scripts load, the button still works (a form).
  await page.route("**/_next/static/**/*.js", (route) => route.abort());
  await page.reload();
  await page.getByRole("button", { name: "Abrir menu" }).click();
  await expect(
    page.getByRole("button", { name: "Recolher menu" }),
  ).toBeVisible();
  await expect(link("Fornecedores")).toBeVisible();
  await page.unroute("**/_next/static/**/*.js");

  // The toast starts after the menu and covers nothing; the main button is
  // in sight.
  await page.goto(`${LIST}/${EGGS}`);
  await button("Arquivar insumo").click();
  await expectMessage(page, "“Ovo” arquivado.");
  await expectClear("computer with toast");
  await button("Desfazer").click();
  await expectMessage(page, "“Ovo” voltou.");
  await page.goto(LIST);
  await expect(
    page
      .getByRole("main")
      .getByRole("link", { name: "Cadastrar insumo", exact: true })
      .or(button("Cadastrar insumo")),
  ).toBeInViewport({ ratio: 1 });
});

test("L-06. On the computer Notas and Contagens keep the list beside what was chosen in it", async () => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const supplier = /^Distribuidora de Alimentos Exemplo/;

  // Nothing chosen: the list is the page, with its main action at the top,
  // and room beside it says what goes there.
  await page.goto(PURCHASES);
  await expect(
    page.getByRole("heading", { level: 1, name: "Compras" }),
  ).toBeVisible();
  await expect(
    page.getByText("Escolha uma nota na lista para ver aqui."),
  ).toBeVisible();
  const enter = page.getByRole("link", { name: "Lançar nota", exact: true });
  await expect(enter).toHaveCount(1);
  expect((await enter.boundingBox())!.y).toBeLessThan(100);
  await expectClear("computer invoices");

  // A click opens the invoice beside the list, marked in it; the list stays.
  await page.getByRole("main").getByRole("link", { name: supplier }).click();
  await expect(page).toHaveURL(new RegExp(`${PURCHASES}/nota/${INVOICE}$`));
  const invoices = page.getByRole("navigation", { name: "Compras" });
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: "Distribuidora de Alimentos Exemplo",
    }),
  ).toBeVisible();
  await expect(invoices.getByRole("link", { name: supplier })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(enter).toHaveCount(1);
  // The invoice is a desktop page (issue 105), not the phone column: its main
  // action at the top, the cards side by side, and the lines as a table.
  const check = page
    .getByRole("main")
    .getByRole("link", { name: "Conferir", exact: true });
  await expect(check).toBeInViewport({ ratio: 1 });
  expect((await check.boundingBox())!.y).toBeLessThan(150);
  expect((await page.getByRole("main").boundingBox())!.width).toBeGreaterThan(
    600,
  );
  const card = (name: string) =>
    page.getByRole("heading", { level: 2, name, exact: true });
  expect((await card("Total da nota").boundingBox())!.y).toBe(
    (await card("Soma das linhas").boundingBox())!.y,
  );
  // Every column fits beside the list, the status of each line included.
  const table = page.getByRole("table", { name: "Linhas da nota" });
  await expect(
    table.getByRole("columnheader", { name: "Custo por kg, l ou un" }),
  ).toBeVisible();
  const status = (await table
    .getByRole("columnheader", { name: "Dado" })
    .boundingBox())!;
  const room = (await page.getByRole("main").boundingBox())!;
  expect(status.x + status.width).toBeLessThanOrEqual(room.x + room.width);
  await expectClear("computer invoice");

  // One scroll (issue 105): over the list, the wheel moves the whole page, and
  // the list's title and main action go up with it.
  await page.setViewportSize({ width: 1280, height: 400 });
  await page.evaluate(() => window.scrollTo(0, 0));
  const before = (await enter.boundingBox())!.y;
  const box = (await invoices.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, 300);
  await page.mouse.wheel(0, 200);
  await expect
    .poll(() => page.evaluate(() => window.scrollY))
    .toBeGreaterThan(0);
  expect((await enter.boundingBox())!.y).toBeLessThan(before);
  await page.setViewportSize({ width: 1280, height: 800 });

  // The same for the counts.
  await page.goto(STOCK);
  await expect(
    page.getByRole("link", { name: "Contar estoque", exact: true }),
  ).toHaveCount(1);
  await page
    .getByRole("list", { name: "Contagens" })
    .getByRole("link", { name: /^14\/12/ })
    .click();
  await expect(page).toHaveURL(new RegExp(`${STOCK}/${COUNT}$`));
  const counts = page.getByRole("navigation", { name: "Estoque" });
  await expect(counts.getByRole("link", { name: /^14\/12/ })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expectClear("computer count");

  // On the phone the invoice is its own page again, with its way back.
  await page.setViewportSize(COMMON);
  await page.goto(`${PURCHASES}/nota/${INVOICE}`);
  await expect(invoices).toBeHidden();
  await expect(
    header(page).getByRole("link", { name: "Compras" }),
  ).toBeVisible();
});
