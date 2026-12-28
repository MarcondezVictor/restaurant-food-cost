// Stock counts (#67), end to end: the taps and the fields of 10 ingredients
// with one list, with three places, and building the places; a partial count,
// correcting, cancelling, the draft on the phone, no internet, two people at
// once, every warning, and the roles that may not write. Self-contained: its
// own company (Restaurante C) and e2e-c- accounts. Selectors by role, label and
// visible text; no fixed waits.
import { readFileSync } from "node:fs";
import {
  expect,
  request,
  test,
  type BrowserContext,
  type Locator,
  type Page,
} from "@playwright/test";
import { formatDay } from "../../modules/purchases/text.ts";
import { query, runFixture } from "./db.ts";
import {
  expectMessage,
  expectNoSideScroll,
  newPhone,
  note,
  signIn,
  tabBar,
} from "./phone.ts";
import { capture, replay, type Captured } from "./replay.ts";

test.describe.configure({ mode: "serial" });

const C = "e2e00000-0000-0000-0000-000000000010";
const HOME = `/empresa/${C}`;
const STOCK = `${HOME}/estoque`;
const row = (end: string) => `e2e00000-0000-4000-8000-00000000${end}`;
const MILK = `${HOME}/insumos/${row("1004")}`;

const WRONG_ROLE =
  "Essa tela é do dono e do administrador. Se precisar dela, fale com o dono.";
const OFFLINE =
  "Sem internet. O que você contou continua neste celular. Tente de novo quando ela voltar.";

let page: Page;
let team: { context: BrowserContext; page: Page };
// Using the package of today, recorded in C-13 and sent again in C-15.
let recalculate: Captured;

test.beforeAll(async ({ browser }) => {
  ({ page } = await newPhone(browser));
  team = await newPhone(browser);
});

test.afterAll(async () => {
  await page.context().close();
  await team.context.close();
});

// --- helpers ----------------------------------------------------------------

// What the person does: taps, fields typed, and the "next" key between two
// fields.
let count = { taps: 0, fields: 0, next: 0 };
const startCounting = () => (count = { taps: 0, fields: 0, next: 0 });

async function tap(target: Locator) {
  count.taps += 1;
  await target.click();
}

// Types where the cursor already is.
async function type(target: Locator, text: string) {
  await expect(target).toBeFocused();
  count.fields += 1;
  await target.fill(text);
}

async function next() {
  count.next += 1;
  await page.keyboard.press("Enter");
}

const button = (name: string | RegExp, on = page) =>
  on.getByRole("button", { name, exact: true });
const link = (name: string | RegExp, on = page) =>
  on.getByRole("link", { name, exact: true });
const field = (label: string, on = page) =>
  on.getByLabel(label, { exact: true });
const undo = () => button("Desfazer").click();
// Visible only: on the phone the list of counts is also on the page of a
// count, hidden until the computer (ListDetail.tsx).
const has = (text: string | RegExp, on = page) =>
  expect(on.getByText(text).filter({ visible: true })).toBeVisible();
const rows = (list: string) =>
  page.getByRole("list", { name: list, exact: true }).getByRole("listitem");
// What was counted of each item: a table on the computer, a list on the phone
// (CountTable.tsx, issue 105).
const counted = () =>
  page
    .getByRole("table", { name: "Insumos da contagem" })
    .getByRole("row")
    .filter({ has: page.getByRole("cell") });
const countedRow = (name: string) =>
  counted().filter({
    has: page.getByRole("cell", { name: new RegExp(`^${name}`) }),
  });
const column = (name: string) =>
  page
    .getByRole("table", { name: "Insumos da contagem" })
    .getByRole("columnheader", { name, exact: true });
const COMPUTER = { width: 1280, height: 800 };
const PHONE = { width: 390, height: 844 };
async function hasCounted(name: string, ...texts: string[]) {
  for (const text of texts) await expect(countedRow(name)).toContainText(text);
}

const asks = (title: string, on = page) =>
  expect(
    on.getByRole("heading", { level: 1, name: title, exact: true }),
  ).toBeVisible();

// What is on the shelf: the name, each field, or null for "Acabou".
type Shelf = [name: string, ...typed: [label: string, text: string][]];
const SHELF: Record<string, Shelf> = {
  banana: ["Banana", ["Quantas unidades", "40"]],
  mushroom: ["Cogumelo", ["Quantos quilos", "1,5"]],
  flour: ["Farinha", ["Sacos fechados", "2"], ["Aberto ou solto", "500"]],
  milk: ["Leite", ["Garrafas fechadas", "6"]],
  butter: ["Manteiga", ["Quantos quilos", "2"]],
  sauce: ["Molho branco", ["Potes fechados", "3"], ["Aberto ou solto", "500"]],
  eggs: ["Ovo", ["Bandejas fechadas", "4"]],
  bread: ["Pão", ["Quantas unidades", "60"]],
  cheese: ["Queijo"],
  soda: ["Refrigerante", ["Quantas unidades", "48"]],
};
const {
  banana,
  mushroom,
  flour,
  milk,
  butter,
  sauce,
  eggs,
  bread,
  cheese,
  soda,
} = SHELF;

// One ingredient, on its own screen.
async function countOne([name, ...typed]: Shelf, done: string) {
  await asks(`Quanto tem de ${name.toLowerCase()}?`);
  if (typed.length === 0) return tap(button("Acabou"));
  for (const [at, [label, text]] of typed.entries()) {
    if (at > 0) await next();
    await type(field(label), text);
  }
  await tap(button(done));
}

// One after the other, from "Contar".
async function countAll(shelf: Shelf[]) {
  for (const [at, one] of shelf.entries())
    await countOne(one, at < shelf.length - 1 ? "Próximo" : "Pronto");
}

async function open(day: RegExp) {
  await page.goto(STOCK);
  await link("Contar estoque").click();
  await asks("O estoque é do fim de qual dia?");
  await button(day).click();
}

// From the newest to the oldest: one that a later count started from stays.
const cancelAll = (which = "true") =>
  query(`do $$
    declare one uuid;
    begin
      for one in select id from public.stock_counts
        where company_id = '${C}' and cancelled_at is null and (${which})
        order by count_date desc
      loop
        update public.stock_counts set cancelled_at = now() where id = one;
      end loop;
    end $$`);
const RECENT = `finished_at is null
  or count_date >= (now() at time zone 'America/Sao_Paulo')::date - 1`;

// A new count of today, with the places of before.
async function openAgain() {
  cancelAll(RECENT);
  await open(/^Hoje/);
  await asks("Onde você vai contar?");
}

// What is stored in the newest count: item, place and what was typed. Only
// the end of each chain: a correction stands in for the line it corrects.
const stored = (item: string) =>
  query(`
    select coalesce(p.name, '-'), string_agg(coalesce(k.name, 'solto') || '=' || a.quantity::float, ' ' order by k.name nulls last)
    from public.stock_count_lines l
    join public.items i on i.id = l.item_id
    left join public.stock_places p on p.id = l.place_id
    left join public.stock_count_amounts a on a.line_id = l.id and a.quantity is not null
    left join public.item_packages k on k.id = a.package_id
    where l.removed_at is null and i.name = '${item}'
      and not exists (select 1 from public.stock_count_lines n
        where n.replaces_id = l.id and n.removed_at is null)
      and l.count_id = (
      select id from public.stock_counts where company_id = '${C}'
        and cancelled_at is null order by created_at desc limit 1)
    group by l.id, p.name, p.position order by p.position nulls last`);

const place = (name: string, on = page) =>
  button(new RegExp(`^${name}`), on).click();

// The second person, in the count that is open.
async function teamOpens() {
  await team.page.goto(STOCK);
  await link("Continuar contagem", team.page).click();
  await asks("Onde você vai contar?", team.page);
}

async function teamCounts(
  where: string,
  item: string,
  label: string,
  text: string,
) {
  await place(where, team.page);
  await button(new RegExp(`^${item}`), team.page).click();
  await field(label, team.page).fill(text);
  await button(/^(Próximo|Pronto)$/, team.page).click();
  // The next question, or the place again.
  await expect(
    team.page.getByRole("heading", {
      name: `Quanto tem de ${item.toLowerCase()}?`,
    }),
  ).toHaveCount(0);
  const back = button("Voltar", team.page);
  await expect(back.or(button("Lugares", team.page))).toBeVisible();
  if (await back.isVisible()) await back.click();
  await button("Lugares", team.page).click();
  await asks("Onde você vai contar?", team.page);
}

// --- taps -------------------------------------------------------------------

