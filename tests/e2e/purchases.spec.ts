// Purchase invoices typed by hand (#64), end to end: the taps and the fields
// of a 5-line invoice, what does not add up, the questions, the draft on the
// phone, a lost answer, correcting and cancelling, the last price on the
// ingredient, and the roles that may not write. Self-contained: its own
// company (Restaurante N) and e2e-n- accounts. Selectors by role, label and
// visible text; no fixed waits.
import { randomUUID } from "node:crypto";
import {
  expect,
  request,
  test,
  type BrowserContext,
  type Locator,
  type Page,
} from "@playwright/test";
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

const N = "e2e00000-0000-0000-0000-000000000009";
const HOME = `/empresa/${N}`;
const PURCHASES = `${HOME}/compras`;
const row = (end: string) => `e2e00000-0000-4000-8000-000000000${end}`;
const ATACADO = `${PURCHASES}/lancar/${row("921")}/nova`;
const GRANJA = `${PURCHASES}/lancar/${row("922")}/nova`;
const item = (end: string) => `${HOME}/insumos/${row(end)}`;
const [EGGS, FLOUR, MUSHROOM, BANANA] = ["901", "902", "904", "906"].map(item);

const WRONG_ROLE =
  "Essa tela é do dono e do administrador. Se precisar dela, fale com o dono.";

let page: Page;
let team: { context: BrowserContext; page: Page };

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

const button = (name: string | RegExp) =>
  page.getByRole("button", { name, exact: true });
const link = (name: string | RegExp) =>
  page.getByRole("link", { name, exact: true });
const field = (label: string) => page.getByLabel(label, { exact: true });
const undo = () => button("Desfazer").click();
const invoices = () =>
  page.getByRole("list", { name: "Notas", exact: true }).getByRole("listitem");
const lines = () => page.getByRole("table", { name: "Linhas da nota" });
const has = (text: string) => expect(page.getByText(text)).toBeVisible();

const asks = (title: string) =>
  expect(
    page.getByRole("heading", { level: 1, name: title, exact: true }),
  ).toBeVisible();

async function paper(address: string, total: string, number?: string) {
  await page.goto(address);
  await asks("O que está escrito na nota?");
  await field("Total da nota").fill(total);
  if (number) await field("Número da nota (se tiver)").fill(number);
  await button("Continuar").click();
}

// One product, from the list and back to it.
async function came(product: string, quantity: string, value: string) {
  await asks("O que veio?");
  await tap(button(new RegExp(`^${product}`)));
  await type(page.getByRole("textbox").first(), quantity);
  await next();
  await type(field("Valor da linha"), value);
  await tap(button("Pronto"));
}

async function check() {
  await asks("O que veio?");
  await tap(button("Conferir"));
  await asks("Confira a nota");
}

// What this spec saved and did not cancel.
const stored = (where = "true") =>
  query(`
    select p.state, p.total, p.freight, count(l.id)
    from public.purchases p
    left join public.purchase_lines l on l.purchase_id = p.id and l.removed_at is null
    where p.company_id = '${N}' and p.cancelled_at is null
      and p.invoice_date = (now() at time zone 'America/Sao_Paulo')::date
      and ${where}
    group by p.id order by p.created_at`);

const FIVE = [
  ["Ovo, caixa", "2", "576,00"],
  ["Farinha, saco", "3", "90,00"],
  ["Leite, fardo", "2", "108,00"],
  ["Cogumelo, solto", "1,5", "54,00"],
  ["Manteiga, solto", "5", "210,00"],
] as const;

// Another freight, on a saved invoice.
async function freight(value: string) {
  await link("Corrigir nota").click();
  await check();
  await button(/^Frete, impostos/).click();
  await field("Frete").fill(value);
  await button("Pronto").click();
}

// --- the flow ---------------------------------------------------------------

