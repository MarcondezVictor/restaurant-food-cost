// The food cost between two closed counts (#72), end to end: what is missing
// and the tap that answers it, the ingredient that went to the bar, a staff
// meal and a courtesy with the taps counted, the question of the period, what
// is entered during the week, the role that has no screen, and the home that
// shows it (#107), on the computer and on the phone, and the sales of the
// period with the CMV (#113). Self-contained:
// its own company (Restaurante K) and e2e-k- accounts. Selectors by role, label
// and visible text; no fixed waits.
import {
  expect,
  request,
  test,
  type BrowserContext,
  type Locator,
  type Page,
} from "@playwright/test";
import { salesDays } from "../../modules/cmv/text.ts";
import { formatDay } from "../../modules/purchases/text.ts";
import { query, runFixture } from "./db.ts";
import {
  expectMessage,
  expectNoSideScroll,
  newPhone,
  note,
  signIn,
} from "./phone.ts";
import { capture, replay, type Captured } from "./replay.ts";

test.describe.configure({ mode: "serial" });

const K = "e2e00000-0000-0000-0000-000000000012";
const HOME = `/empresa/${K}`;
const row = (end: string) => `e2e00000-0000-4000-8000-00000000${end}`;
const OPENING = row("5001");
const CLOSING = row("5002");
const COST = `${HOME}/custo/${CLOSING}`;
const ENTRIES = `${HOME}/custo/lancamentos`;
const WRONG_ROLE =
  "Essa tela é do dono e do administrador. Se precisar dela, fale com o dono.";

let page: Page;
let chef: { context: BrowserContext; page: Page };
let today: string;
let from: string;
let to: string;
// Every action of these screens, to be sent again by who may not.
const actions: Captured[] = [];

test.beforeAll(async ({ browser }) => {
  ({ page } = await newPhone(browser));
  chef = await newPhone(browser);
  await signIn(page, "e2e-k-dono@restaurante-x.test");
  await signIn(chef.page, "e2e-k-chef@restaurante-x.test");
  runFixture("e2e-food-cost.sql");
  [today] = query("select (now() at time zone 'America/Sao_Paulo')::date;");
  [from, to] = query(
    `select count_date from public.stock_counts where company_id = '${K}' order by count_date`,
  ).map((day) => formatDay(day, today));
});

test.afterAll(async () => {
  await page.context().close();
  await chef.context.close();
});

// --- helpers ----------------------------------------------------------------

let taps = 0;
let fields = 0;
const startCounting = () => ([taps, fields] = [0, 0]);
async function tap(target: Locator) {
  taps += 1;
  await target.click();
}
async function type(target: Locator, text: string) {
  await expect(target).toBeFocused();
  fields += 1;
  await target.fill(text);
}

const button = (name: string | RegExp) =>
  page.getByRole("button", { name, exact: true });
const link = (name: string | RegExp) =>
  page.getByRole("link", { name, exact: true });
const field = (label: string) => page.getByLabel(label, { exact: true });
const has = (text: string | RegExp) =>
  expect(page.getByText(text)).toBeVisible();
const asks = (title: string, on = page) =>
  expect(
    on.getByRole("heading", { level: 1, name: title, exact: true }),
  ).toBeVisible();
const list = (name: string) =>
  page.getByRole("list", { name, exact: true }).getByRole("listitem");
const lineOf = (name: string, text: string | RegExp) =>
  list(name).filter({ hasText: text });
// One number of the sum, by its label.
const sum = (label: string, value: string) =>
  expect(lineOf("A conta", label)).toContainText(value);
const view = (name: "Total" | "Comida" | "Bebida") =>
  page.getByRole("radio", { name, exact: true }).check();
// The number of the card, alone in its paragraph.
const sold = (value: string) =>
  expect(
    page.getByRole("paragraph").filter({
      hasText: new RegExp(`^${value.replace("R$ ", "R\\$\\s")}$`),
    }),
  ).toBeVisible();