test("C-01. Ten ingredients in one list: 15 taps, 2 next keys and 11 fields", async () => {
  await signIn(page, "e2e-c-dono@restaurante-x.test");
  await signIn(team.page, "e2e-c-equipe@restaurante-x.test");
  note(`psql: ${runFixture("e2e-counts.sql") || "DO"}`);

  await page.goto(HOME);
  startCounting();
  await tap(tabBar(page).getByRole("link", { name: "Estoque" }));
  await expectMessage(
    page,
    "Nenhuma contagem ainda. Duas contagens e as compras entre elas mostram o custo da comida.",
  );
  await tap(link("Contar estoque"));
  await asks("O estoque é do fim de qual dia?");
  await tap(button(/^Hoje/));
  await asks("Contar estoque");
  await has("0 de 10 contados");
  await tap(button("Contar"));
  await countAll([
    banana,
    mushroom,
    flour,
    milk,
    butter,
    sauce,
    eggs,
    bread,
    cheese,
    soda,
  ]);
  await asks("Contar estoque");
  await has("10 de 10 contados");
  await expectNoSideScroll(page, "one list");
  await tap(button("Terminar contagem"));
  await expectMessage(page, "Contagem terminada. Você contou tudo.");
  note(`one list: ${JSON.stringify(count)}`);
  expect(count).toEqual({ taps: 15, fields: 11, next: 2 });

  await has("Completa. Vale como o estoque do fim desse dia.");
  await expect(counted()).toHaveCount(10);
  await hasCounted("Farinha", "10,5 kg", "2 sacos + 500 g");
  expect(stored("Farinha")).toEqual(["-|Saco=2 solto=500"]);
  expect(stored("Queijo")).toEqual(["-|solto=0"]);
  // From here on it is the last count, of a week ago.
  query(`update public.stock_counts set count_date = count_date - 7
    where company_id = '${C}'`);
});

test("C-02. The first count by place builds the places: 33 taps, 2 next keys and 14 fields", async () => {
  await page.goto(HOME);
  startCounting();
  await tap(tabBar(page).getByRole("link", { name: "Estoque" }));
  await expect(rows("Contagens")).toHaveCount(1);
  await tap(link("Contar estoque"));
  await tap(button(/^Ontem/));
  let isFirst = true;
  for (const [name, shelf] of [
    ["Câmara fria", [milk, cheese, butter, eggs]],
    ["Estoque seco", [flour, sauce, bread, banana]],
    ["Bar", [soda, mushroom]],
  ] as const) {
    await tap(
      button(
        isFirst
          ? "Guarda em mais de um lugar? Separar por lugar"
          : "Novo lugar",
      ),
    );
    isFirst = false;
    await type(field("Nome do lugar"), name);
    await tap(button("Criar lugar"));
    await asks(name);
    for (const one of shelf) {
      await tap(button(new RegExp(`^${one[0]}`)));
      await countOne(one, "Pronto");
      await asks(name);
    }
    await tap(button("Pronto"));
    await asks("Onde você vai contar?");
  }
  await has("10 de 10 contados");
  await expect(button(/^Ainda sem lugar/)).toHaveCount(0);
  await tap(button("Terminar contagem"));
  await expectMessage(page, "Contagem terminada. Você contou tudo.");
  note(`new places: ${JSON.stringify(count)}`);
  expect(count).toEqual({ taps: 33, fields: 14, next: 2 });
  expect(stored("Leite")).toEqual(["Câmara fria|Garrafa=6"]);
});

test("C-03. Ten ingredients in three places: 20 taps, 2 next keys and 11 fields", async () => {
  await page.goto(HOME);
  startCounting();
  await tap(tabBar(page).getByRole("link", { name: "Estoque" }));
  await tap(link("Contar estoque"));
  // Yesterday has one, and the question says so.
  await has("Já existe uma contagem do fim de");
  await expect(link("Abrir essa contagem")).toBeVisible();
  await tap(button(/^Hoje/));
  for (const [name, shelf] of [
    ["Câmara fria", [milk, cheese, butter, eggs]],
    ["Estoque seco", [flour, sauce, bread, banana]],
    ["Bar", [soda, mushroom]],
  ] as const) {
    await tap(button(new RegExp(`^${name}`)));
    // The order it was first counted in.
    await expect(rows("Insumos")).toHaveText(
      shelf.map((one) => new RegExp(`^${one[0]}Falta contar`)),
    );
    await tap(button("Contar"));
    await countAll([...shelf]);
    // The last one goes back to the places by itself.
    await asks("Onde você vai contar?");
  }
  // On the computer the open count is a page beside the list (issue 105):
  // the main button at the top, and what was counted of each item in all of
  // its places, with no money: an open count has no value yet.
  await page.setViewportSize(COMPUTER);
  await has(
    "10 de 10 contados. O valor do estoque sai quando a contagem terminar.",
  );
  const finish = page
    .getByRole("main")
    .getByRole("button", { name: "Terminar contagem", exact: true });
  await expect(finish).toBeInViewport({ ratio: 1 });
  expect((await finish.boundingBox())!.y).toBeLessThan(200);
  await expect(counted()).toHaveCount(10);
  await expect(column("Contado")).toBeVisible();
  await expect(column("Valor")).toHaveCount(0);
  await hasCounted("Leite", "Câmara fria", "6 L", "6 garrafas");
  await page.setViewportSize(PHONE);
  await tap(button("Terminar contagem"));
  await expectMessage(page, "Contagem terminada. Você contou tudo.");
  note(`three places: ${JSON.stringify(count)}`);
  expect(count).toEqual({ taps: 20, fields: 11, next: 2 });
});

// --- partial, corrected, cancelled ------------------------------------------

test("C-04. What is typed wrong says what to do, and the last count is only shown", async () => {
  await openAgain();
  // Nothing counted yet.
  await button("Terminar contagem").click();
  await expectMessage(page, "Conte pelo menos um insumo antes de terminar.");

  await place("Câmara fria");
  await button("Contar").click();
  await asks("Quanto tem de leite?");
  await has("Última vez: 6 garrafas, sem lugar, em");
  await expect(field("Garrafas fechadas")).toHaveValue("");
  await button("Próximo").click();
  await expectMessage(
    page,
    "Escreva quanto tem. Se não tem nada, toque em “Acabou”.",
  );
  await field("Garrafas fechadas").fill("2,5");
  await page.keyboard.press("Enter");
  await expectMessage(
    page,
    "Conte só as embalagens fechadas. O que está aberto vai no outro campo.",
  );
  await field("Garrafas fechadas").fill("3");
  await field("Aberto ou solto").fill("500");
  await expectMessage(page, "Entendi: 3 garrafas + 500 ml = 3,5 L.");
  await page.keyboard.press("Enter");
  await asks("Quanto tem de queijo?");
  await button("Pular").click();
  await asks("Quanto tem de manteiga?");
  await field("Quantos quilos").fill("1500");
  await expectMessage(page, "Entendi: 1.500 kg = 1.500.000 g.");
  await page.getByText("g", { exact: true }).click();
  await expectMessage(page, "Entendi: 1.500 g = 1,5 kg.");
  await button("Próximo").click();

  // In two kinds of package.
  await asks("Quanto tem de ovo?");
  await button("Tem em outra embalagem").click();
  await field("Caixas fechadas").fill("1");
  await field("Bandejas fechadas").fill("3");
  await expectMessage(page, "Entendi: 1 caixa + 3 bandejas = 450 unidades.");
  await button("Próximo").click();
  await asks("Quanto tem de queijo?");
  await button("Voltar").click();
  await has("3 de 4 contados");
  await button("Lugares").click();
  await asks("Onde você vai contar?");
  await expect
    .poll(() => stored("Ovo"))
    .toEqual(["Câmara fria|Bandeja=3 Caixa=1"]);
});