test("N-01. Five lines, everything typed: 15 taps and 11 fields", async () => {
  await signIn(page, "e2e-n-dono@restaurante-x.test");
  await signIn(team.page, "e2e-n-equipe@restaurante-x.test");
  note(`psql: ${runFixture("e2e-purchases.sql") || "DO"}`);

  await page.goto(HOME);
  startCounting();
  await tap(link(/^Lançar nota/));
  await asks("De quem é a nota?");
  await tap(link("Atacado Exemplo"));
  await asks("O que está escrito na nota?");
  await expect(page.getByRole("radio", { name: "Hoje" })).toBeChecked();
  await type(field("Total da nota"), "1.038,00");
  await tap(button("Continuar"));
  for (const [product, quantity, value] of FIVE)
    await came(product, quantity, value);
  await has("Somou R$ 1.038,00 de R$ 1.038,00");
  await check();
  await expectMessage(page, "Tudo certo. Somou R$ 1.038,00, igual à nota.");
  await expectNoSideScroll(page, "check");
  await tap(button("Salvar nota"));
  await expectMessage(page, "Nota salva.");
  await asks("Compras");
  note(`all typed: ${JSON.stringify(count)}`);
  expect(count).toEqual({ taps: 15, fields: 11, next: 5 });
  await expect(invoices().first()).toContainText("R$ 1.038,00");
  expect(stored()).toEqual(["checked|1038.00|0.00|5"]);

  await undo();
  await expectMessage(page, "Nota cancelada. O preço dela não vale mais.");
  expect(stored()).toEqual([]);
});

test("N-02. The same quantities as last time: 20 taps and 6 fields", async () => {
  await page.goto(HOME);
  startCounting();
  await tap(link(/^Lançar nota/));
  await tap(link("Atacado Exemplo"));
  await type(field("Total da nota"), "1.038,00");
  await tap(button("Continuar"));
  for (const [product, , value] of FIVE) {
    await tap(button(new RegExp(`^${product}`)));
    await tap(button(/, como da última vez$/));
    await type(field("Valor da linha"), value);
    await tap(button("Pronto"));
  }
  await check();
  await tap(button("Salvar nota"));
  await expectMessage(page, "Nota salva.");
  note(`as last time: ${JSON.stringify(count)}`);
  expect(count).toEqual({ taps: 20, fields: 6, next: 0 });

  // The price of each item, and from where.
  await page.goto(EGGS);
  await expectMessage(page, "R$ 0,80 por unidade");
  await page.goto(MUSHROOM);
  await expectMessage(page, "R$ 36,00 por quilo");
  await expectMessage(page, "Sem contar o que vai para o lixo.");
  await page
    .getByRole("list", { name: "De onde veio o preço" })
    .getByRole("link", { name: /^Atacado Exemplo/ })
    .click();
  await asks("Atacado Exemplo");
  // The names of the columns and five lines, each with its status.
  await expect(lines().getByRole("row")).toHaveCount(6);
  await expect(lines().getByText("Real", { exact: true })).toHaveCount(5);
  await expectNoSideScroll(page, "invoice");
});