const stored = () =>
  query(`
    select id, removed_at from public.stock_outflows where company_id = '${K}'
    union all
    select id, undone_at from public.stock_outflow_confirmations where company_id = '${K}'
    union all
    select id, removed_at from public.stock_count_lines where company_id = '${K}'
    union all
    select id, undone_at from public.food_cost_sales where company_id = '${K}'
    order by 1`);

// --- the home ---------------------------------------------------------------

const COMPUTER = { width: 1280, height: 800 };
const PHONE = { width: 390, height: 844 };
const region = (name: string) => page.getByRole("region", { name });
const table = (name: string) => page.getByRole("table", { name });
// The rows of a table, its column names left out.
const rowsOf = (name: string) =>
  table(name).getByRole("rowgroup").last().getByRole("row");
const rowOf = (name: string, first: string) =>
  table(name).getByRole("row", { name: new RegExp(`^${first}`) });

test("K-00. The home on the computer (#107): the money of the last period, what to do beside it, and what weighed most", async () => {
  // The same session, only wider: the Auth of the suite is at its limit.
  await page.setViewportSize(COMPUTER);
  await page.goto(HOME);
  await asks("Início");
  const cost = region("Custo da comida");
  const toDo = region("Fazer agora");
  await expect(cost).toContainText(`De ${from} a ${to} · 7 dias`);
  // Two ingredients have no value: no number is drawn, and the sentence says
  // what the rest adds up to. No percentage and no week before (R25).
  await expect(cost.getByText("Sem valor ainda")).toBeVisible();
  await expect(cost).toContainText(
    "Falta o valor de 2 insumos. Sem eles, o que saiu do estoque soma R$ 245,00.",
  );
  await expect(cost).not.toContainText("%");
  // By group, each with its status.
  await expect(rowOf("Por grupo", "Comida")).toContainText("Sem valor");
  await expect(rowOf("Por grupo", "Comida")).toContainText("Falta");
  await expect(rowOf("Por grupo", "Bebida")).toContainText("R$ 125,00");
  await expect(rowOf("Por grupo", "Bebida")).toContainText("Estimado");
  // Queijo has no group, and none of it left the stock: no line for it.
  await expect(rowOf("Por grupo", "Sem grupo")).toHaveCount(0);

  // What to do now sits beside the card, with what the number waits for.
  const left = (await cost.boundingBox())!;
  const right = (await toDo.boundingBox())!;
  expect(right.x).toBeGreaterThanOrEqual(left.x + left.width);
  expect(Math.abs(right.y - left.y)).toBeLessThan(4);
  const transfer = toDo.getByRole("link", {
    name: /^Lançar uma troca entre cozinha e bar/,
  });
  await expect(transfer).toContainText(
    "Suco de limão é bebida e leva Limão, que é comida.",
  );
  await expect(transfer).toHaveAttribute("href", COST);
  const question = toDo.getByRole("link", { name: /^Lançou tudo de/ });
  await expect(question).toContainText(`Lançou tudo de ${from} a ${to}?`);
  await expect(question).toHaveAttribute("href", COST);

  // What weighed most: a table with its column names, most first, each row
  // with its status. What lost value (the juice that stayed) is not there.
  await expect(
    table("Insumos que mais pesaram").getByRole("columnheader", {
      name: "Saiu do estoque",
      exact: true,
    }),
  ).toBeVisible();
  await expect(rowsOf("Insumos que mais pesaram")).toHaveCount(3);
  for (const [n, name, group, value] of [
    [0, "Cerveja", "Bebida", "R$ 140,00"],
    [1, "Ovo", "Comida", "R$ 80,00"],
    [2, "Limão", "Comida", "R$ 40,00"],
  ] as const) {
    const one = rowsOf("Insumos que mais pesaram").nth(n);
    for (const text of [name, group, value])
      await expect(one).toContainText(text);
    await expect(
      one.getByText(/^(Real|Informado|Estimado)$/).filter({ visible: true }),
    ).toHaveCount(1);
  }
  await expectNoSideScroll(page, "home on the computer");

  // The phone: the same, in one column, and the table is a list.
  await page.setViewportSize(PHONE);
  const top = (await cost.boundingBox())!;
  const below = (await toDo.boundingBox())!;
  expect(below.y).toBeGreaterThanOrEqual(top.y + top.height);
  await expect(
    rowsOf("Insumos que mais pesaram").first().getByText("Grupo:"),
  ).toBeVisible();
  await expectNoSideScroll(page, "home on the phone");

  // The two with no value are not hidden: one tap to what answers them.
  await link("2 insumos sem valor ficaram de fora. Toque para ver.").click();
  await asks("Custo da comida");
  await expect(list("Falta para fechar a conta")).toHaveCount(2);
});