test("C-05. Closing with something missing, a size nobody knows, and correcting later", async () => {
  query(`update public.item_packages set quantity = null, quantity_status = 'missing'
    where id = '${row("1103")}'`);
  await page.reload();
  await place("Estoque seco");
  await button("Contar").click();
  await asks("Quanto tem de farinha?");
  await field("Sacos fechados").fill("2");
  await has("Falta saber quanto vem em 1 saco. Pode contar assim mesmo");
  await button("Próximo").click();
  await button("Voltar").click();
  await button("Lugares").click();

  await button("Terminar contagem").click();
  await asks("Faltam 6 insumos");
  await has("A contagem fica parcial, e o custo da comida sai como estimado.");
  await expectNoSideScroll(page, "closing");
  // One of them from here, and back.
  await button(/^Queijo/).click();
  await button("Acabou").click();
  await asks("Faltam 5 insumos");
  await button("Voltar e contar").click();
  await asks("Onde você vai contar?");
  await button("Terminar contagem").click();
  await button("Terminar assim mesmo").click();
  await expectMessage(
    page,
    "Contagem terminada. Ficou parcial: faltaram 5 insumos.",
  );

  await has("Parcial, faltaram 5. Vale como o estoque do fim desse dia.");
  await expect(rows("Faltou contar")).toHaveCount(5);
  const flourRow = countedRow("Farinha");
  await expect(flourRow).toContainText("Falta");
  await expect(flourRow).toContainText("Falta saber quanto vem em 1 saco.");
  await expectNoSideScroll(page, "closed");
  await button(/^Farinha/).click();
  await link("Responder").click();
  await asks("Quanto vem em 1 saco?");
  await page.getByRole("textbox").fill("5");
  await button("Continuar").click();
  await expect
    .poll(() =>
      query(
        `select quantity::float from public.item_packages where id = '${row("1103")}'`,
      ),
    )
    .toEqual(["5000"]);
  await page.goto(STOCK);
  await rows("Contagens").first().getByRole("link").click();
  await hasCounted("Farinha", "Estoque seco", "10 kg", "2 sacos");

  // What was left can still be answered, and undone.
  await button(/^Banana/).click();
  await field("Quantas unidades").fill("12");
  await button("Salvar").click();
  await expectMessage(page, "Entrou na contagem.");
  await has("Parcial, faltaram 4.");
  await has(
    /^Estoque seco: Não foi contado\. Entrou depois de fechar, em .+, por você\.$/,
  );
  expect(stored("Banana")).toEqual(["Estoque seco|solto=12"]);
  await undo();
  await expectMessage(page, "Desfeito. O que tinha antes voltou.");
  await has("Parcial, faltaram 5.");
  expect(stored("Banana")).toEqual(["Estoque seco|"]);

  // Over an answer, it asks why first, and keeps both.
  await button(/^Farinha/).click();
  await field("Sacos fechados").fill("3");
  await button("Salvar").click();
  await asks("Por que mudou?");
  await has("Na contagem: 2 sacos. Agora: 3 sacos (1 saco a mais).");
  await expectNoSideScroll(page, "reason");
  await button("Outro motivo").click();
  await asks("O que aconteceu?");
  await field("O que aconteceu").fill("  Achei um saco   atrás da porta ");
  await button("Salvar").click();
  await expectMessage(page, "Contagem corrigida.");
  await hasCounted("Farinha", "15 kg", "3 sacos");
  await has(
    /^Estoque seco: Na contagem: 2 sacos\. Corrigido em .+, por você: 3 sacos \(1 saco a mais\)\. “Achei um saco atrás da porta”$/,
  );
  expect(stored("Farinha")).toEqual(["Estoque seco|Saco=3"]);
  await undo();
  await expectMessage(page, "Desfeito. O que tinha antes voltou.");
  await hasCounted("Farinha", "Estoque seco", "10 kg", "2 sacos");
  expect(stored("Farinha")).toEqual(["Estoque seco|Saco=2"]);
});

test("C-06. Another day, cancelling and bringing back", async () => {
  await button("Mudar o dia").click();
  await asks("O estoque é do fim de qual dia?");
  await button("Outro dia").click();
  await field("Dia da contagem").fill("2099-01-01");
  await button("Salvar").click();
  await expectMessage(
    page,
    "Esse dia ainda não chegou. Escolha hoje ou um dia antes.",
  );
  // Not to before a count that is closed.
  await field("Dia da contagem").fill("2025-01-31");
  await button("Salvar").click();
  await has("Tem uma contagem fechada entre esses dois dias, de");
  await page.goto(page.url().split("?")[0]);
  const heading = page.getByRole("heading", { level: 1 });
  const before = await heading.innerText();
  await button("Mudar o dia").click();
  await button(/^Ontem/).click();
  await has("Agora é do fim de");
  await expect(heading).not.toHaveText(before);
  await expect(heading).toContainText("Contagem de");
  await undo();
  await asks(before);

  const address = page.url();
  await button("Cancelar contagem").click();
  await expectMessage(page, "Contagem cancelada.");
  await asks("Estoque");
  await undo();
  await expectMessage(page, "A contagem voltou.");
  await page.goto(address);
  await button("Cancelar contagem").click();
  await asks("Estoque");

  // Its day is taken by a new one, first open and then closed.
  await open(/^Hoje/);
  await place("Bar");
  await button("Contar").click();
  await field("Quantas unidades").fill("5");
  await button("Próximo").click();
  await button("Voltar").click();
  await button("Lugares").click();
  await page.goto(STOCK);
  await link("Ver canceladas").click();
  await asks("Contagens canceladas");
  await page.goto(address);
  await has("Esta contagem está cancelada.");
  await button("Trazer de volta").click();
  await expect(
    page.getByText(/^(Termine a contagem aberta|Já existe outra contagem)/),
  ).toBeVisible();
});

// --- the draft --------------------------------------------------------------

test("C-07. Closed halfway, no internet between two places, and a lost answer", async () => {
  await openAgain();
  await place("Câmara fria");
  await button("Contar").click();
  await field("Garrafas fechadas").fill("2");
  await button("Próximo").click();
  await asks("Quanto tem de queijo?");
  // The page closes before anything is sent.
  const address = new URL(page.url()).pathname;
  await page.goto(HOME);
  await has("0 de 10 contados");
  await link(/^Contagem aberta/).click();
  await has("1 de 10 contados");
  expect(stored("Leite")).toEqual([]);

  await page.context().setOffline(true);
  await place("Bar");
  await button("Contar").click();
  await field("Quantas unidades").fill("7");
  await button("Próximo").click();
  await field("Quantos quilos").fill("0,8");
  await button("Pronto").click();
  await asks("Onde você vai contar?");
  await expectMessage(page, OFFLINE);
  await place("Estoque seco");
  await button(/^Banana/).click();
  await field("Quantas unidades").fill("9");
  await button("Próximo").click();
  await button("Voltar").click();
  await button("Lugares").click();
  await has("4 de 10 contados");
  expect(new URL(page.url()).pathname).toBe(address);
  await page.context().setOffline(false);

  // It gets there, and the phone never knows.
  let lost = false;
  await page.route("**/*", async (route) => {
    if (lost || route.request().method() !== "POST") return route.fallback();
    lost = true;
    await route.fetch();
    await route.abort();
  });
  await button("Terminar contagem").click();
  await expect.poll(() => stored("Banana")).toEqual(["Estoque seco|solto=9"]);
  await expectMessage(page, OFFLINE);
  await page.unroute("**/*");
  await button("Terminar contagem").click();
  await asks("Faltam 6 insumos");
  expect(stored("Leite")).toEqual(["Câmara fria|Garrafa=2"]);
  expect(stored("Refrigerante")).toEqual(["Bar|solto=7"]);
});

// --- two people -------------------------------------------------------------

test("C-08. Two people: the same count, two answers for one line, and one closes it", async () => {
  await openAgain();
  await teamOpens();
  await place("Câmara fria");
  await button("Contar").click();
  await field("Garrafas fechadas").fill("3");
  await button("Próximo").click();
  await teamCounts("Câmara fria", "Leite", "Garrafas fechadas", "4");
  expect(stored("Leite")).toEqual(["Câmara fria|Garrafa=4"]);

  await button("Voltar").click();
  await button("Lugares").click();
  await asks("Qual está certo?");
  await has("Outra pessoa já respondeu leite em Câmara fria.");
  await has("Ela colocou 4 garrafas, você colocou 3 garrafas.");
  expect(stored("Leite")).toEqual(["Câmara fria|Garrafa=4"]);
  await button("3 garrafas").click();
  await asks("Onde você vai contar?");
  await expect.poll(() => stored("Leite")).toEqual(["Câmara fria|Garrafa=3"]);

  // Someone closes it while this phone still has an answer.
  await place("Bar");
  await button("Contar").click();
  await field("Quantas unidades").fill("11");
  await button("Próximo").click();
  await button("Terminar contagem", team.page).click();
  await button("Terminar assim mesmo", team.page).click();
  await has("Contagem terminada. Ficou parcial", team.page);
  await button("Voltar").click();
  await button("Lugares").click();
  await expectMessage(
    page,
    "Outra pessoa terminou esta contagem. O que você contou entrou também.",
  );
  await has("Vale como o estoque do fim desse dia.");
  expect(stored("Refrigerante")).toEqual(["Bar|solto=11"]);
});