test("N-03. It does not add up: what is missing is not an ingredient, and freight", async () => {
  await paper(ATACADO, "650", "555");
  await button("Conferir").click();
  await expectMessage(page, "Coloque pelo menos um produto que veio na nota.");
  await came("Ovo, caixa", "2", "576");
  await check();
  await expectMessage(page, "Faltam R$ 74,00.");
  await expectMessage(page, "Ficou algum produto de fora? Ou o frete?");
  await expect(button("Salvar para conferir")).toBeVisible();
  await button("Voltar").click();

  await button("Veio outra coisa").click();
  await button(/^Não é insumo/).click();
  await field("Descrição").fill("Pix 11 91234-5678");
  await field("Valor").fill("54");
  await button("Pronto").click();
  await expectMessage(
    page,
    "Isso parece telefone, CPF ou CNPJ. Escreva só o que foi comprado.",
  );
  await field("Descrição").fill("Detergente");
  await page.keyboard.press("Enter");
  await check();
  await expectMessage(page, "Faltam R$ 20,00.");
  await button(/^Frete, impostos/).click();
  await field("Frete").fill("20");
  await button("Pronto").click();
  await expectMessage(page, "Tudo certo. Somou R$ 650,00, igual à nota.");
  await button("Salvar nota").click();
  await expectMessage(page, "Nota salva.");

  // Each line has its part of the freight, and so has the price: 576.00 and
  // 594.29 for 720 eggs each.
  await invoices().filter({ hasText: "R$ 650,00" }).getByRole("link").click();
  const eggs = lines().getByRole("row", { name: /^Ovo, caixa/ });
  await expect(eggs).toContainText("R$ 576,00");
  await expect(eggs).toContainText("Com frete: R$ 594,29");
  await expect(eggs).toContainText("R$ 0,83/un");
  // Not an ingredient: it has its part, and no cost per kilo or unit.
  const soap = lines().getByRole("row", { name: /^Detergente/ });
  await expect(soap).toContainText("Com frete: R$ 55,71");
  await expect(soap).toContainText("Falta");
  await expectMessage(
    page,
    "O frete foi dividido entre as linhas, pelo valor de cada uma.",
  );
  await expectNoSideScroll(page, "invoice with freight");
  const address = page.url();
  await page.goto(EGGS);
  await expectMessage(page, "R$ 0,81 por unidade");
  await expectMessage(page, "É a média das 2 notas do dia.");
  await expectMessage(page, "Já com a parte do frete da nota.");
  await page.goto(FLOUR);
  await expectMessage(page, "R$ 6,00 por quilo");
  await expect(page.getByText(/Já com a parte/)).toHaveCount(0);

  // A freight typed wrong reaches no price, and says so.
  await page.goto(address);
  await freight("2000");
  await button("Salvar para conferir").click();
  await expectMessage(page, "Nota corrigida. Ainda falta conferir.");
  await page.goto(address);
  await expectMessage(
    page,
    "A soma da nota não bate, então o frete ainda não entrou nos preços. Confira a nota.",
  );
  await expect(page.getByText(/^Com frete/)).toHaveCount(0);
  await expect(lines().getByRole("row", { name: /^Ovo, caixa/ })).toContainText(
    "Estimado",
  );
  await page.goto(EGGS);
  await expectMessage(page, "R$ 0,80 por unidade");
  await expectMessage(
    page,
    "A soma da nota não bate, então o frete ainda não entrou neste preço.",
  );
  await page.goto(address);
  await freight("20");
  await button("Salvar nota").click();
  await expectMessage(page, "Nota corrigida.");
  await page.goto(EGGS);
  await expectMessage(page, "R$ 0,81 por unidade");
});

test("N-04. The same number is not entered twice", async () => {
  await paper(ATACADO, "576", "000.555");
  await has("Essa nota já foi lançada em");
  await link("Abrir essa nota").click();
  await asks("Atacado Exemplo");
  await has("Nota 555");
});

test("N-05. The server decides: a repeated number, the id of a line, and a date to come", async () => {
  await paper(ATACADO, "30", "556");
  await came("Farinha, saco", "1", "30");
  await check();
  const save = await capture(page, () => button("Salvar nota").click());
  await expectMessage(page, "Nota salva.");
  const saved = JSON.parse(save.body)[0].draft;
  const before = stored();
  const send = async (change: object, lineId: string = randomUUID()) => {
    const [input] = JSON.parse(save.body);
    const draft = {
      ...saved,
      id: randomUUID(),
      number: null,
      repeatConfirmed: true,
      ...change,
      lines: [{ ...saved.lines[0], id: lineId }],
    };
    const body = JSON.stringify([{ ...input, draft }]);
    return (await replay(page.context().request, save, [], body)).text;
  };

  expect(await send({ number: "555" })).toContain("Essa nota já foi lançada");
  // A line that is already in another invoice is not a repeated number.
  const taken = await send({ number: "557" }, saved.lines[0].id);
  expect(taken).toContain('"status":"error"');
  expect(taken).not.toContain("já foi lançada");
  expect(await send({ date: "2099-01-01" })).toContain("ainda não chegou");
  expect(await send({ total: "NaN" })).toContain("Não deu para ler");
  expect(stored()).toEqual(before);
  // With nothing wrong it does save, so the refusals are about the change.
  expect(await send({ number: "558" })).toContain("Nota salva");
  query(`update public.purchases set cancelled_at = now()
    where company_id = '${N}' and number = '558'`);
});

