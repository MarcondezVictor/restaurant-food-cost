// Ingredient list and setup wizard (#53), end to end: a nested package with
// its taps counted, "Não sei" and the mark in the list, a draft that survives
// closing the page, saving without internet, an answer of the server lost on
// the way, "Corrigir", a repeated name, archive with undo, and the roles that
// may not write. Self-contained: its own company (Restaurant V) and e2e-i-
// accounts. Selectors by role, label and visible text; no fixed waits.
import {
  expect,
  test,
  type APIRequestContext,
  type BrowserContext,
  type Locator,
  type Page,
} from "@playwright/test";
import { query, runFixture } from "./db.ts";
import {
  expectMessage,
  expectNoSideScroll,
  header,
  newPhone,
  note,
  signIn,
  tabBar,
} from "./phone.ts";
import { capture, field, replay } from "./replay.ts";

test.describe.configure({ mode: "serial" });

const V = "e2e00000-0000-0000-0000-000000000005";
const LIST = `/empresa/${V}/insumos`;
const NEW = `${LIST}/novo`;

const PEOPLE = {
  dono: "e2e-i-dono@restaurante-x.test",
  gerente: "e2e-i-gerente@restaurante-x.test",
  chef: "e2e-i-chef@restaurante-x.test",
} as const;
type Person = keyof typeof PEOPLE;

const WRONG_ROLE = "Only the owner and admins can open this. Ask the owner.";
const OFFLINE =
  "Sem internet. Suas respostas estão guardadas neste celular. Toque em “Está certo” de novo quando ela voltar.";

const phones = {} as Record<
  Person,
  { context: BrowserContext; page: Page; api: APIRequestContext }
>;

test.beforeAll(async ({ browser }) => {
  for (const person of Object.keys(PEOPLE) as Person[]) {
    const { context, page } = await newPhone(browser);
    phones[person] = { context, page, api: context.request };
  }
});

test.afterAll(async () => {
  for (const phone of Object.values(phones)) await phone.context.close();
});

// --- helpers ----------------------------------------------------------------

let taps = 0;

async function tap(target: Locator) {
  taps += 1;
  await target.click();
}

const option = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

const pick = (page: Page, name: string) => tap(option(page, name));

const asks = (page: Page, question: string) =>
  expect(
    page.getByRole("heading", { level: 1, name: question, exact: true }),
  ).toBeVisible();

async function type(page: Page, label: string, text: string) {
  await page.getByLabel(label, { exact: true }).fill(text);
  await pick(page, "Continuar");
}

const inList = (page: Page, name: string) =>
  page
    .getByRole("list", { name: "Insumos" })
    .getByRole("listitem")
    .filter({ has: page.getByText(name, { exact: true }) });

const groupOf = (name: string) =>
  query(
    `select item_group from public.items where company_id = '${V}' and name = '${name}'`,
  );

// "active|base unit|loss|loss status|packages|count package" per stored item.
function stored(name: string): string[] {
  return query(`
    select concat_ws('|',
      case when i.archived_at is null then 'active' else 'archived' end,
      i.base_unit, coalesce(i.loss_percent::float::text, '-'), i.loss_status,
      (select count(*) from public.item_packages p where p.item_id = i.id),
      coalesce((select p.name from public.item_packages p
                where p.id = i.count_package_id), '-'))
    from public.items i
    where i.company_id = '${V}' and i.name = '${name}'
    order by i.created_at;`);
}

const FOOD = "Comida carne, arroz, tempero";
const BEVERAGE = "Bebida refrigerante, cerveja, suco";

// Bought by weight, loose, nothing thrown away: the shortest item.
async function answerLoose(page: Page, name: string) {
  await type(page, "Nome", name);
  await pick(page, FOOD);
  await pick(page, "Por peso (g ou kg)");
  await pick(page, "Solto, sem embalagem");
  await pick(page, "Não, usa tudo");
  await asks(page, `Confira: ${name}`);
}