// --- places -----------------------------------------------------------------

test("C-09. Counted with no place: putting it in one moves it, and it never adds up twice", async () => {
  await openAgain();
  await place("Câmara fria");
  await button(/^Queijo/).click();
  await button("Não fica mais aqui").click();
  await expectMessage(page, "Queijo não fica mais em Câmara fria.");
  await undo();
  await expectMessage(page, "Queijo voltou para Câmara fria.");
  await page.goto(page.url().split("?")[0]);
  await place("Câmara fria");
  await button(/^Queijo/).click();
  await button("Não fica mais aqui").click();
  await expectMessage(page, "Queijo não fica mais em Câmara fria.");
  await page.goto(page.url().split("?")[0]);
  await place("Ainda sem lugar");
  await button(/^Queijo/).click();
  await field("Quantos quilos").fill("2");
  await button("Pronto").click();
  await expect.poll(() => stored("Queijo")).toEqual(["-|solto=2000"]);

  await place("Bar");
  await expect(button(/^Queijo/)).toContainText("Já contado sem lugar: 2 kg");
  await button(/^Queijo/).click();
  await has(
    "Já contado sem lugar: 2 kg. Se você continuar, isso passa para Bar e não soma duas vezes.",
  );
  await expect(field("Quantos quilos")).toHaveValue("2");
  await button("Pronto").click();
  await asks("Bar");
  await button("Lugares").click();
  await expect.poll(() => stored("Queijo")).toEqual(["Bar|solto=2000"]);
  await expect(button(/^Ainda sem lugar/)).toHaveCount(0);

  // In two places on purpose: says what is already there.
  await place("Câmara fria");
  await expect(button(/^Queijo/)).toContainText("Já contado em Bar: 2 kg");
  await button(/^Queijo/).click();
  await has("Já contado em Bar: 2 kg. Conte só o que está aqui.");
  await button("Voltar").click();
  await button("Lugares").click();
});

test("C-10. Sent with no place when someone already put it in one", async () => {
  // Nobody knows where the cheese is, on both phones.
  query(`update public.stock_place_items s set removed_at = now() from public.items i
    where i.id = s.item_id and i.name = 'Queijo' and s.company_id = '${C}'`);
  await page.reload();
  await teamOpens();
  await place("Ainda sem lugar");
  await button(/^Queijo/).click();
  await field("Quantos quilos").fill("3");
  await teamCounts("Câmara fria", "Queijo", "Quantos quilos", "0,5");
  expect(stored("Queijo")).toEqual(["Câmara fria|solto=500"]);

  await button("Pronto").click();
  await asks("Queijo já tem lugar");
  await expectMessage(page, "Já contado em Câmara fria: 500 g.");
  await has("Você colocou 3 kg sem lugar.");
  await expectNoSideScroll(page, "placed");
  expect(stored("Queijo")).toEqual(["Câmara fria|solto=500"]);
  await button("Contei em outro lugar").click();
  await button("Estoque seco").click();
  await asks("Onde você vai contar?");
  await expect
    .poll(() => stored("Queijo"))
    .toEqual(["Câmara fria|solto=500", "Estoque seco|solto=3000"]);
});

test("C-11. Arranging the places, and the warning before one is taken out", async () => {
  await button("Arrumar lugares").click();
  const names = () => rows("Lugares").getByRole("heading", { level: 2 });
  await button("Subir Bar").click();
  await expectMessage(page, "Ordem nova salva.");
  await expect(names()).toHaveText(["Câmara fria", "Bar", "Estoque seco"]);
  await button("Mudar nome de Bar").click();
  await field("Nome do lugar").fill("câmara  fria");
  await button("Salvar").click();
  await expectMessage(page, "Você já tem “câmara fria”.");
  await field("Nome do lugar").fill("Adega");
  await button("Salvar").click();
  await expectMessage(page, "Agora o nome é “Adega”.");
  await undo();
  await expectMessage(page, "Agora o nome é “Bar”.");

  // Cold room: cheese is counted there, milk is not.
  await button("Tirar lugar Câmara fria").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText(
    "Tirar Câmara fria com a contagem aberta?",
  );
  await expect(dialog).toContainText(
    "O que já foi contado aqui continua valendo nesta contagem.",
  );
  await dialog.getByRole("button", { name: "Cancelar" }).click();
  await expect(names()).toHaveCount(3);
  await button("Tirar lugar Câmara fria").click();
  await dialog.getByRole("button", { name: "Tirar lugar" }).click();
  await expectMessage(page, "Câmara fria saiu da lista.");
  await button("Lugares").click();
  await expect(button(/^Câmara fria/)).toContainText("1 de 1 · saiu da lista");
  await expect(button(/^Ainda sem lugar/)).toContainText("3 insumos");
  await place("Câmara fria");
  await has("Este lugar saiu da lista. O que foi contado aqui continua");
  await button("Lugares").click();

  // Counting the same cheese again somewhere else says it is already there.
  await place("Bar");
  await button(/^Queijo/).click();
  await has("Já contado em Câmara fria: 500 g. Conte só o que está aqui.");
  await button("Voltar").click();
  await button("Lugares").click();

  // The same name brings it back, with what was in it.
  await button("Novo lugar").click();
  await field("Nome do lugar").fill("Câmara fria");
  await button("Criar lugar").click();
  await expectMessage(page, "Câmara fria voltou, com os insumos que tinha.");
  await asks("Câmara fria");
  await has("1 de 4 contados");
});

// --- the warnings -----------------------------------------------------------

test("C-12. A count left open asks before going on", async () => {
  query(`update public.stock_counts set count_date = date '2025-02-14'
    where company_id = '${C}' and finished_at is null and cancelled_at is null`);
  await page.goto(STOCK);
  await link("Continuar contagem").click();
  await asks("A contagem de 14/02/2025 ficou aberta");
  await expectNoSideScroll(page, "left open");
  await button(/^Continuar, é do fim de 14\/02\/2025/).click();
  await asks("Onde você vai contar?");
  // Asked once a day, not at every visit.
  await page.reload();
  await asks("Onde você vai contar?");

  await team.page.goto(page.url());
  await button(/^Mudar o dia/, team.page).click();
  await button(/^Hoje/, team.page).click();
  await has("Agora é do fim de", team.page);
  await asks("Onde você vai contar?", team.page);
  query(`update public.stock_counts set count_date = date '2025-02-14'
    where company_id = '${C}' and finished_at is null and cancelled_at is null`);
  await team.page.evaluate(() => localStorage.clear());
  await team.page.reload();
  await button(/^Cancelar esta contagem/, team.page).click();
  await has("Contagem cancelada.", team.page);
  await button("Desfazer", team.page).click();
  await has("A contagem voltou.", team.page);
});

test("C-13. A package corrected after it was counted changes the count only when someone says so", async () => {
  await openAgain();
  await place("Câmara fria");
  await button("Contar").click();
  await field("Garrafas fechadas").fill("4");
  await button("Próximo").click();
  await button("Voltar").click();
  await button("Lugares").click();
  await expect.poll(() => stored("Leite")).toEqual(["Câmara fria|Garrafa=4"]);
  const size = (value: number) =>
    query(
      `update public.item_packages set quantity = ${value} where id = '${row("1104")}'`,
    );
  const base = () =>
    query(`select a.base_quantity::float from public.stock_count_amounts a
      join public.stock_count_lines l on l.id = a.line_id
      join public.stock_counts c on c.id = l.count_id
      where c.company_id = '${C}' and c.cancelled_at is null
        and a.package_id = '${row("1104")}' and a.quantity = 4`);

  size(900);
  await page.reload();
  await place("Câmara fria");
  await expect(button(/^Leite/)).toContainText(
    "A embalagem mudou depois. Toque para ver.",
  );
  await button(/^Leite/).click();
  await has("Foi contado quando 1 garrafa tinha 1 L. Hoje tem 900 ml.");
  expect(base()).toEqual(["4000"]);
  await button("Usar 900 ml nesta contagem").click();
  const dialog = page.getByRole("dialog");
  recalculate = await capture(page, () =>
    dialog.getByRole("button", { name: "Usar 900 ml" }).click(),
  );
  await expectMessage(page, "Contagem atualizada com a embalagem de hoje.");
  await expect(page.getByText(/Foi contado quando/)).toHaveCount(0);
  expect(base()).toEqual(["3600"]);
  await button("Voltar").click();
  await button("Lugares").click();

  // In a closed count too.
  await button("Terminar contagem").click();
  await button("Terminar assim mesmo").click();
  await hasCounted("Leite", "Câmara fria", "3,6 L", "4 garrafas");
  size(1000);
  await page.reload();
  await expect(button(/^Leite/)).toContainText("A embalagem mudou depois.");
  await button(/^Leite/).click();
  // Closed, it is a correction: one tap, with undo.
  await button("Usar 1 L nesta contagem").click();
  await expectMessage(page, "Contagem corrigida com a embalagem de hoje.");
  await button("Voltar").click();
  await hasCounted("Leite", "4 L", "4 garrafas");
  await has(
    /^Câmara fria: Na contagem: 4 garrafas\. Corrigido em .+, por você, com a embalagem de hoje\.$/,
  );
});