test("N-05b. Money is missing and a price went up: the question is about what was forgotten", async () => {
  await paper(ATACADO, "500");
  await came("Ovo, caixa", "1", "400");
  await check();
  await expectMessage(page, "Faltam R$ 100,00.");
  await expectMessage(page, "Ficou algum produto de fora? Ou o frete?");
  await expect(button("Ver essa linha")).toHaveCount(0);
  await expectMessage(page, "O preço de “Ovo” subiu 39%.");
  await has("Era R$ 288,00 cada caixa em");
  await expect(button("Está certo Ovo, caixa")).toBeVisible();
  await page.goto(ATACADO);
  await button("Começar de novo").click();
  await asks("O que está escrito na nota?");
});

test("N-06. A price that jumped: asked, asked again after a change, and kept for checking", async () => {
  await paper(ATACADO, "126", "600");
  await came("Farinha, saco", "3", "126");
  await check();
  await expectMessage(page, "O preço de “Farinha” subiu 40%.");
  await expect(button("Salvar para conferir")).toBeVisible();
  await button("Está certo Farinha, saco").click();
  await expectMessage(page, "Tudo certo. Somou R$ 126,00, igual à nota.");

  // The word of the person was about 126,00.
  const line = () => button(/^Farinha, saco/).click();
  await line();
  await field("Valor da linha").fill("130");
  await button("Pronto").click();
  await expectMessage(page, "Sobraram R$ 4,00.");
  await has("O preço de “Farinha” subiu 44%. Era R$ 30,00 cada saco em");
  await has("agora é R$ 43,33. Confira essa linha.");
  await line();
  await field("Valor da linha").fill("126");
  await button("Pronto").click();
  await expectMessage(page, "O preço de “Farinha” subiu 40%.");
  await button("Salvar para conferir").click();
  await expectMessage(page, "Nota salva para conferir.");
  await expect(invoices().filter({ hasText: "Para conferir" })).toHaveCount(1);

  // The price in doubt does not count yet.
  await page.goto(FLOUR);
  await expectMessage(page, "R$ 6,00 por quilo");
  await has("Ela ainda não conta neste preço.");

  await page.goto(HOME);
  await link(/^Conferir 1 nota/).click();
  await asks("Notas para conferir");
  await invoices().getByRole("link").click();
  await has("Em dúvida");
  await link("Conferir").click();
  await button("Está certo Farinha, saco").click();
  await button("Salvar nota").click();
  await expectMessage(page, "Nota corrigida.");
  await asks("Atacado Exemplo");
  await expect(page.getByText("Para conferir")).toHaveCount(0);

  await undo();
  await expectMessage(page, "Desfeito. A nota voltou como era.");
  await expect(page.getByText(/^Para conferir · /)).toBeVisible();
  await link("Conferir").click();
  await button("Está certo Farinha, saco").click();
  await button("Salvar nota").click();
  await expectMessage(page, "Nota corrigida.");
  await page.goto(FLOUR);
  // The flour of the day: R$ 90 + 30 + 126 for 3 + 1 + 3 bags of 5 kg.
  await expectMessage(page, "R$ 7,03 por quilo");
});

test("N-07. Closed halfway it goes on from there, and a strange quantity is asked", async () => {
  await paper(GRANJA, "5.600");
  await came("Ovo, caixa", "20", "5600");
  await asks("O que veio?");
  await page.goto(PURCHASES);
  await page
    .getByRole("list", { name: "Notas começadas" })
    .getByRole("link", { name: /^Granja Exemplo.*Nota começada, 1 linha$/ })
    .click();
  await expectMessage(page, "Continuando a nota de R$ 5.600,00, 1 linha.");
  await button("Começar de novo").click();
  await expectMessage(page, "Nota nova.");
  await asks("O que está escrito na nota?");
  await undo();
  await has("Somou R$ 5.600,00 de R$ 5.600,00");

  await check();
  await expectMessage(page, "Veio mais “Ovo” que o normal.");
  await expectMessage(page, "O normal é 1 caixa, e aqui tem 20 caixas.");
  await button("Está certo Ovo, caixa").click();
  await has("Tudo certo.");
  // Another quantity, another question.
  await button(/^Ovo, caixa/).click();
  await field("Quantas caixas").fill("19");
  await button("Pronto").click();
  await expectMessage(page, "O normal é 1 caixa, e aqui tem 19 caixas.");
  await button("Corrigir Ovo, caixa").click();
  await button("Não veio").click();
  await expectMessage(page, "“Ovo, caixa” saiu da nota.");
  await undo();
  await expect(button(/^Ovo, caixa.*19 caixas/)).toBeVisible();
});