// --- the period -------------------------------------------------------------

test("K-01. What is missing: one tap from the count, and one tap or a count for each answer", async () => {
  await page.goto(`${HOME}/estoque/${CLOSING}`);
  startCounting();
  await tap(link(`Custo da comida desde ${from}`));
  await asks("Custo da comida");
  expect(taps).toBe(1);
  await has(`De ${from} a ${to} · 7 dias`);
  await has(
    "Falta o valor de 2 insumos. Sem eles, o que saiu do estoque soma R$ 245,00.",
  );
  await has("R$ 80,00 em compras que não são insumos ficaram de fora.");
  await sum("Saiu do estoque", "Sem valor");
  await expect(list("Falta para fechar a conta")).toHaveCount(2);
  await expectNoSideScroll(page, "food cost");

  // Registered after the first count.
  await expect(lineOf("Falta para fechar a conta", "Alho")).toContainText(
    `Não estava na contagem de ${from}. Toque para dizer se tinha.`,
  );
  await button(/^Alho/).click();
  await asks(`Tinha alho em ${from}?`);
  await expectNoSideScroll(page, "the question of a day");
  await button("Não tinha").click();
  await expectMessage(page, `Alho: não tinha em ${from}.`);
  await expect(list("Falta para fechar a conta")).toHaveCount(1);
  await has(
    "Falta o valor de 1 insumo. Sem ele, o que saiu do estoque soma R$ 265,00.",
  );
  await button("Desfazer").click();
  await expect(list("Falta para fechar a conta")).toHaveCount(2);
  await button(/^Alho/).click();
  actions.push(await capture(page, () => button("Não tinha").click()));
  await expect(list("Falta para fechar a conta")).toHaveCount(1);

  // Archived before the last one, with some left: it is counted, and comes back.
  await button(/^Cebola/).click();
  await asks(`Ficou cebola em ${to}?`);
  await has(
    `Cebola não estava na contagem do fim de ${to}: saiu da lista antes dela.`,
  );
  await button(/^Ficou/).click();
  await asks("Quanto tem de cebola?");
  await field("Quantos quilos").fill("1");
  await button("Salvar").click();
  await asks("Custo da comida");
  await expectMessage(page, "Entrou na contagem.");
  await expect(list("Falta para fechar a conta")).toHaveCount(0);
  await sum(`Tinha em ${from}`, "R$ 208,00");
  await sum("Entrou", "+ R$ 250,00");
  await sum(`Ficou em ${to}`, "− R$ 189,00");
  await sum("Saiu do estoque", "= R$ 269,00");
  await sold("R$ 269,00");
  await has("Estimado: falta dizer se tudo foi lançado. Responda abaixo.");
});