test("C-14. A counted ingredient keeps its recipe unit, and the screen says why", async () => {
  await page.goto(`${HOME}/insumos/${row("1002")}?passo=receita`);
  await has(
    "Esse insumo já tem ou já teve embalagem, fornecedor, contagem ou receita",
  );
  await page.goto(MILK);
  await asks("Leite");
});

// --- roles ------------------------------------------------------------------

test("C-15. Manager and chef have no screen, and their requests write nothing", async ({
  baseURL,
}) => {
  // Each action as the owner's phone sends it.
  cancelAll(RECENT);
  await page.goto(`${STOCK}/contar`);
  const start = await capture(page, () => button(/^Hoje/).click());
  await asks("Onde você vai contar?");
  const address = new URL(page.url()).pathname;
  const actions: Captured[] = [recalculate, start];
  const record = async (act: () => Promise<unknown>) =>
    actions.push(await capture(page, act));

  await button("Arrumar lugares").click();
  await record(() => button("Descer Câmara fria").click());
  await expectMessage(page, "Ordem nova salva.");
  await button("Mudar nome de Bar").click();
  await field("Nome do lugar").fill("Adega");
  await record(() => button("Salvar").click());
  await expectMessage(page, "Agora o nome é “Adega”.");
  await button("Tirar lugar Adega").click();
  await record(() =>
    page
      .getByRole("dialog")
      .getByRole("button", { name: "Tirar lugar" })
      .click(),
  );
  await expectMessage(page, "Adega saiu da lista.");
  await record(undo);
  await expectMessage(page, "Adega voltou.");
  await button("Lugares").click();
  await button("Novo lugar").click();
  await field("Nome do lugar").fill("Freezer");
  await record(() => button("Criar lugar").click());
  await asks("Freezer");
  await button(/^Banana/).click();
  await field("Quantas unidades").fill("3");
  await button("Pronto").click();
  await record(() => button("Lugares").click());
  await place("Freezer");
  await button(/^Banana/).click();
  await record(() => button("Não fica mais aqui").click());
  await expectMessage(page, "Banana não fica mais em Freezer.");
  await undo();
  await expectMessage(page, "Banana voltou para Freezer.");
  await page.goto(address);
  await button("Terminar contagem").click();
  // It sends the answers first, and then closes.
  actions.push(
    await capture(
      page,
      () => button("Terminar assim mesmo").click(),
      (body) => !body.includes("answers"),
    ),
  );
  await button("Mudar o dia").click();
  await record(() => button(/^Ontem/).click());
  await has("Agora é do fim de");
  await record(() => button("Cancelar contagem").click());
  await expectMessage(page, "Contagem cancelada.");
  await record(undo);
  await expectMessage(page, "A contagem voltou.");
  expect(actions).toHaveLength(13);

  const all = () =>
    query(`
      select id, count_date, finished_at, cancelled_at from public.stock_counts where company_id = '${C}'
      union all
      select id, null, removed_at, null from public.stock_count_lines where company_id = '${C}'
      union all
      select id, null, archived_at, null from public.stock_places where company_id = '${C}'
      order by 1`);
  const before = all();
  for (const role of ["manager", "chef"]) {
    query(`update public.memberships set role = '${role}' where company_id = '${C}'
      and user_id = (select id from auth.users where email = 'e2e-c-equipe@restaurante-x.test')`);
    for (const screen of [
      STOCK,
      `${STOCK}/canceladas`,
      `${STOCK}/contar`,
      address,
    ]) {
      await team.page.goto(screen);
      await expectMessage(team.page, WRONG_ROLE);
      await expect(team.page.getByText("Banana")).toHaveCount(0);
    }
    await team.page.goto(HOME);
    await asks("Início", team.page);
    for (const action of actions)
      expect(
        (await replay(team.context.request, action, [])).text,
        role,
      ).toContain(WRONG_ROLE);
  }
  const signedOut = await request.newContext({ baseURL });
  for (const action of actions)
    expect((await replay(signedOut, action, [])).redirect).toMatch(/^\/entrar/);
  await signedOut.dispose();
  expect(all()).toEqual(before);
});

// --- value ------------------------------------------------------------------

// One count with one of each: complete, not counted, no invoice, no recipe, a
// purchase with no size, one in doubt, a guessed package and more than was
// bought.
function makeStock(): string {
  const count = row("2000");
  const item = (end: number) => row(String(1000 + end));
  cancelAll();
  query(`
    begin;
    -- Closing would write empty lines in every place.
    update public.stock_places set archived_at = now()
      where company_id = '${C}' and archived_at is null;
    update public.items set archived_at = now()
      where id in ('${item(7)}', '${item(8)}');
    update public.item_packages set quantity = null, quantity_status = 'missing'
      where id = '${row("1103")}';
    insert into public.item_packages (id, company_id, item_id, name, quantity, quantity_status)
      values ('${row("2105")}', '${C}', '${item(5)}', 'Pote', 500, 'simulated');
    insert into public.suppliers (id, company_id, name)
      values ('${row("2001")}', '${C}', 'Atacado Exemplo');
    insert into public.supplier_items (id, company_id, supplier_id, item_id, package_id, loose_unit)
    values
      ('${row("2201")}', '${C}', '${row("2001")}', '${item(1)}', null, 'un'),
      ('${row("2203")}', '${C}', '${row("2001")}', '${item(3)}', '${row("1103")}', null),
      ('${row("2204")}', '${C}', '${row("2001")}', '${item(4)}', '${row("1104")}', null),
      ('${row("2205")}', '${C}', '${row("2001")}', '${item(5)}', null, 'g'),
      ('${row("2209")}', '${C}', '${row("2001")}', '${item(9)}', null, 'g'),
      ('${row("2210")}', '${C}', '${row("2001")}', '${item(10)}', null, 'un');
    insert into public.purchases (id, company_id, supplier_id, invoice_date, total, state)
    values
      ('${row("2301")}', '${C}', '${row("2001")}', current_date - 10, 456, 'checked'),
      ('${row("2302")}', '${C}', '${row("2001")}', current_date - 9, 10, 'to_check');
    insert into public.purchase_lines
      (company_id, purchase_id, supplier_id, position, supplier_item_id, quantity, value, in_doubt)
    values
      ('${C}', '${row("2301")}', '${row("2001")}', 1, '${row("2203")}', 2, 36, false),
      ('${C}', '${row("2301")}', '${row("2001")}', 2, '${row("2204")}', 40, 160, false),
      ('${C}', '${row("2301")}', '${row("2001")}', 3, '${row("2205")}', 5000, 210, false),
      ('${C}', '${row("2301")}', '${row("2001")}', 4, '${row("2209")}', 1000, 50, false),
      ('${C}', '${row("2302")}', '${row("2001")}', 1, '${row("2201")}', 10, 10, true);
    insert into public.stock_counts (id, company_id, count_date)
      values ('${count}', '${C}', current_date - 5);
    insert into public.stock_count_lines (id, company_id, count_id, item_id)
      select ('e2e00000-0000-4000-8000-0000000024' || lpad(n::text, 2, '0'))::uuid, '${C}', '${count}',
        ('e2e00000-0000-4000-8000-0000000010' || lpad(n::text, 2, '0'))::uuid
      from unnest(array[1, 2, 3, 4, 5, 6, 9, 10]) as n;
    insert into public.stock_count_amounts (company_id, line_id, item_id, package_id, quantity)
    values
      ('${C}', '${row("2401")}', '${item(1)}', null, 5),
      ('${C}', '${row("2403")}', '${item(3)}', null, 2500),
      ('${C}', '${row("2404")}', '${item(4)}', '${row("1104")}', 10),
      ('${C}', '${row("2405")}', '${item(5)}', '${row("2105")}', 2),
      ('${C}', '${row("2406")}', '${item(6)}', null, 1000),
      ('${C}', '${row("2409")}', '${item(9)}', null, 2000),
      ('${C}', '${row("2410")}', '${item(10)}', null, 48);
    update public.stock_counts set finished_at = now() where id = '${count}';
    commit;`);
  expect(
    query(
      `select finished_at is not null from public.stock_counts where id = '${count}'`,
    ),
  ).toEqual(["t"]);
  return `${STOCK}/${count}`;
}