test("N-08. Not in the list yet: an ingredient that exists, a new one, and one with no weight", async () => {
  // The draft of the test before: another paper.
  await page.goto(GRANJA);
  await button("Começar de novo").click();
  await paper(GRANJA, "100");
  await button("Veio outra coisa").click();
  await button(/^Um insumo que já cadastrei/).click();
  await asks("Qual insumo?");
  await button("Cogumelo").click();
  await button("Solto, por quilo").click();
  await asks("Quanto veio de cogumelo?");
  await field("Quanto pesou").fill("1");
  await field("Valor da linha").fill("36");
  await button("Pronto").click();

  await button("Veio outra coisa").click();
  await button(/^Um insumo novo/).click();
  await asks("Que insumo é esse?");
  await field("Nome").fill("Rúcula");
  await button("Continuar").click();
  await button(/^Comida/).click();
  await button("Por peso (g ou kg)").click();
  await button(/^Solto/).click();
  await button("Não, usa tudo").click();
  await button("Está certo").click();
  await asks("Quanto veio de rúcula?");
  await field("Quanto pesou").fill("500");
  await page.getByText("g", { exact: true }).click();
  await field("Valor da linha").fill("14");
  await has("Entendi: R$ 28,00 cada quilo.");
  await button("Pronto").click();
  await came("Banana", "10", "50");
  await check();
  await expectMessage(page, "Falta o peso de 1 unidade.");
  await has("Tudo certo. Somou R$ 100,00, igual à nota.");
  await button("Salvar nota").click();
  await expectMessage(page, "Nota salva.");

  // No weight, no price; with the answer the price shows up.
  await page.goto(BANANA);
  await has("mas sem preço. Falta o peso de 1 unidade.");
  await link("Responder").click();
  await field("Peso ou volume de 1 unidade").fill("100");
  await button("Continuar").click();
  await expectMessage(page, "R$ 0,50 por unidade");
});

test("N-09. No internet, and an answer lost on the way: nothing is lost or repeated", async () => {
  await paper(GRANJA, "280", "900");
  await came("Ovo, caixa", "1", "280");
  await check();
  await expect(button("Salvar nota")).toBeEnabled();
  await page.route("**/*", (route) =>
    route.request().method() === "POST" ? route.abort() : route.fallback(),
  );
  await button("Salvar nota").click();
  await expectMessage(
    page,
    "Sem internet. A nota continua neste celular. Toque em salvar de novo quando ela voltar.",
  );
  expect(stored("number = '900'")).toEqual([]);

  // It gets there, and the phone never knows.
  await page.unroute("**/*");
  let lost = false;
  await page.route("**/*", async (route) => {
    if (lost || route.request().method() !== "POST") return route.fallback();
    lost = true;
    await route.fetch();
    await route.abort();
  });
  await button("Salvar nota").click();
  await expect
    .poll(() => stored("number = '900'"))
    .toEqual(["checked|280.00|0.00|1"]);
  await expect(button("Salvar nota")).toBeEnabled();
  await page.unroute("**/*");
  await button("Salvar nota").click();
  await expectMessage(page, "Nota salva.");
  expect(stored("number = '900'")).toEqual(["checked|280.00|0.00|1"]);
});