// --- steps ------------------------------------------------------------------

test("I-01. Everyone signs in; the owner opens an empty list from the tab", async () => {
  for (const person of Object.keys(PEOPLE) as Person[])
    await signIn(phones[person].page, PEOPLE[person]);
  note(`psql: ${runFixture("e2e-items.sql") || "DO"}`);

  const { page } = phones.dono;
  await page.goto("/");
  await tabBar(page).getByRole("link", { name: "Ingredients" }).click();
  await asks(page, "Insumos");
  await expectMessage(
    page,
    "Nenhum insumo ainda. Comece pelos que você mais compra.",
  );
  await expectNoSideScroll(page, "items-empty");
});

test("I-02. A box of eggs, package inside package, with the taps counted", async () => {
  const { page } = phones.dono;
  taps = 0;
  await tap(page.getByRole("link", { name: "Cadastrar insumo" }));
  await asks(page, "Que insumo é esse?");
  await expect(page.getByText("1 de 6", { exact: true })).toBeVisible();
  // The question has the whole screen.
  await expect(tabBar(page)).toBeHidden();
  await type(page, "Nome", "  Ovo   branco ");
  await asks(page, "É comida ou bebida?");
  await expect(page.getByText("1 de 6", { exact: true })).toBeVisible();
  await expectNoSideScroll(page, "items-group");
  await pick(page, FOOD);
  await asks(page, "Como você usa?");
  await pick(page, "Por unidade");
  await asks(page, "Quanto pesa uma unidade?");
  await pick(page, "Não sei");
  await asks(page, "Como ele chega?");
  await expectNoSideScroll(page, "items-arrives");
  await pick(page, "Caixa");
  await asks(page, "O que vem dentro de 1 caixa?");
  // A package already in this item is not offered again.
  await expect(option(page, "Caixa")).toHaveCount(0);
  await pick(page, "Bandeja");
  await asks(page, "Quantas bandejas vêm em 1 caixa?");
  await type(page, "Quantidade", "12");
  await asks(page, "O que vem dentro de 1 bandeja?");
  await pick(page, "O produto direto");
  await asks(page, "Quantas unidades vêm em 1 bandeja?");
  await type(page, "Quantidade", "30");
  await asks(page, "Na contagem do estoque, você conta em quê?");
  await pick(page, "Bandeja");
  await asks(page, "Antes de usar, vai alguma parte para o lixo?");
  await pick(page, "Não, usa tudo");
  await asks(page, "Confira: Ovo branco");
  await expect(
    page.getByText("1 caixa = 12 bandejas = 360 unidades."),
  ).toBeVisible();
  await expectNoSideScroll(page, "items-check");
  await pick(page, "Está certo");
  await expectMessage(page, "“Ovo branco” cadastrado.");
  note(`egg box with two levels: ${taps} taps and 3 typed answers`);
  expect(taps).toBe(13);
  expect(stored("Ovo branco")).toEqual(["active|un|0|informed|2|Bandeja"]);
  expect(groupOf("Ovo branco")).toEqual(["food"]);

  await page.getByRole("link", { name: "Ver a lista" }).click();
  await expect(
    inList(page, "Ovo branco").getByText("Conta em bandeja"),
  ).toBeVisible();
  // The weight of one egg is optional: nothing is marked as missing.
  await expect(
    inList(page, "Ovo branco").getByText(/Falta|Missing/),
  ).toHaveCount(0);
});