test("C-16. What a closed count is worth: 2 taps, what is missing, and answering it", async () => {
  const address = makeStock();
  const worth = (name: string) =>
    rows("Valor por insumo").filter({ hasText: name }).first();

  await page.goto(HOME);
  startCounting();
  await tap(tabBar(page).getByRole("link", { name: "Estoque" }));
  await tap(rows("Contagens").first().getByRole("link"));
  await has(
    "1 insumo não foi contado e 4 ainda estão sem valor. Sem eles, o estoque soma R$ 182,00, uma parte estimada.",
  );
  expect(count).toEqual({ taps: 2, fields: 0, next: 0 });
  await expect(page).toHaveURL(address);
  await expectNoSideScroll(page, "value");

  // On the computer the closed count is a page beside the list (issue 105):
  // the value, and a table of what each item is worth, at its average cost,
  // with its status; every column fits beside the list.
  await page.setViewportSize(COMPUTER);
  await has("Valor do estoque");
  for (const name of ["Contado", "Valor"])
    await expect(column(name)).toBeVisible();
  const status = (await column("Dado").boundingBox())!;
  const room = (await page.getByRole("main").boundingBox())!;
  expect(room.width).toBeGreaterThan(600);
  expect(status.x + status.width).toBeLessThanOrEqual(room.x + room.width);
  await hasCounted("Leite", "10 L", "R$ 4,00/l", "R$ 40,00", "Real");
  // No invoice: no cost, no value, and the row says so.
  await expect(countedRow("Refrigerante").getByText("Falta")).toHaveCount(2);
  await page.setViewportSize(PHONE);

  await button("Ver por insumo").click();
  await asks("Valor por insumo");
  await expect(rows("Valor por insumo")).toHaveCount(8);
  await expect(rows("Valor por insumo").last()).toContainText("Leite");
  await expect(worth("Leite")).toContainText("10 L × R$ 4,00 por litro");
  await expect(worth("Leite")).toContainText("R$ 40,00");
  await expect(worth("Cogumelo")).toContainText("Não foi contado.");
  await expect(worth("Refrigerante")).toContainText("Falta uma nota.");
  await expect(worth("Molho branco")).toContainText("Falta a receita.");
  await expect(worth("Queijo")).toContainText(
    "Estimado: tem mais do que entrou. Falta lançar uma nota?",
  );
  // A new size does not change what was counted with the guess.
  await expect(worth("Manteiga")).toContainText(
    "Estimado: a quantidade contada é um chute. Toque para corrigir a contagem.",
  );
  await expect(worth("Manteiga")).not.toContainText("responder");
  await expectNoSideScroll(page, "value by item");

  // The doubt opens the invoice, at its question.
  await worth("Banana").getByRole("link").click();
  await expect(page).toHaveURL(
    `${HOME}/compras/lancar/${row("2001")}/${row("2302")}?passo=conferir`,
  );
  await page.goBack();

  // The size that is missing opens its question, and the value is one tap away:
  // a closed count keeps the costs it had.
  await worth("Farinha").getByRole("link").click();
  await asks("Quanto vem em 1 saco?");
  await page.getByRole("textbox").fill("5");
  await button("Continuar").click();
  await asks("Farinha");
  await page.goto(`${address}?passo=valor`);
  await has("O custo de 1 insumo mudou depois que esta contagem fechou.");
  await has("O que dá para somar vai de R$ 182,00 para R$ 191,00.");
  await expect(worth("Farinha")).toContainText(
    "Já dá para saber o custo: R$ 3,60 por quilo.",
  );
  await expectNoSideScroll(page, "value with a change");
  await button("Atualizar o valor").click();
  await expectMessage(
    page,
    "Valor atualizado. O que dá para somar é R$ 191,00.",
  );
  await expect(worth("Farinha")).toContainText("R$ 9,00");
  await expect(button("Atualizar o valor")).toHaveCount(0);

  // What is of the count is answered in it, and comes back to the list.
  await worth("Cogumelo").getByRole("button").click();
  await asks("Quanto tem de cogumelo?");
  await button("Acabou").click();
  await asks("Valor por insumo");
  await expect(worth("Cogumelo")).toContainText("Acabou");
  await worth("Manteiga").getByRole("button").click();
  await field("Potes fechados").fill("");
  await field("Aberto ou solto").fill("1000");
  await button("Salvar").click();
  await asks("Por que mudou?");
  await has("Na contagem: 2 potes.");
  await button("Contei errado").click();
  await asks("Valor por insumo");
  await expect(worth("Manteiga")).toContainText("1 kg × R$ 42,00 por quilo");
  await expect(worth("Manteiga")).not.toContainText("Estimado");

  // The rest answered, only the cheese is an estimate.
  query(`
    begin;
    update public.purchase_lines set in_doubt = false where purchase_id = '${row("2302")}';
    update public.purchases set state = 'checked' where id = '${row("2302")}';
    insert into public.purchases (id, company_id, supplier_id, invoice_date, total, state)
      values ('${row("2303")}', '${C}', '${row("2001")}', current_date - 8, 96, 'checked');
    insert into public.purchase_lines (company_id, purchase_id, supplier_id, position, supplier_item_id, quantity, value)
      values ('${C}', '${row("2303")}', '${row("2001")}', 1, '${row("2210")}', 48, 96);
    insert into public.stock_count_lines (id, company_id, count_id, item_id, replaces_id, reason)
      values ('${row("2416")}', '${C}', '${row("2000")}', '${row("1006")}', '${row("2406")}', 'counted_wrong');
    insert into public.stock_count_amounts (company_id, line_id, item_id, package_id, quantity)
      values ('${C}', '${row("2416")}', '${row("1006")}', null, 0);
    commit;`);
  await page.goto(address);
  await has("O custo de 2 insumos mudou depois que esta contagem fechou.");
  await button("Atualizar o valor").click();
  await expectMessage(page, "Valor atualizado. O estoque vale R$ 292,00.");
  await has("Quando fechou, o que dava para somar era R$ 182,00.");
  // 5 + 9 + 40 + 42 + 100 of food, and 96 of beverage.
  // Not the one in the message.
  await expect(page.getByText("R$ 292,00", { exact: true })).toBeVisible();
  await has("Estimado: o valor de 1 insumo não é certo.");
  const groups = page
    .getByRole("list", { name: "Valor por grupo" })
    .getByRole("listitem");
  await expect(groups).toHaveCount(2);
  await expect(groups.first()).toContainText("Comida");
  await expect(groups.first()).toContainText("R$ 196,00");
  await expect(groups.last()).toContainText("R$ 96,00");

  // Cancelled, it has no value.
  await button("Cancelar contagem").click();
  await expectMessage(page, "Contagem cancelada.");
  await page.goto(address);
  await has("Esta contagem está cancelada.");
  await expect(page.getByText("Valor do estoque")).toHaveCount(0);
});

// Where the closed counts of C-17 are, from the older one.
const dayOfCount = (id: string) =>
  formatDay(
    query(`select count_date from public.stock_counts where id = '${id}'`)[0],
    query(`select (now() at time zone 'America/Sao_Paulo')::date`)[0],
  );
const idOf = (address: string) =>
  new URL(address, "http://x").pathname.split("/").at(-1)!;

// Milk of before the older count, that nobody had entered: 10 bottles at
// R$ 6,00, so a litre goes from R$ 4,00 to R$ 4,40.
const lateInvoice = () =>
  query(`
    begin;
    insert into public.purchases (id, company_id, supplier_id, invoice_date, total, state)
      values ('${row("2304")}', '${C}', '${row("2001")}', current_date - 7, 60, 'checked');
    insert into public.purchase_lines (company_id, purchase_id, supplier_id, position, supplier_item_id, quantity, value)
      values ('${C}', '${row("2304")}', '${row("2001")}', 1, '${row("2204")}', 10, 60);
    commit;`);