test("N-10. Correcting, two people at once, cancelling and bringing back", async () => {
  await page.goto(PURCHASES);
  await invoices()
    .getByRole("link", { name: /^Granja Exemplo.*280,00/ })
    .first()
    .click();
  await has("Nota 900");
  const address = page.url();
  await link("Corrigir nota").click();
  await asks("O que veio?");
  await button(/^Ovo, caixa/).click();
  await button("Teve desconto nesta linha").click();
  await field("Desconto da linha").fill("10");
  await has("Fica R$ 270,00.");
  await button("Pronto").click();
  await button(/^Data, total e número/).click();
  await field("Total da nota").fill("270");
  await button("Continuar").click();
  await check();
  await has("Somou R$ 270,00, igual à nota.");

  // Someone else changes it first.
  query(`update public.purchases set repeat_confirmed = true
    where company_id = '${N}' and number = '900'`);
  await button("Salvar nota").click();
  await expectMessage(
    page,
    "Alguém mudou essa nota antes de você. Veja como ficou. A sua correção não foi salva.",
  );
  await link("Abrir a nota").click();
  await has("Nota 900");
  expect(stored("number = '900'")).toEqual(["checked|280.00|0.00|1"]);

  await button("Cancelar nota").click();
  await expectMessage(page, "Nota cancelada. O preço dela não vale mais.");
  await asks("Compras");
  await undo();
  await expectMessage(page, "A nota voltou.");
  await page.goto(address);
  await button("Cancelar nota").click();
  await expectMessage(page, "Nota cancelada. O preço dela não vale mais.");

  // Its number was used again meanwhile.
  await paper(GRANJA, "280", "900");
  await came("Ovo, caixa", "1", "280");
  await check();
  await button("Salvar nota").click();
  await expectMessage(page, "Nota salva.");
  await link("Ver canceladas").click();
  await asks("Notas canceladas");
  await page.goto(address);
  await button("Trazer de volta").click();
  await expectMessage(
    page,
    "Já existe outra nota 900 desse fornecedor. Cancele essa outra antes de trazer esta de volta.",
  );
  query(`update public.purchases set number = '901'
    where company_id = '${N}' and number = '900' and cancelled_at is null`);
  await button("Trazer de volta").click();
  await expectMessage(page, "A nota voltou.");
  await expect(link("Corrigir nota")).toBeVisible();
});

test("N-11. A package corrected later changes a saved line only when someone says so", async () => {
  query(
    `update public.item_packages set quantity = 10 where id = '${row("912")}'`,
  );
  await page.goto(EGGS);
  await expectMessage(
    page,
    "A embalagem mudou depois dessa compra. Abra a nota para ver.",
  );
  await page.goto(PURCHASES);
  await invoices()
    .getByRole("link", { name: /^Atacado Exemplo.*650,00/ })
    .click();
  await has(
    "Foi salva como 720 unidades. Com a embalagem de hoje seriam 600 unidades.",
  );
  await button("Usar 600 unidades nesta linha").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Usar 600 unidades" }).click();
  await expectMessage(page, "Linha atualizada.");
  await expect(page.getByText(/Com a embalagem de hoje/)).toHaveCount(0);
});

test("N-11b. The list shows 30 invoices at a time", async () => {
  query(`insert into public.purchases (company_id, supplier_id, invoice_date, total)
    select '${N}', '${row("922")}', date '2025-01-01' + n, 100 + n
    from generate_series(1, 30) as n`);
  await page.goto(PURCHASES);
  await expect(invoices()).toHaveCount(30);
  await link("Ver mais antigas").click();
  await expect(invoices().last()).toContainText("02/01/2025 · R$ 101,00");
  await expect(link("Ver mais antigas")).toHaveCount(0);
  await link("Ver mais novas").click();
  await expect(invoices()).toHaveCount(30);
});