test("K-02. The lemon that became juice: asked by the app, and entered with 2 taps and 1 field", async () => {
  await page.goto(COST);
  await has(
    "Nenhuma comida da equipe, cortesia ou troca entre cozinha e bar foi lançada.",
  );
  await view("Comida");
  await sold("R$ 144,00");
  await has(
    "Estimado: falta lançar uma troca entre a cozinha e o bar. Veja abaixo.",
  );
  await view("Bebida");
  await sold("R$ 125,00");
  await has(/^Suco de limão é bebida e leva Limão, que é comida\./);

  startCounting();
  await tap(link("Lançar limão"));
  await asks("Quanto de limão foi para o bar?");
  // Entered after the week ended, the day is the last one of it.
  await has(`Dia ${to}`);
  await type(field("Quantidade"), "3");
  await has("Entendi: 3 kg = 3.000 g");
  await expectNoSideScroll(page, "how much");
  actions.push(await capture(page, () => tap(button("Lançar"))));
  await asks("Custo da comida");
  await expectMessage(page, "Lançado: da cozinha para o bar, 3 kg de limão.");
  expect([taps, fields]).toEqual([2, 1]);
  note(`transfer: ${taps} taps, ${fields} field`);

  await expect(link("Lançar limão")).toHaveCount(0);
  await sum("Saiu do estoque", "= R$ 269,00");
  await view("Comida");
  await sum("Foi para o bar", "− R$ 15,00");
  await sold("R$ 129,00");
  await view("Bebida");
  await sum("Veio da cozinha", "+ R$ 15,00");
  await sold("R$ 140,00");
  await has("Lançou tudo deste período?");
});

test("K-03. A staff meal by its value: 4 taps and 1 field, and a courtesy by the ingredient", async () => {
  await page.goto(COST);
  startCounting();
  await tap(link("Lançar outra"));
  await asks("O que saiu do estoque sem ser vendido?");
  await has("O que estragou não entra aqui.");
  await expectNoSideScroll(page, "the kinds");
  await tap(button(/^Comida da equipe/));
  await asks("Como você quer lançar?");
  await tap(button(/^Só o valor, de comida/));
  await asks("Quanto custou a comida?");
  await has("Quanto custou para a casa, não o preço do cardápio.");
  // "Next" on the phone keyboard, with nothing typed: the cursor stays there.
  await page.keyboard.press("Enter");
  await has("Escreva quanto custou.");
  await type(field("Valor"), "30");
  await tap(button("Lançar"));
  await expectMessage(page, "Lançado: comida da equipe, R$ 30,00.");
  expect([taps, fields]).toEqual([4, 1]);
  note(`staff meal: ${taps} taps, ${fields} field`);

  await link("Lançar outra").click();
  await button(/^Cortesia/).click();
  await button(/^Escolher o insumo/).click();
  // Neither food nor beverage is not offered, and what is archived is gone.
  await expect(list("Insumos")).toHaveCount(6);
  await expect(lineOf("Insumos", "Detergente")).toHaveCount(0);
  await expect(lineOf("Insumos", "Queijo").getByRole("link")).toHaveAttribute(
    "href",
    `${HOME}/insumos/${row("5106")}?passo=grupo`,
  );
  await field("Procurar pelo nome").fill("cerv");
  await button("Cerveja").click();
  await asks("Quanto de cerveja saiu do estoque?");
  await field("Quantidade").fill("4");
  // The back button of the phone goes one question back.
  await page.goBack();
  await asks("Qual insumo?");
  await button("Cerveja").click();
  await field("Quantidade").fill("4");
  await button("Lançar").click();
  await expectMessage(page, "Lançado: cortesia, 4 unidades de cerveja.");

  await sum("Comida da equipe", "− R$ 30,00");
  await sum("Cortesia", "− R$ 20,00");
  await sold("R$ 219,00");
  await view("Comida");
  await sold("R$ 99,00");
  await view("Bebida");
  await sold("R$ 120,00");
});