test("I-03. Não sei: saved empty, as missing, and marked in the list", async () => {
  const { page } = phones.dono;
  await page.goto(NEW);
  await type(page, "Nome", "Alface");
  await pick(page, FOOD);
  await pick(page, "Por peso (g ou kg)");
  await pick(page, "Outra…");
  await type(page, "Nome da embalagem", "Engradado");
  await pick(page, "O produto direto");
  await asks(page, "Quanto vem em 1 “Engradado”?");
  await expectMessage(
    page,
    "Olhe na embalagem. Se muda toda vez, volte e escolha Solto.",
  );
  await pick(page, "Não sei");
  await pick(page, "Engradado");
  await pick(page, "Sim, mas não sei quanto");
  await asks(page, "Confira: Alface");
  await pick(page, "Está certo");
  await expectMessage(page, "“Alface” cadastrado.");
  expect(stored("Alface")).toEqual(["active|g|-|missing|1|Engradado"]);

  await page.getByRole("link", { name: "Ver a lista" }).click();
  const item = inList(page, "Alface");
  // One mark per item; it opens the first question with no answer.
  await expect(
    item.getByRole("link", { name: "Missing quanto vem em 1 “Engradado”" }),
  ).toBeVisible();
  await expectNoSideScroll(page, "items-list");

  await page.getByLabel("Procurar pelo nome").fill("ALFÁCE");
  await expect(inList(page, "Ovo branco")).toHaveCount(0);
  await expect(item).toBeVisible();
});

test("I-04. The answers survive closing the page, and back goes to the question before", async () => {
  const { context } = phones.dono;
  const first = await context.newPage();
  await first.goto(NEW);
  await type(first, "Nome", "Queijo");
  await pick(first, FOOD);
  await pick(first, "Por peso (g ou kg)");
  await pick(first, "Pacote");
  await asks(first, "O que vem dentro de 1 pacote?");
  await first.goBack();
  await asks(first, "Como ele chega?");
  await expect(option(first, "Pacote")).toHaveAttribute("aria-pressed", "true");
  await first.close();

  const { page } = phones.dono;
  await page.goto(NEW);
  await expectMessage(page, "Continuando o cadastro de “Queijo”.");
  await asks(page, "O que vem dentro de 1 pacote?");

  // Starting again can be undone.
  await pick(page, "Começar de novo");
  await asks(page, "Que insumo é esse?");
  await expect(page.getByLabel("Nome", { exact: true })).toHaveValue("");
  await pick(page, "Undo");
  await asks(page, "O que vem dentro de 1 pacote?");

  // What the app understood shows up under the number.
  await pick(page, "O produto direto");
  await page.getByRole("radio", { name: "g", exact: true }).check();
  await page.getByLabel("Quantidade", { exact: true }).fill("1.500");
  await expect(page.getByText("1.500 g", { exact: false })).toBeVisible();
  await pick(page, "Continuar");
  await pick(page, "Pacote");
  await pick(page, "Vou pesar antes e depois");
  await page.getByLabel("Peso inteiro", { exact: true }).fill("2");
  await type(page, "Peso limpo", "1,9");
  await expectMessage(page, "5% vai para o lixo.");
});

test("I-05. Corrigir changes one answer and keeps the others", async () => {
  const { page } = phones.dono;
  await pick(page, "Corrigir");
  await asks(page, "O que você quer corrigir?");
  await expectNoSideScroll(page, "items-correct");
  await page
    .getByRole("button", { name: "Antes de usar, vai alguma parte" })
    .click();
  await pick(page, "Sim, sei a porcentagem");
  await page.getByLabel("Porcentagem (%)", { exact: true }).fill("3");
  await page.getByRole("checkbox", { name: "É um chute" }).check();
  await pick(page, "Continuar");
  await asks(page, "Confira: Queijo");
  await expect(page.getByText("3% vai para o lixo.")).toBeVisible();
  await expect(page.getByText("1 pacote = 1,5 kg.")).toBeVisible();
});

test("I-06. Saving without internet keeps the answers; a second try saves once", async () => {
  const { context, page } = phones.dono;
  await context.setOffline(true);
  await pick(page, "Está certo");
  await expectMessage(page, OFFLINE);
  expect(stored("Queijo")).toEqual([]);
  await context.setOffline(false);
  await pick(page, "Está certo");
  await expectMessage(page, "“Queijo” cadastrado.");
  expect(stored("Queijo")).toEqual(["active|g|3|simulated|1|Pacote"]);
});