// One kilo of sauce takes 2 L of milk.
const RECIPE = row("2500");
const makeRecipe = () =>
  query(`
    begin;
    insert into public.recipes (id, company_id, item_id, yield_quantity, yield_status, base_unit)
      values ('${RECIPE}', '${C}', '${row("1006")}', 1000, 'informed', 'g');
    insert into public.recipe_lines (company_id, recipe_id, item_id, base_unit, position, quantity, quantity_status, before_cleaning)
      values ('${C}', '${RECIPE}', '${row("1004")}', 'ml', 1, 2000, 'informed', false);
    commit;`);

test("C-17. A late invoice: the count before says so first, and one tap updates it, with undo", async () => {
  const older = `${STOCK}/${row("2000")}`;
  await page.goto(older);
  await button("Trazer de volta").click();
  await expectMessage(page, "A contagem voltou.");
  const olderDay = dayOfCount(row("2000"));
  makeRecipe();

  await open(/^Hoje/);
  await asks("Contar estoque");
  const newer = new URL(page.url()).pathname;
  await button(/^Leite/).click();
  await field("Garrafas fechadas").fill("5");
  await button("Próximo").click();
  await button("Voltar").click();
  await button(/^Molho branco/).click();
  await field("Potes fechados").fill("1");
  await button("Próximo").click();
  await button("Voltar").click();
  await has("2 de 8 contados");
  lateInvoice();

  // Closing says it, and offers the update where it still helps.
  await button("Terminar contagem").click();
  await button("Terminar assim mesmo").click();
  await asks(`A contagem de ${olderDay} mudou`);
  // The milk. The sauce had run out, and still has its cost.
  await has(
    `mudou depois que a contagem de ${olderDay} fechou. Esta contagem começa dos custos dela.`,
  );
  await expectNoSideScroll(page, "the count before");
  await button(`Atualizar a de ${olderDay}`).click();
  await asks(`Contagem de ${olderDay} atualizada`);
  // 40 of milk is 44 now.
  await expectMessage(page, "Valor atualizado. O estoque vale R$ 296,00.");
  await undo();
  await expectMessage(page, "Desfeito. O valor de antes voltou.");
  await asks(`A contagem de ${olderDay} mudou`);
  await button("Terminar sem atualizar").click();
  await has("Contagem terminada. Ficou parcial");
  await has("Fechada em");

  // Closed without it, the notice stays, with the way there.
  await has("Esta começa dos custos dela.");
  await expectNoSideScroll(page, "notices");
  await link(`Ver a contagem de ${olderDay}`).click();
  await asks(`Contagem de ${olderDay}`);
  await has("O estoque vai de R$ 292,00 para R$ 296,00.");

  // A later count started from this one, so it stays, on its day.
  const newerDay = dayOfCount(idOf(newer));
  const used = `Já tem uma contagem fechada depois desta, de ${newerDay}. `;
  await button("Cancelar contagem").click();
  await expectMessage(page, `${used}Para corrigir um insumo, toque nele.`);
  await button("Fechar aviso").click();
  await button("Mudar o dia").click();
  await button(/^Ontem/).click();
  await expectMessage(page, `${used}Para corrigir um insumo, toque nele.`);
  await page.goto(older);

  const updateCosts = await capture(page, () =>
    button("Atualizar o valor").click(),
  );
  await expectMessage(page, "Valor atualizado. O estoque vale R$ 296,00.");
  await expect(button("Atualizar o valor")).toHaveCount(0);
  const undoCosts = await capture(page, undo);
  await expectMessage(page, "Desfeito. O valor de antes voltou.");
  await has("O estoque vai de R$ 292,00 para R$ 296,00.");
  await button("Atualizar o valor").click();
  await expectMessage(page, "Valor atualizado. O estoque vale R$ 296,00.");

  // The one after started from the old cost: now it has its own update.
  await page.goto(newer);
  await has("mudou depois que esta contagem fechou.");
  await expect(page.getByText("Esta começa dos custos dela.")).toHaveCount(0);
  await button("Atualizar o valor").click();
  await has("Valor atualizado.");
  await expect(button("Atualizar o valor")).toHaveCount(0);

  // Nobody else does it, and nothing is written.
  const all = () =>
    query(`select id, undone_at from public.stock_valuations
      where company_id = '${C}' order by id`);
  const before = all();
  for (const role of ["manager", "chef"]) {
    query(`update public.memberships set role = '${role}' where company_id = '${C}'
      and user_id = (select id from auth.users where email = 'e2e-c-equipe@restaurante-x.test')`);
    for (const action of [updateCosts, undoCosts])
      expect(
        (await replay(team.context.request, action, [])).text,
        role,
      ).toContain(WRONG_ROLE);
  }
  expect(all()).toEqual(before);
});

test("C-18. A recipe that changed after the count closed is used only when someone says so", async () => {
  query(
    `update public.recipes set yield_quantity = 2000 where id = '${RECIPE}'`,
  );
  await page.reload();
  await button("Ver por insumo").click();
  const sauceRow = rows("Valor por insumo").filter({ hasText: "Molho branco" });
  // 2 L at R$ 4,40 in one kilo, and then in two.
  await expect(sauceRow).toContainText("2 kg × R$ 8,80 por quilo");
  await expect(sauceRow).toContainText(
    "A receita mudou depois que fechou. Hoje daria R$ 4,40 por quilo. Toque para ver.",
  );
  await expect(button("Atualizar o valor")).toHaveCount(0);
  await sauceRow.getByRole("button").click();
  await asks("Molho branco");
  await has(
    "Com a receita guardada, o custo é R$ 8,80 por quilo. Hoje daria R$ 4,40 por quilo.",
  );
  await expectNoSideScroll(page, "recipe of today");
  await button("Deixar como está").click();
  await sauceRow.getByRole("button").click();
  await button("Usar a receita de hoje").click();
  await asks("Valor por insumo");
  await has("Valor atualizado.");
  await expect(sauceRow).toContainText("2 kg × R$ 4,40 por quilo");
  await expect(sauceRow).not.toContainText("A receita mudou");
  await undo();
  await expectMessage(page, "Desfeito. O valor de antes voltou.");
  await expect(sauceRow).toContainText("Hoje daria R$ 4,40 por quilo.");
});

test("C-19. A count comes back only while no later one started without it", async () => {
  const newer = new URL(page.url()).pathname;
  const older = `${STOCK}/${row("2000")}`;
  const newerDay = dayOfCount(idOf(newer));
  for (const address of [newer, older]) {
    await page.goto(address);
    await button("Cancelar contagem").click();
    await expectMessage(page, "Contagem cancelada.");
  }
  await page.goto(newer);
  await button("Trazer de volta").click();
  await expectMessage(page, "A contagem voltou.");
  await page.goto(older);
  await button("Trazer de volta").click();
  await expectMessage(
    page,
    `Já tem uma contagem fechada depois desta, de ${newerDay}. Para trazer esta de volta, cancele a outra antes.`,
  );
});