test("K-04. Taking out, more than what left, and the answer of the period with its undo", async () => {
  await page.goto(COST);
  await button(/^Ver o que foi lançado/).click();
  await asks("O que foi lançado");
  await expect(list("Lançamentos")).toHaveCount(3);
  await expectNoSideScroll(page, "the entries");
  const beer = lineOf("Lançamentos", "4 unidades de cerveja");
  await expect(beer).toContainText("R$ 20,00");
  actions.push(
    await capture(page, () =>
      beer.getByRole("button", { name: "Tirar" }).click(),
    ),
  );
  await expectMessage(page, "Lançamento tirado.");
  await expect(list("Lançamentos")).toHaveCount(2);
  actions.push(await capture(page, () => button("Desfazer").click()));
  await expectMessage(page, "O lançamento voltou.");
  await expect(list("Lançamentos")).toHaveCount(3);

  // 28 left the stock.
  await link("Lançar").click();
  await button(/^Cortesia/).click();
  await button(/^Escolher o insumo/).click();
  await button("Cerveja").click();
  await field("Quantidade").fill("30");
  await button("Lançar").click();
  await has(
    "Estimado: saiu mais sem venda do que o estoque perdeu. Confira os lançamentos.",
  );
  await button(/^Confira os lançamentos/).click();
  await expect(lineOf("Lançamentos", "30 unidades de cerveja")).toContainText(
    "É mais do que saiu do estoque. Confira.",
  );
  await lineOf("Lançamentos", "30 unidades de cerveja")
    .getByRole("button", { name: "Tirar" })
    .click();
  await expect(list("Lançamentos")).toHaveCount(3);

  await button("Voltar").click();
  await has("Lançou tudo deste período?");
  actions.push(await capture(page, () => button("É só isso").click()));
  await expectMessage(page, "Período respondido.");
  await has("Já lançou tudo deste período.");
  await expect(page.getByText(/^Estimado:/)).toHaveCount(0);
  await sold("R$ 219,00");
  await button("Desfazer").click();
  await expectMessage(page, "A pergunta voltou.");
  await button("É só isso").click();
  await has("Já lançou tudo deste período.");

  // Answered, an entry that goes out says so.
  await button(/^Ver o que foi lançado/).click();
  await lineOf("Lançamentos", "Comida da equipe")
    .getByRole("button", { name: "Tirar" })
    .click();
  await expectMessage(
    page,
    "Lançamento tirado. Esse período continua como “já lançou tudo”.",
  );
  await button("Desfazer").click();
  await expect(list("Lançamentos")).toHaveCount(3);
  await button("Voltar").click();
  actions.push(await capture(page, () => button("Mudar a resposta").click()));
  await has("Lançou tudo deste período?");
});

// --- during the week --------------------------------------------------------

test("K-05. During the week, from Estoque: today is filled in, another day, and no internet", async () => {
  await page.goto(`${HOME}/estoque`);
  await link(/^Comida da equipe, cortesia e trocas/).click();
  await asks("Comida da equipe, cortesia e trocas");
  await has(`Desde a contagem de ${to}`);
  await has("Nada foi lançado ainda.");
  await expectNoSideScroll(page, "entries of the week");

  await link("Lançar").click();
  await button(/^Do bar para a cozinha/).click();
  await button(/^Escolher o insumo/).click();
  // Only what is of the bar, and what nobody said yet.
  await field("Procurar pelo nome").fill("ovo");
  await has("Nenhuma bebida com esse nome.");
  await field("Procurar pelo nome").fill("");
  await button("Cerveja").click();
  await asks("Quanto de cerveja foi para a cozinha?");
  await has(`Dia ${formatDay(today, today)} (hoje)`);
  await field("Quantidade").fill("2");
  await button("Mudar o dia").click();
  await asks("Foi em que dia?");
  await button(/^Ontem/).click();
  // What was typed stays.
  await expect(field("Quantidade")).toHaveValue("2");

  await page.context().setOffline(true);
  await button("Lançar").click();
  await has("Sem internet. Nada mudou. Tente de novo quando ela voltar.");
  await page.context().setOffline(false);
  const sent = await capture(page, () => button("Lançar").click());
  await expectMessage(
    page,
    "Lançado: do bar para a cozinha, 2 unidades de cerveja.",
  );
  await asks("Comida da equipe, cortesia e trocas");
  await expect(list("Lançamentos")).toHaveCount(1);
  // No count closed the week, so it has no money yet, and nothing says it is
  // wrong.
  await expect(list("Lançamentos")).toContainText("2 unidades de cerveja");
  await expect(list("Lançamentos")).not.toContainText("Falta");

  // The answer got lost and the phone sends it again: it counts once.
  const before = stored();
  expect((await replay(page.context().request, sent, [])).text).toContain(
    "Isso já estava lançado.",
  );
  expect(stored()).toEqual(before);

  // It is of the next period: this one did not change.
  await link(`Ver o custo da comida até ${to}`).click();
  await sold("R$ 219,00");

  // A day of a closed period says that it counts there.
  await link("Lançar outra").click();
  await button(/^Cortesia/).click();
  await button(/^Só o valor, de bebida/).click();
  await button("Mudar o dia").click();
  await button("Outro dia").click();
  await field("Dia").fill(today);
  await button("Usar esse dia").click();
  await has("Esse dia é de outro período, e vai contar no custo dele.");
});