test("I-07. Saved but the answer was lost: new answers are not taken as saved", async () => {
  const { page } = phones.dono;
  await pick(page, "Cadastrar outro");
  await answerLoose(page, "Cebola");

  // The server gets the request and saves; the phone never hears back.
  await page.route(`**${NEW}*`, async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    await route.fetch();
    await route.abort();
  });
  await pick(page, "Está certo");
  await expectMessage(page, OFFLINE);
  expect(stored("Cebola")).toEqual(["active|g|0|informed|0|-"]);
  await page.unroute(`**${NEW}*`);

  await pick(page, "Corrigir");
  await page
    .getByRole("button", { name: "Antes de usar, vai alguma parte" })
    .click();
  await pick(page, "Sim, sei a porcentagem");
  await type(page, "Porcentagem (%)", "10");
  await pick(page, "Está certo");
  await asks(page, "Esse já estava salvo");
  await expectMessage(
    page,
    "“Cebola” já tinha sido salvo com as respostas de antes. A correção não entrou.",
  );
  await expectMessage(page, "Usa tudo, nada vai para o lixo.");
  await expect(page.getByText("“Cebola” cadastrado.")).toHaveCount(0);
  await expectNoSideScroll(page, "items-already-saved");
  expect(stored("Cebola")).toEqual(["active|g|0|informed|0|-"]);
});

test("I-08. A repeated name is said at the first question", async () => {
  const { page } = phones.dono;
  await pick(page, "Cadastrar outro");
  await type(page, "Nome", " ovo  BRANCO ");
  await expectMessage(
    page,
    "Você já tem “Ovo branco” na lista. Use outro nome, por exemplo com a marca ou o tipo.",
  );
  await asks(page, "Que insumo é esse?");
});

test("I-09. Archive in one tap, undo, and undo with the name taken", async () => {
  const { page } = phones.dono;
  await header(page).getByRole("link", { name: "Insumos" }).click();
  await inList(page, "Cebola").getByRole("link").click();
  await asks(page, "Cebola");
  const archive = option(page, "Arquivar insumo");
  await archive.click();
  await expectMessage(page, "“Cebola” arquivado.");
  // The item stays on the screen, as archived, with the undo.
  await expectMessage(
    page,
    "Este insumo está arquivado. Traga de volta para mudar uma resposta.",
  );
  await pick(page, "Undo");
  await expect(archive).toBeVisible();
  expect(stored("Cebola")).toEqual(["active|g|0|informed|0|-"]);

  await archive.click();
  await expectMessage(page, "“Cebola” arquivado.");
  // Meanwhile someone else registers the same name.
  query(`insert into public.items
      (company_id, name, kind, item_group, base_unit, loss_percent, loss_status)
    values ('${V}', 'Cebola', 'purchased', 'food', 'g', 0, 'informed');`);
  await pick(page, "Undo");
  await expectMessage(
    page,
    "Já existe outro “Cebola” na lista. Arquive esse outro antes de trazer este de volta.",
  );
  expect(stored("Cebola").sort()).toEqual([
    "active|g|0|informed|0|-",
    "archived|g|0|informed|0|-",
  ]);
});