test("N-12. Manager and chef have no screen, and their requests write nothing", async ({
  baseURL,
}) => {
  // Each action as the owner's phone sends it.
  await page.goto(ATACADO);
  await field("Total da nota").fill("36");
  const lookUp = await capture(page, () => button("Continuar").click());
  await came("Cogumelo", "1", "36");
  await check();
  await expect(button("Salvar nota")).toBeEnabled();
  const save = await capture(page, () => button("Salvar nota").click());
  await expectMessage(page, "Nota salva.");
  const cancel = await capture(page, undo);
  await expectMessage(page, "Nota cancelada. O preço dela não vale mais.");
  const restore = await capture(page, undo);
  await expectMessage(page, "A nota voltou.");
  query(
    `update public.item_packages set quantity = 12 where id = '${row("912")}'`,
  );
  await invoices()
    .getByRole("link", { name: /^Atacado Exemplo.*650,00/ })
    .click();
  await button("Usar 720 unidades nesta linha").click();
  const recalculate = await capture(page, () =>
    page
      .getByRole("dialog")
      .getByRole("button", { name: "Usar 720 unidades" })
      .click(),
  );
  await expectMessage(page, "Linha atualizada.");
  const invoice = new URL(page.url()).pathname;
  const actions: Captured[] = [lookUp, save, cancel, restore, recalculate];

  const all = () =>
    query(`select id, version, cancelled_at from public.purchases
      where company_id = '${N}' order by id`);
  const before = all();
  const screens = [
    PURCHASES,
    `${PURCHASES}/canceladas`,
    `${PURCHASES}/lancar`,
    ATACADO,
    `${ATACADO}/colocar`,
    `${ATACADO}/insumo-novo`,
    invoice,
  ];
  for (const role of ["manager", "chef"]) {
    query(`update public.memberships set role = '${role}' where company_id = '${N}'
      and user_id = (select id from auth.users where email = 'e2e-n-equipe@restaurante-x.test')`);
    for (const screen of screens) {
      await team.page.goto(screen);
      await expectMessage(team.page, WRONG_ROLE);
      await expect(team.page.getByText("Atacado Exemplo")).toHaveCount(0);
    }
    await team.page.goto(HOME);
    await asksOn(team.page, "Início");
    await expect(team.page.getByText("Lançar nota")).toHaveCount(0);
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

  await page.goto(HOME);
  await tabBar(page).getByRole("link", { name: "Compras" }).click();
  await asks("Compras");
});

const asksOn = (other: Page, title: string) =>
  expect(
    other.getByRole("heading", { level: 1, name: title, exact: true }),
  ).toBeVisible();

// The day the goods arrived (#113): the day of São Paulo, as YYYY-MM-DD.
const dayThere = (offset = 0) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(
    new Date(Date.now() + offset * 86_400_000),
  );
const shortDay = (day: string) => day.slice(8) + "/" + day.slice(5, 7);
const arrivalOf = () =>
  query(`select coalesce(arrival_date::text, 'empty') from public.purchases
    where company_id = '${N}' and total = 281 and cancelled_at is null`);

test("N-13. Arrived on another day: one tap more, said in the list, and the same day is empty again", async () => {
  const today = dayThere();
  await page.goto(GRANJA);
  await asks("O que está escrito na nota?");
  await page.getByRole("radio", { name: "Ontem" }).check();
  await has("Chegou no mesmo dia da nota.");
  await button("Chegou em outro dia").click();
  await field("Dia em que a mercadoria chegou").fill(dayThere(1));
  await field("Total da nota").fill("281");
  await button("Continuar").click();
  await has("Esse dia ainda não chegou. Confira quando a mercadoria chegou.");
  await field("Dia em que a mercadoria chegou").fill(today);
  await button("Continuar").click();
  await came("Ovo, caixa", "1", "281");
  await expect(button(/^Data, total e número/)).toContainText(
    `chegou em ${shortDay(today)}`,
  );
  await check();
  await button("Salvar nota").click();
  await expectMessage(page, "Nota salva.");
  expect(arrivalOf()).toEqual([today]);

  await asks("Compras");
  const saved = invoices().getByRole("link", {
    name: new RegExp(`^Granja Exemplo.*chegou em ${shortDay(today)}`),
  });
  await saved.click();
  await has(`Chegou em ${today.split("-").reverse().join("/")}`);
  const address = page.url();

  await link("Corrigir nota").click();
  await asks("O que veio?");
  await button(/^Data, total e número/).click();
  await expect(field("Dia em que a mercadoria chegou")).toHaveValue(today);
  await button("Chegou no mesmo dia da nota").click();
  await button("Continuar").click();
  await check();
  await button("Salvar nota").click();
  await expectMessage(page, "Nota corrigida.");
  expect(arrivalOf()).toEqual(["empty"]);

  await page.goto(address);
  await button("Cancelar nota").click();
  await expectMessage(page, "Nota cancelada. O preço dela não vale mais.");
});