test("K-06. A count with no period, and the chef, who has no screen and writes nothing", async ({
  baseURL,
}) => {
  await page.goto(`${HOME}/custo/${OPENING}`);
  await has(/^Esta é a primeira contagem\./);
  await page.goto(`${HOME}/custo/${row("9999")}`);
  await has("Esse link não é de uma contagem da sua lista.");
  await page.goto(`${HOME}/estoque/${OPENING}`);
  await has("Valor do estoque");
  await expect(link(/^Custo da comida/)).toHaveCount(0);

  for (const screen of [COST, ENTRIES, `${HOME}/custo/lancar`]) {
    await chef.page.goto(screen);
    await expectMessage(chef.page, WRONG_ROLE);
    await expect(chef.page.getByText("Limão")).toHaveCount(0);
  }
  expect(actions).toHaveLength(6);
  const before = stored();
  for (const action of actions)
    expect((await replay(chef.context.request, action, [])).text).toContain(
      WRONG_ROLE,
    );
  const signedOut = await request.newContext({ baseURL });
  for (const action of actions)
    expect((await replay(signedOut, action, [])).redirect).toMatch(/^\/entrar/);
  await signedOut.dispose();
  expect(stored()).toEqual(before);
});

test("K-07. The home after the answers: every ingredient has a value, and the question of the period is one tap from it", async () => {
  await page.goto(HOME);
  const cost = region("Custo da comida");
  await sold("R$ 219,00");
  await expect(cost).toContainText(
    "Estimado: falta dizer se tudo foi lançado.",
  );
  await expect(cost).not.toContainText("abaixo");
  await expect(rowOf("Por grupo", "Comida")).toContainText("R$ 99,00");
  await expect(rowOf("Por grupo", "Bebida")).toContainText("R$ 120,00");
  await expect(rowsOf("Insumos que mais pesaram")).toHaveCount(5);
  await expect(rowsOf("Insumos que mais pesaram").nth(3)).toContainText("Alho");
  await expect(page.getByText(/sem valor fic/)).toHaveCount(0);
  // The lemon was entered: only the question is left.
  const toDo = region("Fazer agora");
  await expect(
    toDo.getByRole("link", { name: /^Lançar uma troca/ }),
  ).toHaveCount(0);

  startCounting();
  await tap(toDo.getByRole("link", { name: /^Lançou tudo de/ }));
  await asks("Custo da comida");
  await tap(button("É só isso"));
  await expectMessage(page, "Período respondido.");
  expect(taps).toBe(2);
  await page.goto(HOME);
  await sold("R$ 219,00");
  await expect(page.getByText(/^Estimado:/)).toHaveCount(0);
  await expect(toDo.getByRole("link", { name: /^Lançou tudo de/ })).toHaveCount(
    0,
  );
  await expectNoSideScroll(page, "home answered");
});

// --- the sales and the CMV (#113) ------------------------------------------