test("I-10. Manager and chef cannot open the screens or write through the actions", async ({
  request: signedOut,
}) => {
  for (const person of ["gerente", "chef"] as const) {
    const { page } = phones[person];
    for (const path of [LIST, NEW]) {
      await page.goto(path);
      await expectMessage(page, WRONG_ROLE);
      await expect(page.getByText("Ovo branco")).toHaveCount(0);
    }
  }

  const { page, api } = phones.dono;
  await page.goto(NEW);
  await answerLoose(page, "Tomate");
  const save = await capture(page, () => pick(page, "Está certo"));
  await expectMessage(page, "“Tomate” cadastrado.");
  const [tomate] = query(
    `select id from public.items where company_id = '${V}' and name = 'Tomate';`,
  );
  await page.getByRole("link", { name: "Ver a lista" }).click();
  await inList(page, "Tomate").getByRole("link").click();
  const archive = await capture(page, () => pick(page, "Arquivar insumo"));
  await expectMessage(page, "“Tomate” arquivado.");
  const restore = await capture(page, () => pick(page, "Undo"));
  await expectMessage(page, "“Tomate” voltou.");

  const people = [
    { who: "gerente", api: phones.gerente.api },
    { who: "chef", api: phones.chef.api },
    { who: "signed-out", api: signedOut },
  ];
  for (const [at, one] of people.entries()) {
    const refused = (answer: { text: string; redirect: string }) =>
      one.who === "signed-out"
        ? expect(answer.redirect).toMatch(/^\/entrar/)
        : expect(answer.text).toContain(WRONG_ROLE);
    refused(
      await replay(one.api, save, [
        [
          field("id", tomate),
          field("id", `e2e00000-0000-4000-8000-00000000000${at}`),
        ],
        [field("name", "Tomate"), field("name", `Tomate ${one.who}`)],
      ]),
    );
    expect(stored(`Tomate ${one.who}`), one.who).toEqual([]);
    refused(await replay(one.api, archive, []));
    expect(stored("Tomate")[0], one.who).toMatch(/^active/);
    note(`${one.who}: save and archive refused`);
  }

  // The same request works for the owner, so the refusals above are about
  // the role. Then only the undo is left to refuse.
  expect((await replay(api, archive, [])).text).toContain("arquivado");
  for (const one of people) {
    await replay(one.api, restore, []);
    expect(stored("Tomate")[0], one.who).toMatch(/^archived/);
  }
});

test("I-11. The second tap of a double tap does not answer the next question", async () => {
  const { page } = phones.dono;
  await page.goto(NEW);
  await type(page, "Nome", "Suco");
  await pick(page, BEVERAGE);
  await pick(page, "Por volume (ml ou L)");
  await expectMessage(
    page,
    "O peso muda toda vez, como cacho, peça ou caixa de carne? Escolha Solto.",
  );
  await pick(page, "Caixa");
  // On a short screen "Garrafa" sits where "Não sei" will be.
  const full = page.viewportSize()!;
  await page.setViewportSize({ ...full, height: 570 });
  // The delay counts twice between the two clicks: 60, 120 and 200 ms.
  for (const delay of [30, 60, 100]) {
    await asks(page, "O que vem dentro de 1 caixa?");
    const tapped = (await option(page, "Garrafa").boundingBox())!;
    await option(page, "Garrafa").click({ clickCount: 2, delay });
    // Enabled again: the wait is over and the second tap changed nothing.
    await expect(option(page, "Não sei")).toBeEnabled();
    await asks(page, "Quantas garrafas vêm em 1 caixa?");
    // The test means something only while the tap lands on "Não sei".
    const unknown = (await option(page, "Não sei").boundingBox())!;
    const y = tapped.y + tapped.height / 2;
    expect(y).toBeGreaterThan(unknown.y);
    expect(y).toBeLessThan(unknown.y + unknown.height);
    await pick(page, "Voltar");
  }
  await page.setViewportSize(full);
  await page.goto(NEW);
  await pick(page, "Começar de novo");
  await asks(page, "Que insumo é esse?");
});