// Three closed counts, 14 and then 7 days apart. Of milk, 42 L went out in the
// first period and 24 L in the second. In the second, cheese has 1 kg more than
// came in, banana was not counted, and 19 spices take the list past its 20.
function makePeriods(): string {
  const item = (end: number) => row(String(1000 + end));
  const [first, second, third] = [row("3001"), row("3002"), row("3003")];
  cancelAll();
  query(`
    begin;
    update public.purchases set cancelled_at = now()
      where company_id = '${C}' and cancelled_at is null;
    insert into public.items (id, company_id, name, kind, item_group, base_unit, unit_size_status, loss_percent, loss_status)
      select ('e2e00000-0000-4000-8000-0000000031' || lpad(n::text, 2, '0'))::uuid, '${C}',
        'Tempero ' || lpad(n::text, 2, '0'), 'purchased', 'food', 'un', 'missing', 0, 'informed'
      from generate_series(1, 19) as n;
    insert into public.supplier_items (id, company_id, supplier_id, item_id, loose_unit)
      select ('e2e00000-0000-4000-8000-0000000032' || lpad(n::text, 2, '0'))::uuid, '${C}', '${row("2001")}',
        ('e2e00000-0000-4000-8000-0000000031' || lpad(n::text, 2, '0'))::uuid, 'un'
      from generate_series(1, 19) as n;
    insert into public.purchases (id, company_id, supplier_id, invoice_date, total, state)
    values
      ('${row("3301")}', '${C}', '${row("2001")}', current_date - 26, 109, 'checked'),
      ('${row("3302")}', '${C}', '${row("2001")}', current_date - 20, 410, 'checked'),
      ('${row("3303")}', '${C}', '${row("2001")}', current_date - 8, 149, 'checked');
    insert into public.purchase_lines
      (company_id, purchase_id, supplier_id, position, supplier_item_id, quantity, value)
    values
      ('${C}', '${row("3301")}', '${row("2001")}', 1, '${row("2204")}', 10, 40),
      ('${C}', '${row("3301")}', '${row("2001")}', 2, '${row("2209")}', 1000, 50),
      ('${C}', '${row("3302")}', '${row("2001")}', 1, '${row("2204")}', 40, 160),
      ('${C}', '${row("3302")}', '${row("2001")}', 2, '${row("2209")}', 5000, 250),
      ('${C}', '${row("3303")}', '${row("2001")}', 1, '${row("2204")}', 20, 80),
      ('${C}', '${row("3303")}', '${row("2001")}', 2, '${row("2209")}', 1000, 50);
    insert into public.purchase_lines
      (company_id, purchase_id, supplier_id, position, supplier_item_id, quantity, value)
      select '${C}', p.id::uuid, '${row("2001")}', n + 2,
        ('e2e00000-0000-4000-8000-0000000032' || lpad(n::text, 2, '0'))::uuid, 1, 1
      from generate_series(1, 19) as n,
        unnest(array['${row("3301")}', '${row("3303")}']) as p(id);
    create temp table counted (
      id uuid default gen_random_uuid(), count_id uuid, item_id uuid, package_id uuid, quantity numeric
    ) on commit drop;
    insert into counted (count_id, item_id, package_id, quantity)
    values
      ('${first}', '${item(4)}', '${row("1104")}', 10),
      ('${first}', '${item(9)}', null, 1000),
      ('${second}', '${item(1)}', null, 5),
      ('${second}', '${item(4)}', '${row("1104")}', 8),
      ('${second}', '${item(6)}', null, 1000),
      ('${second}', '${item(9)}', null, 2000),
      ('${third}', '${item(1)}', null, null),
      ('${third}', '${item(4)}', '${row("1104")}', 4),
      ('${third}', '${item(6)}', null, 500),
      ('${third}', '${item(9)}', null, 4000);
    insert into counted (count_id, item_id, quantity)
      select c.id::uuid, i.id, 1
      from public.items i, unnest(array['${first}', '${second}', '${third}']) as c(id)
      where i.company_id = '${C}' and i.name like 'Tempero %';
    -- One at a time: only one is open, and each starts from the costs of the
    -- one before.
    do $$
    declare
      one record;
    begin
      for one in
        select * from (values
          ('${first}'::uuid, current_date - 24),
          ('${second}'::uuid, current_date - 10),
          ('${third}'::uuid, current_date - 3)
        ) as c(id, day) order by day
      loop
        insert into public.stock_counts (id, company_id, count_date) values (one.id, '${C}', one.day);
        insert into public.stock_count_lines (id, company_id, count_id, item_id)
          select l.id, '${C}', one.id, l.item_id from counted l where l.count_id = one.id;
        insert into public.stock_count_amounts (company_id, line_id, item_id, package_id, quantity)
          select '${C}', l.id, l.item_id, l.package_id, l.quantity
          from counted l where l.count_id = one.id and l.quantity is not null;
        update public.stock_counts set finished_at = now() where id = one.id;
      end loop;
    end $$;
    commit;`);
  return third;
}

test("C-20. What left the stock: what does not add up first, each number opens its place, and the file", async () => {
  const closed = makePeriods();
  const address = `${STOCK}/${closed}`;
  const [older, from, to] = [row("3001"), row("3002"), closed].map(dayOfCount);
  const used = (name: string) =>
    page.getByRole("listitem").filter({ hasText: name }).first();

  // The number of the card, and not one of the sum below it.
  const result = (text: string) =>
    expect(page.getByRole("paragraph").filter({ hasText: text })).toBeVisible();

  // The first one has nothing to start from.
  await page.goto(`${STOCK}/${row("3001")}`);
  await has("Valor do estoque");
  await expect(button(/^O que saiu/)).toHaveCount(0);

  await page.goto(address);
  startCounting();
  await tap(button(`O que saiu desde ${from}`));
  await asks("O que saiu do estoque");
  expect(count).toEqual({ taps: 1, fields: 0, next: 0 });
  await has(`De ${from} a ${to} · 7 dias`);
  await has(`Comparado com ${older} a ${from} · 14 dias`);
  await has(
    "1 insumo tem mais no estoque do que podia ter. Falta uma nota, ou uma contagem está errada.",
  );
  await expect(rows("Conferir")).toHaveCount(1);
  await expect(used("Queijo")).toContainText("1 kg a mais do que podia ter");
  await expect(rows("O que saiu")).toHaveCount(20);
  // The most expensive first, compared per day.
  await expect(rows("O que saiu").first()).toContainText("Leite");
  await expect(used("Leite")).toContainText("24 L");
  await expect(used("Leite")).toContainText("R$ 96,00");
  await expect(used("Leite")).toContainText(
    "Por dia: 3,43 L agora, 3 L antes.",
  );
  await expect(used("Molho branco")).toContainText("500 g a menos no estoque");
  await has("Mais 1 insumo. Procure pelo nome.");
  await expectNoSideScroll(page, "usage");

  // The search looks at every one, also past the 20.
  await expect(used("Tempero 19")).toHaveCount(0);
  await field("Procurar pelo nome").fill("tempero 19");
  await expect(rows("Achados")).toHaveCount(1);
  await expect(used("Tempero 19")).toContainText("1 unidade");
  await field("Procurar pelo nome").fill("xyz");
  await has("Nenhum insumo com esse nome.");
  await field("Procurar pelo nome").fill("");

  // Each number opens the place where it is corrected.
  await used("Queijo").getByRole("button").click();
  await asks("Queijo");
  await has("A conta não fecha");
  await expect(rows("A conta")).toHaveCount(3);
  await expect(rows("A conta").nth(0)).toContainText("2 kg");
  await expect(rows("A conta").nth(1)).toContainText("Entrou: 1 kg");
  await expectNoSideScroll(page, "usage of one item");
  await expect(rows("A conta").nth(0).getByRole("link")).toHaveAttribute(
    "href",
    `${STOCK}/${row("3002")}?passo=item-${row("1009")}`,
  );
  await expect(rows("A conta").nth(1).getByRole("link")).toHaveAttribute(
    "href",
    `${HOME}/compras/lancar`,
  );
  await rows("A conta").nth(2).getByRole("button").click();
  await field("Quantos quilos").fill("1");
  await button("Salvar").click();
  await asks("Por que mudou?");
  await button("Contei errado").click();
  await asks("Queijo");
  await result("2 kg");
  await expect(page.getByText("A conta não fecha")).toHaveCount(0);
  await button("Voltar").click();
  await asks("O que saiu do estoque");
  await expect(rows("Conferir")).toHaveCount(0);
  await expect(used("Queijo")).toContainText("R$ 100,00");

  // What nobody counted is counted from here, and has no cost: no invoice.
  await has(/^5 insumos sem número: não foram contados/);
  await button("Ver o que falta").click();
  await expect(used("Banana")).toContainText(`Não foi contado em ${to}.`);
  await used("Banana").getByRole("button").click();
  await rows("A conta").nth(2).getByRole("button").click();
  await asks("Quanto tem de banana?");
  await field("Quantas unidades").fill("3");
  await button("Salvar").click();
  await asks("Banana");
  await result("2 unidades");
  await expect(rows("O motivo")).toContainText("Falta uma nota.");
  await button("Voltar").click();

  // The file is made on the phone, with no internet.
  await page.context().setOffline(true);
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    button("Baixar para o Excel").click(),
  ]);
  await page.context().setOffline(false);
  const days = query(
    `select count_date from public.stock_counts where id in ('${row("3002")}', '${closed}') order by count_date`,
  );
  expect(file.suggestedFilename()).toBe(
    `saiu-do-estoque-${days[0]}-a-${days[1]}.csv`,
  );
  const lines = readFileSync(await file.path(), "utf8").split("\r\n");
  expect(lines[0]).toMatch(/^\uFEFFInsumo;Grupo;Unidade;/);
  // Every one, and not only the 20: 27 items, the head and the last break.
  expect(lines).toHaveLength(29);
  expect(lines[1]).toMatch(/^Queijo;Comida;kg;2;1;1;2;50;100;/);
  expect(lines[2]).toMatch(/^Leite;Comida;L;8;20;4;24;4;96;Real;42;168;Real$/);

  // The period before is the first one: nothing to compare with.
  await page.goto(`${STOCK}/${row("3002")}`);
  await button(`O que saiu desde ${older}`).click();
  await has("É o primeiro período. No próximo já dá para comparar.");
});