test("K-08. The sales of the period: typed from the home, split, undone, only the total in 3 taps, and who may not", async ({
  baseURL,
}) => {
  const [opening, closing] = query(
    `select count_date from public.stock_counts where company_id = '${K}' order by count_date`,
  );
  const days = salesDays({ openingId: OPENING, opening, closing }, today);
  await page.setViewportSize(COMPUTER);
  await page.goto(HOME);
  const cost = region("Custo da comida");
  const toDo = region("Fazer agora");
  const typeSales = toDo.getByRole("link", {
    name: new RegExp(`^Digitar as vendas de ${days}`),
  });
  await expect(
    cost.getByRole("link", { name: "Falta digitar as vendas." }),
  ).toBeVisible();

  // Below the cost: asked once.
  await typeSales.click();
  await asks(`Quanto a casa vendeu de ${days}?`);
  await has("Sem a taxa de serviço e sem couvert.");
  await field("Vendas").fill("150");
  await button("Continuar").click();
  await has(
    "O custo deu mais que as vendas (146%). Confira se digitou o total certo.",
  );
  await field("Vendas").fill("1.000");
  await expect(page.getByText(/^O custo deu mais/)).toHaveCount(0);
  // The button waits a second after a tap that sent nothing: "Next" on the
  // keyboard does not.
  await field("Vendas").press("Enter");

  // Split: beverage is the rest.
  await asks("Quer separar comida e bebida?");
  await button("Separar").click();
  await asks("Quanto foi de comida?");
  await field("Comida").fill("1.001");
  await button("Salvar").click();
  await has("A comida deu mais que o total. Confira os dois.");
  await field("Comida").fill("600");
  await has("Bebida: R$ 400,00, o resto.");
  const saved = await capture(page, () => field("Comida").press("Enter"));
  await expectMessage(page, "Vendas salvas.");
  await asks("Custo da comida");
  await sold("21,9%");
  await has("Vendas: R$ 1.000,00.");
  await view("Comida");
  await sold("16,5%");
  await view("Bebida");
  await sold("30,0%");
  await view("Total");
  await expect(link(/^Vendas do período/)).toContainText(
    "R$ 1.000,00: comida R$ 600,00 e bebida R$ 400,00.",
  );

  // Undone: nothing typed again.
  await button("Desfazer").click();
  await expectMessage(page, "Vendas desfeitas.");
  await has("Falta digitar as vendas.");

  // Only the total, from the home: 3 taps and 1 number.
  await page.goto(HOME);
  startCounting();
  await tap(typeSales);
  await type(field("Vendas"), "1.095");
  await tap(button("Continuar"));
  await tap(button("Só o total"));
  await expectMessage(page, "Vendas salvas.");
  expect([taps, fields]).toEqual([3, 1]);
  await sold("20,0%");
  await view("Comida");
  await has("Separe as vendas para ver.");

  // Correcting opens the numbers of this period.
  await link(/^Vendas do período/).click();
  await asks(`Quanto a casa vendeu de ${days}?`);
  await expect(field("Vendas")).toHaveValue("1095,00");

  // On the home: one line under the money, and nothing left to type.
  await page.goto(HOME);
  await expect(cost).toContainText("CMV 20,0%");
  await expect(cost).toContainText("Vendas: R$ 1.095,00.");
  await expect(typeSales).toHaveCount(0);
  await expectNoSideScroll(page, "home with the CMV");

  // A count that ends no period has no sales to type.
  await page.goto(`${HOME}/custo/${OPENING}/vendas`);
  await has(/^Esta contagem não fecha um período/);

  // The chef has no screen and writes nothing, nor does who is signed out.
  await chef.page.goto(`${COST}/vendas`);
  await expectMessage(chef.page, WRONG_ROLE);
  const before = stored();
  expect((await replay(chef.context.request, saved, [])).text).toContain(
    WRONG_ROLE,
  );
  const signedOut = await request.newContext({ baseURL });
  expect((await replay(signedOut, saved, [])).redirect).toMatch(/^\/entrar/);
  await signedOut.dispose();
  expect(stored()).toEqual(before);
});