test("I-12. Weighing: the first weight survives closing the page, and dots are read together", async () => {
  const { page } = phones.dono;
  await answerLoose(page, "Carne");
  await pick(page, "Corrigir");
  await page
    .getByRole("button", { name: "Antes de usar, vai alguma parte" })
    .click();
  await pick(page, "Vou pesar antes e depois");
  await page.getByLabel("Peso inteiro", { exact: true }).fill("1.500");
  await page.goto(NEW);
  await asks(page, "Pese antes e depois de limpar.");
  await expect(page.getByLabel("Peso inteiro", { exact: true })).toHaveValue(
    "1.500",
  );
  await page.getByLabel("Peso limpo", { exact: true }).fill("0.900");
  await expectMessage(page, "Entendi: 1,5");
  await expectMessage(page, "Entendi: 0,9");
  await expectNoSideScroll(page, "items-weigh");
  await pick(page, "Continuar");
  await expectMessage(page, "40% vai para o lixo.");

  // Made in house is another question about loss: only that one is asked.
  await pick(page, "Corrigir");
  await page.getByRole("button", { name: "Que insumo é esse?" }).click();
  await page.getByRole("radio", { name: "Feito na casa" }).check();
  await pick(page, "Continuar");
  await asks(page, "Depois de pronto, vai alguma parte para o lixo?");
  await pick(page, "Não, usa tudo");
  await asks(page, "Confira: Carne");
});

test("I-13. Sold as it arrives: no weight and no loss asked, and changing it leaves nothing behind", async () => {
  const { page } = phones.dono;
  const RESALE = "Vendo do jeito que chega lata, garrafa";
  await page.goto(NEW);
  await pick(page, "Começar de novo");
  // What is made in the house is not resold.
  await page.getByLabel("Nome", { exact: true }).fill("Refrigerante");
  await page.getByRole("radio", { name: "Feito na casa" }).check();
  await pick(page, "Continuar");
  await pick(page, BEVERAGE);
  await asks(page, "Como você usa?");
  await expect(option(page, "Por unidade")).toBeVisible();
  await expect(option(page, RESALE)).toHaveCount(0);
  await header(page).getByRole("button", { name: "Voltar" }).click();
  await asks(page, "É comida ou bebida?");
  await header(page).getByRole("button", { name: "Voltar" }).click();
  await page.getByRole("radio", { name: "Comprado" }).check();
  await pick(page, "Continuar");

  // By the unit with a weight, then back and changed.
  await pick(page, "Por unidade");
  await type(page, "Peso ou volume de 1 unidade", "350");
  await asks(page, "Como ele chega?");
  await header(page).getByRole("button", { name: "Voltar" }).click();
  await asks(page, "Quanto pesa uma unidade?");
  await header(page).getByRole("button", { name: "Voltar" }).click();
  await pick(page, RESALE);
  await asks(page, "Como ele chega?");
  await pick(page, "Fardo");
  await pick(page, "O produto direto");
  await type(page, "Quantidade", "12");
  await pick(page, "Unidade");
  await asks(page, "Confira: Refrigerante");
  await expect(page.getByText("1 fardo = 12 unidades.")).toBeVisible();
  await expect(page.getByText("É bebida.")).toBeVisible();

  // "Corrigir" has no weight and no loss.
  await pick(page, "Corrigir");
  const answers = page.getByRole("list", { name: "Respostas" });
  await expect(answers).toContainText("Vendo do jeito que chega");
  await expect(answers).not.toContainText("Quanto pesa uma unidade?");
  await expect(answers).not.toContainText("lixo");
  await header(page).getByRole("button", { name: "Voltar" }).click();
  await pick(page, "Está certo");
  await expectMessage(page, "“Refrigerante” cadastrado.");
  expect(stored("Refrigerante")).toEqual(["active|un|0|informed|1|-"]);
  expect(groupOf("Refrigerante")).toEqual(["beverage"]);
  expect(
    query(
      `select coalesce(unit_size::text, '-'), unit_size_status from public.items where company_id = '${V}' and name = 'Refrigerante'`,
    ),
  ).toEqual(["-|missing"]);

  await page.getByRole("link", { name: "Ver a lista" }).click();
  await expect(
    inList(page, "Refrigerante").getByText(/Falta|Missing/),
  ).toHaveCount(0);
  await inList(page, "Refrigerante").getByRole("link").click();
  await asks(page, "Refrigerante");
  await expect(
    option(page, "Peso de 1 unidade Só precisa se você compra por quilo"),
  ).toBeVisible();
  await expectNoSideScroll(page, "resale item");
});
