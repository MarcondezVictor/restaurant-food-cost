// House preparations (#90), end to end: a mixture and a portioned piece with
// the taps counted, what is missing and where it is answered, the undo of the
// piece, loops, two people on the same recipe, no internet, and the role that
// may not write. Self-contained: its own company (Restaurant P) and e2e-r-
// accounts. Selectors by role, label and visible text; no fixed waits.
import {
  expect,
  test,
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

const P = "e2e00000-0000-0000-0000-000000000011";
const LIST = `/empresa/${P}/insumos`;
const item = (end: string) => `e2e00000-0000-4000-8000-00000000${end}`;
const SAUCE = item("1107");
const CHEESE_SAUCE = item("1108");
const PORTION = item("1109");
const FISH_STEAK = item("1111");
const ONION = item("1105");
const MEAT = item("1104");
const FLOUR = item("1103");
const POT = item("1116");

const PEOPLE = {
  dono: "e2e-r-dono@restaurante-x.test",
  admin: "e2e-r-admin@restaurante-x.test",
  chef: "e2e-r-chef@restaurante-x.test",
} as const;
type Person = keyof typeof PEOPLE;

const WRONG_ROLE = "Only the owner and admins can open this. Ask the owner.";
const UNDONE = "Desfeito. A receita de antes voltou.";

const phones = {} as Record<Person, { context: BrowserContext; page: Page }>;

test.beforeAll(async ({ browser }) => {
  for (const person of Object.keys(PEOPLE) as Person[])
    phones[person] = await newPhone(browser);
});

test.afterAll(async () => {
  for (const phone of Object.values(phones)) await phone.context.close();
});

// --- helpers ----------------------------------------------------------------

let taps = 0;
let numbers = 0;

async function tap(target: Locator) {
  taps += 1;
  await target.click();
}

const pick = (page: Page, name: string | RegExp) =>
  tap(
    page
      .getByRole("main")
      .getByRole("button", { name, exact: typeof name === "string" }),
  );

const asks = (page: Page, question: string) =>
  expect(
    page.getByRole("heading", { level: 1, name: question, exact: true }),
  ).toBeVisible();

// A question has nothing to do with the toast of the answer before it.
const undoButton = (page: Page) =>
  page.getByRole("button", { name: "Undo", exact: true });

async function type(page: Page, label: string, text: string, unit?: string) {
  await page.getByLabel(label, { exact: true }).fill(text);
  numbers += 1;
  if (unit) await tap(page.getByRole("radio", { name: unit, exact: true }));
}

// From the list of ingredients: which one, how much, and back to the list.
async function add(page: Page, name: string, text: string, unit?: string) {
  await pick(page, new RegExp(`^${name}`));
  await asks(page, `Quanto vai de “${name}”?`);
  await type(page, "Quantidade", text, unit);
  await pick(page, "Salvar");
  await expectMessage(page, `“${name}” entrou na receita.`);
}

const has = (page: Page, text: string) =>
  expect(page.getByRole("main").getByText(text, { exact: true })).toBeVisible();

const open = async (page: Page, itemId: string, name: string) => {
  await page.goto(`${LIST}/${itemId}`);
  await asks(page, name);
};

// The rows of "O que falta", which lead to the answer.
const gaps = (page: Page) =>
  page.getByRole("list", { name: "O que falta" }).getByRole("link");

// "yield|package|status", and one row for each ingredient still in it.
const recipeRow = (itemId: string) =>
  query(`
    select concat_ws('|', coalesce(yield_quantity::float::text, '-'),
      coalesce((select p.name from public.item_packages p where p.id = r.yield_package_id), '-'),
      yield_status)
    from public.recipes r where item_id = '${itemId}';`);
const lineRows = (itemId: string) =>
  query(`
    select concat_ws('|', i.name, coalesce(l.quantity::float::text, '-'), l.quantity_status,
      case when l.before_cleaning then 'before' else 'after' end,
      case when l.is_piece then 'piece' else '-' end)
    from public.recipe_lines l
    join public.recipes r on r.id = l.recipe_id
    join public.items i on i.id = l.item_id
    where r.item_id = '${itemId}' and l.removed_at is null order by l.position;`);

// --- steps ------------------------------------------------------------------

test("P-01. A mixture of three ingredients, from the home: the taps, the cost and what is stored", async () => {
  for (const person of Object.keys(PEOPLE) as Person[])
    await signIn(phones[person].page, PEOPLE[person]);
  note(`psql: ${runFixture("e2e-recipes.sql") || "DO"}`);

  const { page } = phones.dono;
  await page.goto(`/empresa/${P}`);
  taps = 0;
  numbers = 0;
  // 4 preparations with no recipe, and the onion.
  await expect(page.getByText("Complete 5 ingredients")).toBeVisible();
  await tap(tabBar(page).getByRole("link", { name: "Ingredients" }));
  await expect(
    page.getByRole("link", { name: "Missing a receita, Molho branco" }),
  ).toHaveAttribute("href", `${LIST}/${SAUCE}/receita`);
  await tap(page.getByRole("link", { name: /^Molho branco/ }));
  await has(page, "Sem custo ainda. Diga como é feito, e o app calcula.");
  await expectNoSideScroll(page, "preparation with no recipe");
  await tap(page.getByRole("link", { name: "Montar a receita" }));
  await asks(page, "Como é feito?");
  await pick(page, /^Misturo ingredientes/);
  await asks(page, "O que vai em “Molho branco”?");
  await has(page, "Água não precisa.");
  // Nothing in it yet, so nothing to finish. And it cannot go into itself.
  await expect(page.getByRole("button", { name: "Já pus tudo" })).toHaveCount(
    0,
  );
  await expect(page.getByRole("button", { name: "Molho branco" })).toHaveCount(
    0,
  );
  await add(page, "Leite", "8", "L");
  await add(page, "Manteiga", "600");
  await add(page, "Farinha", "600");
  await expectNoSideScroll(page, "ingredients");
  await pick(page, "Já pus tudo");
  await asks(page, "Quanto rende?");
  await type(page, "Quanto rende", "7.2");
  await has(page, "Read as 7.2 kg = 7,200 g");
  await pick(page, "Salvar");
  await asks(page, "Molho branco");
  note(`a mixture of 3: ${taps} taps and ${numbers} numbers`);
  // 12, and one more for the milk, said in L.
  expect(taps).toBe(13);
  expect(numbers).toBe(4);

  await has(page, "R$ 9.00 por quilo");
  await has(page, "Entered");
  await has(page, "A receita inteira custa R$ 64.80 e rende 7.2 kg.");
  const lines = page
    .getByRole("list", { name: "O que vai na receita" })
    .getByRole("listitem");
  await expect(lines).toHaveText([
    /Leite.*8 L.*R\$.36\.00/,
    /Manteiga.*600 g.*R\$.25\.20/,
    /Farinha.*600 g.*R\$.3\.60/,
  ]);
  await expectNoSideScroll(page, "recipe");
  expect(recipeRow(SAUCE)).toEqual(["7200|-|informed"]);
  expect(lineRows(SAUCE)).toEqual([
    "Leite|8000|informed|after|-",
    "Manteiga|600|informed|after|-",
    "Farinha|600|informed|after|-",
  ]);
  // The undo of the last answer came along to this screen.
  await undoButton(page).click();
  await expectMessage(page, UNDONE);
  await expect(gaps(page)).toHaveText([
    "Falta dizer quanto rende. Sem isso não dá para saber o custo.",
  ]);
  await gaps(page).click();
  await type(page, "Quanto rende", "7.2");
  await pick(page, "Salvar");
  await has(page, "R$ 9.00 por quilo");
});

test("P-02. Correcting, taking out and bringing back an ingredient, from the screen of the preparation", async () => {
  const { page } = phones.dono;
  await open(page, SAUCE, "Molho branco");
  await page.getByRole("link", { name: /^Leite/ }).click();
  await asks(page, "Quanto vai de “Leite”?");
  // It opens the way it was said.
  await expect(page.getByLabel("Quantidade", { exact: true })).toHaveValue("8");
  await expect(
    page.getByRole("radio", { name: "L", exact: true }),
  ).toBeChecked();
  // Nothing is lost of the milk, so the cleaning is not asked.
  await expect(page.getByText("Já limpo")).toHaveCount(0);
  await type(page, "Quantidade", "10");
  await page.getByRole("checkbox", { name: "It is a guess" }).check();
  await pick(page, "Salvar");
  await asks(page, "Molho branco");
  await expectMessage(page, "Salvo.");
  await has(page, "Estimado: a quantidade de “Leite” é um chute.");
  await undoButton(page).click();
  await expectMessage(page, UNDONE);
  await has(page, "R$ 9.00 por quilo");

  await page.getByRole("link", { name: /^Manteiga/ }).click();
  await pick(page, "Tirar da receita");
  await expectMessage(page, "“Manteiga” saiu da receita.");
  await expect(page.getByRole("link", { name: /^Manteiga/ })).toHaveCount(0);
  await undoButton(page).click();
  await expectMessage(page, UNDONE);
  await expect(page.getByRole("link", { name: /^Manteiga/ })).toBeVisible();
  expect(lineRows(SAUCE)).toHaveLength(3);

  // Looked for again, it opens what is already there.
  await page.getByRole("link", { name: "Pôr outro ingrediente" }).click();
  await page.getByRole("searchbox").fill("fari");
  await page
    .getByRole("button", { name: "Farinha Já está na receita · 600 g" })
    .click();
  await expect(page.getByLabel("Quantidade", { exact: true })).toHaveValue(
    "600",
  );
  await expectNoSideScroll(page, "quantity");
});

test("P-03. A portioned piece, from the home: 7 taps or less, 2 numbers, and the trimming once", async () => {
  const { page } = phones.dono;
  await page.goto(`/empresa/${P}`);
  taps = 0;
  numbers = 0;
  await tap(tabBar(page).getByRole("link", { name: "Ingredients" }));
  await tap(page.getByRole("link", { name: /^Porção de carne/ }));
  await tap(page.getByRole("link", { name: "Montar a receita" }));
  await pick(page, /^Corto ou porciono uma peça/);
  await asks(page, "Qual peça você corta?");
  // Only what is bought, and no liquid.
  await expect(page.getByRole("button", { name: "Leite" })).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: /^Molho de queijo/ }),
  ).toHaveCount(0);
  await pick(page, "Peça de carne");
  await asks(page, "De quantos quilos de peça saíram quantas porções?");
  await type(page, "Peça, antes de limpar", "10");
  await type(page, "Porções prontas", "32");
  await has(page, "Cada porção leva 312.5 g de peça.");
  await has(
    page,
    "A limpeza já está nesta conta. Não precisa pôr perda na peça por causa dela.",
  );
  await expectNoSideScroll(page, "piece");
  await pick(page, "Salvar");
  await asks(page, "Porção de carne");
  note(`a portioned piece: ${taps} taps and ${numbers} numbers`);
  expect(taps).toBeLessThanOrEqual(7);
  expect(numbers).toBe(2);
  // Not R$ 15.63: the 20% of loss of the piece is already in the 32.
  await has(page, "R$ 12.50 por unidade");
  expect(lineRows(PORTION)).toEqual([
    "Peça de carne|10000|informed|before|piece",
  ]);
  expect(recipeRow(PORTION)).toEqual(["32|-|informed"]);

  // With the weight of one portion, the trimming can be said.
  await page.getByRole("link", { name: "Quanto pesa 1 porção?" }).click();
  await page
    .getByLabel("Weight or volume of 1 unit", { exact: true })
    .fill("250");
  await pick(page, "Continue");
  await has(page, "De 10 kg, 2 kg ficaram na limpeza (20%).");
});

test("P-04. The yield of a piece opens both numbers, and they are corrected and undone together", async () => {
  const { page } = phones.dono;
  await open(page, PORTION, "Porção de carne");
  await page.getByRole("link", { name: "Mudar quanto rende" }).click();
  await asks(page, "De quantos quilos de peça saíram quantas porções?");
  const whole = page.getByLabel("Peça, antes de limpar", { exact: true });
  await expect(whole).toHaveValue("10");
  await expect(page.getByLabel("Porções prontas", { exact: true })).toHaveValue(
    "32",
  );
  await type(page, "Peça, antes de limpar", "5");
  await has(page, "As porções pesam mais que a peça. Confira os dois números.");
  await expect(
    page.getByRole("button", { name: "Salvar assim mesmo" }),
  ).toBeVisible();
  await type(page, "Peça, antes de limpar", "12");
  await type(page, "Porções prontas", "38");
  await pick(page, "Salvar");
  await has(page, "R$ 12.63 por unidade");
  expect(lineRows(PORTION)).toEqual([
    "Peça de carne|12000|informed|before|piece",
  ]);
  await undoButton(page).click();
  await expectMessage(page, UNDONE);
  await has(page, "R$ 12.50 por unidade");
  expect(recipeRow(PORTION)).toEqual(["32|-|informed"]);
});

// The fix of the review of #91. Without the two marks, the piece would come
// back as "after cleaning", and the portion would cost R$ 15.63.
test("P-05. Taking the piece out and undoing brings back the same cost", async () => {
  const { page } = phones.dono;
  await open(page, PORTION, "Porção de carne");
  // Seasoning first: the recipe goes on after the piece is out.
  await page.getByRole("link", { name: "Pôr outro ingrediente" }).click();
  await add(page, "Farinha", "500");
  await pick(page, "Já pus tudo");
  const cost = "R$ 12.59 por unidade";
  await has(page, cost);
  const before = lineRows(PORTION);
  expect(before).toEqual([
    "Peça de carne|10000|informed|before|piece",
    "Farinha|500|informed|after|-",
  ]);

  await page.getByRole("link", { name: /^Peça de carne/ }).click();
  await pick(page, "Tirar da receita");
  await expectMessage(page, "“Peça de carne” saiu da receita.");
  expect(lineRows(PORTION)).toEqual(["Farinha|500|informed|after|-"]);
  await undoButton(page).click();
  await expectMessage(page, UNDONE);
  await has(page, cost);
  expect(lineRows(PORTION)).toEqual(before);
  // It still knows its piece: the yield opens the two numbers.
  await page.getByRole("link", { name: "Mudar quanto rende" }).click();
  await asks(page, "De quantos quilos de peça saíram quantas porções?");

  // Alone and by hand, the last one out leaves nothing, and it comes back too.
  await open(page, PORTION, "Porção de carne");
  for (const name of [/^Farinha/, /^Peça de carne/]) {
    await page.getByRole("link", { name }).click();
    await pick(page, "Tirar da receita");
    await expect(page.getByRole("link", { name })).toHaveCount(0);
  }
  await expect(
    page.getByRole("link", { name: "Montar a receita" }),
  ).toBeVisible();
  await undoButton(page).click();
  await has(page, "R$ 12.50 por unidade");
});

test("P-06. A piece counted by unit asks how many pieces, and can be changed for another one", async () => {
  const { page } = phones.dono;
  await page.goto(`${LIST}/${FISH_STEAK}/receita`);
  await pick(page, /^Corto ou porciono uma peça/);
  await pick(page, "Peixe inteiro");
  await asks(page, "De quantas peças saíram quantas porções?");
  await type(page, "Peças, antes de limpar", "5");
  await type(page, "Porções prontas", "20");
  await has(page, "De cada peça saem 4 porções.");
  await pick(page, "Salvar");
  // 5 × 30.00 ÷ 20
  await has(page, "R$ 7.50 por unidade");

  await page.getByRole("link", { name: /^Peixe inteiro/ }).click();
  await pick(page, "Trocar a peça");
  await pick(page, "Peça de carne");
  // The numbers of the fish are not the ones of the meat.
  await expect(
    page.getByLabel("Peça, antes de limpar", { exact: true }),
  ).toHaveValue("");
  await pick(page, "Salvar");
  await has(page, "Digite o número.");
  await type(page, "Peça, antes de limpar", "0.8");
  await type(page, "Porções prontas", "4");
  await pick(page, "Salvar");
  await has(page, "R$ 8.00 por unidade");
  expect(lineRows(FISH_STEAK)).toEqual([
    "Peça de carne|800|informed|before|piece",
  ]);
});

test("P-07. Closed halfway: what was answered is there, the cost is missing, and each gap leads to its answer", async () => {
  const { page } = phones.dono;
  await page.goto(`${LIST}/${CHEESE_SAUCE}/receita`);
  await pick(page, /^Misturo ingredientes/);
  await add(page, "Queijo", "300");
  // Nobody knows its loss, so it is asked how it is weighed.
  await pick(page, "Cebola");
  await expect(page.getByRole("radio", { name: "Já limpo" })).toBeChecked();
  await type(page, "Quantidade", "100");
  await pick(page, "Salvar");
  await expectMessage(page, "“Cebola” entrou na receita.");
  await pick(page, "Manteiga");
  await pick(page, "Not sure");
  await expectMessage(page, "“Manteiga” entrou na receita.");

  await page.goto("about:blank");
  await page.goto(LIST);
  // Done before: no mark. Only the first gap of each one is in the list.
  await expect(
    page.getByRole("link", { name: /^Missing .*, Molho branco$/ }),
  ).toHaveCount(0);
  await page
    .getByRole("link", { name: "Missing quanto rende, Molho de queijo" })
    .click();
  await asks(page, "Quanto rende?");
  await open(page, CHEESE_SAUCE, "Molho de queijo");
  await has(page, "Ainda não dá para saber o custo.");
  await expect(gaps(page)).toHaveText([
    "Falta saber quanto de “Cebola” vai para o lixo.",
    "Falta dizer quanto vai de “Manteiga”.",
    "Falta o preço de 1 ingrediente: “Queijo”. Ele aparece quando você lançar a nota.",
    "Falta dizer quanto rende. Sem isso não dá para saber o custo.",
  ]);
  await expectNoSideScroll(page, "what is missing");

  await gaps(page).nth(2).click();
  await expect(page).toHaveURL(/\/compras\/lancar$/);
  await open(page, CHEESE_SAUCE, "Molho de queijo");
  await gaps(page).nth(1).click();
  await asks(page, "Quanto vai de “Manteiga”?");
  await type(page, "Quantidade", "50");
  await pick(page, "Salvar");
  await expect(gaps(page)).toHaveCount(3);
  await gaps(page).nth(0).click();
  await asks(page, "Before use, is any part thrown away?");
  await pick(page, "No, all of it is used");
  await expectMessage(page, "Saved.");
  // The onion says where it goes.
  await page
    .getByRole("list", { name: "Entra em" })
    .getByRole("link", { name: "Molho de queijo 100 g" })
    .click();
  await asks(page, "Molho de queijo");
  await expect(gaps(page)).toHaveCount(2);
});

test("P-08. A loop is refused with the names, and nothing is saved", async () => {
  const { page } = phones.dono;
  await page.goto(`${LIST}/${CHEESE_SAUCE}/receita`);
  await add(page, "Molho branco", "2", "kg");
  await page.goto(`${LIST}/${SAUCE}/receita`);
  await pick(page, /^Molho de queijo/);
  // Its loss is leftovers: how it is weighed is not asked.
  await expect(page.getByText("Já limpo")).toHaveCount(0);
  await type(page, "Quantidade", "100");
  await pick(page, "Salvar");
  await has(
    page,
    "“Molho de queijo” já leva “Molho branco”. Um não pode ir dentro do outro.",
  );
  await expect(page.getByLabel("Quantidade", { exact: true })).toHaveValue(
    "100",
  );
  expect(lineRows(SAUCE)).toHaveLength(3);
});

test("P-09. The yield in pots: what the app understood, and a word when the pot changes", async () => {
  const { page } = phones.dono;
  await page.goto(`${LIST}/${SAUCE}/receita?passo=rende&de=insumo`);
  await page.getByRole("radio", { name: "Ladles" }).check();
  await type(page, "Quanto rende", "120");
  await has(page, "Entendi: 120 ladles = 7.2 kg");
  await expectNoSideScroll(page, "yield");
  await page.getByRole("radio", { name: "Tubs" }).check();
  await type(page, "Quanto rende", "2");
  await pick(page, "Salvar");
  await has(page, "A receita inteira custa R$ 64.80 e rende 2 tubs (8 kg).");
  expect(recipeRow(SAUCE)).toEqual(["2|Tub|informed"]);
  await has(
    page,
    "A receita rende nesta embalagem. Se tirar, o rendimento continua valendo.",
  );

  await page.goto(`${LIST}/${SAUCE}?passo=quanto-${POT}`);
  await page.getByLabel("Quantity", { exact: true }).fill("5");
  await page.getByRole("radio", { name: "kg", exact: true }).check();
  await pick(page, "Continue");
  await expectMessage(
    page,
    "Saved. A receita rende 2 tubs: antes 8 kg, agora 10 kg. Confira.",
  );
  await has(page, "R$ 6.48 por quilo");
  await undoButton(page).click();
  await has(page, "R$ 8.10 por quilo");

  // A yield keeps the unit, and the screen says why.
  query(
    `update public.recipes set yield_package_id = null where item_id = '${PORTION}';`,
  );
  await page.goto(`${LIST}/${PORTION}?passo=receita`);
  await expect(page.getByText(/a stock count or a recipe/)).toBeVisible();
  await page.goto(`${LIST}/${FLOUR}?passo=receita`);
  await expect(page.getByText(/a stock count or a recipe/)).toBeVisible();
});

test("P-10. Two people on the same recipe: the second one is told, sees the new one and writes over nothing", async () => {
  const [first, second] = [phones.dono.page, phones.admin.page];
  for (const page of [first, second]) {
    await page.goto(`${LIST}/${SAUCE}/receita`);
    await page.getByRole("button", { name: /^Leite/ }).click();
    await asks(page, "Quanto vai de “Leite”?");
  }
  await type(first, "Quantidade", "9");
  await pick(first, "Salvar");
  await expectMessage(first, "Salvo.");
  await type(second, "Quantidade", "7");
  await pick(second, "Salvar");
  await expectMessage(
    second,
    "Outra pessoa mudou esta receita. Confira e responda de novo.",
  );
  await expect(second.getByRole("button", { name: "Leite 9 L" })).toBeVisible();
  expect(lineRows(SAUCE)[0]).toBe("Leite|9000|informed|after|-");

  // An undo that is already old is refused too.
  await second.getByRole("button", { name: "Leite 9 L" }).click();
  await type(second, "Quantidade", "8.5");
  await pick(second, "Salvar");
  await expectMessage(second, "Salvo.");
  await undoButton(first).click();
  await expectMessage(
    first,
    "Outra pessoa mudou esta receita. Confira e responda de novo.",
  );
  expect(lineRows(SAUCE)[0]).toBe("Leite|8500|informed|after|-");
});

test("P-11. With no internet the answer stays on the screen; saved but with no answer back, a second try saves nothing twice", async () => {
  const { page } = phones.dono;
  await page.goto(`${LIST}/${SAUCE}/receita?passo=quanto-${FLOUR}`);
  await page.getByLabel("Quantidade", { exact: true }).fill("700");
  const isAction = (url: URL) => url.pathname.endsWith("/receita");
  await page.route(isAction, (route) =>
    route.request().method() === "POST" ? route.abort() : route.continue(),
  );
  await pick(page, "Salvar");
  const offline =
    "Sem resposta da internet. Sua resposta continua aqui. Tente de novo quando ela voltar.";
  await has(page, offline);
  await expect(page.getByLabel("Quantidade", { exact: true })).toHaveValue(
    "700",
  );
  expect(lineRows(SAUCE)[2]).toBe("Farinha|600|informed|after|-");

  // It gets there, and the answer is lost on the way back.
  await page.unroute(isAction);
  await page.route(isAction, async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    await route.fetch();
    await route.abort();
  });
  await pick(page, "Salvar");
  await expect
    .poll(() => lineRows(SAUCE)[2])
    .toBe("Farinha|700|informed|after|-");
  await has(page, offline);
  await page.unroute(isAction);
  const version = () =>
    query(`select version from public.recipes where item_id = '${SAUCE}';`);
  const saved = version();
  await pick(page, "Salvar");
  await expectMessage(page, "Salvo.");
  expect(version()).toEqual(saved);
});

test("P-12. A new ingredient from the recipe goes straight to how much of it, and a new preparation to its recipe", async () => {
  const { page } = phones.dono;
  await page.goto(`${LIST}/${CHEESE_SAUCE}/receita`);
  await page.getByRole("searchbox").fill("noz moscada");
  await page.getByRole("link", { name: "Cadastrar “noz moscada”" }).click();
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue(
    "noz moscada",
  );
  const register = async () => {
    await pick(page, /^Food/);
    await pick(page, "By weight (g or kg)");
  };
  await pick(page, "Continue");
  await register();
  await pick(page, "Loose, no package");
  await pick(page, "No, all of it is used");
  await pick(page, "Looks right");
  await asks(page, "Quanto vai de “noz moscada”?");
  await type(page, "Quantidade", "2");
  await pick(page, "Salvar");
  await expectMessage(page, "“noz moscada” entrou na receita.");
  await header(page).getByRole("link", { name: "Molho de queijo" }).click();
  await asks(page, "Molho de queijo");

  await page.goto(`${LIST}/novo`);
  await page.getByLabel("Name", { exact: true }).fill("Arroz cozido");
  await page.getByRole("radio", { name: "Made in-house" }).check();
  await pick(page, "Continue");
  await register();
  await pick(page, "No tub or package");
  await has(
    page,
    "What evaporates on the stove does not count here. Do not count trimming the cut: it goes in the yield.",
  );
  await pick(page, "No, all of it is used");
  await pick(page, "Looks right");
  await page.getByRole("link", { name: "Build the recipe" }).click();
  await asks(page, "Como é feito?");
});

test("P-13. Archived, an ingredient stays in the recipe with its price, and is not offered again", async () => {
  const { page } = phones.dono;
  query(`update public.items set archived_at = now() where id = '${FLOUR}';`);
  await open(page, SAUCE, "Molho branco");
  await has(page, "700 g · Arquivado. Continua na conta com o último preço.");
  await expect(gaps(page)).toHaveCount(0);
  await page.goto(`${LIST}/${CHEESE_SAUCE}/receita`);
  await page.getByRole("searchbox").fill("farinha");
  await has(page, "Nenhum insumo com esse nome.");
  query(`update public.items set archived_at = null where id = '${FLOUR}';`);
});

test("P-14. The chef has no screen, and what the owner sent is refused from their phone", async () => {
  const { page } = phones.chef;
  for (const path of [`${SAUCE}/receita`, `${SAUCE}/receita/insumo-novo`]) {
    await page.goto(`${LIST}/${path}`);
    await expect(page.getByText(WRONG_ROLE)).toBeVisible();
  }

  const dono = phones.dono.page;
  await dono.goto(`${LIST}/${SAUCE}/receita?passo=quanto-${MEAT}`);
  // This one has a loss, so it is asked. Nobody changes it: "já limpo".
  await type(dono, "Quantidade", "500");
  const sent = await capture(dono, () => pick(dono, "Salvar"));
  await expectMessage(dono, "“Peça de carne” entrou na receita.");
  // 0.5 × 40.00 ÷ 0.80
  await dono.goto(`${LIST}/${SAUCE}`);
  await expect(
    dono.getByRole("link", { name: /^Peça de carne/ }),
  ).toBeVisible();
  await has(dono, "R$ 25.00");

  const undo = await capture(dono, async () => {
    await dono.getByRole("link", { name: /^Peça de carne/ }).click();
    await pick(dono, "Tirar da receita");
  });
  await expectMessage(dono, "“Peça de carne” saiu da receita.");
  const before = [...lineRows(SAUCE), ...recipeRow(SAUCE)];
  for (const action of [sent, undo]) {
    const answer = await replay(phones.chef.context.request, action, []);
    expect(answer.text).toContain(WRONG_ROLE);
  }
  // Another company, with the cookies of the owner of this one.
  const other = await replay(phones.dono.context.request, sent, [
    [
      field("companyId", P),
      field("companyId", "e2e00000-0000-0000-0000-000000000001"),
    ],
  ]);
  expect(other.text).toContain("This link is not for a company of yours");
  expect([...lineRows(SAUCE), ...recipeRow(SAUCE)]).toEqual(before);
});

test("P-15. Loss answered on the onion, weighed before cleaning: the loss is not asked for", async () => {
  const { page } = phones.dono;
  query(`update public.items set loss_percent = null, loss_status = 'missing'
         where id = '${ONION}';`);
  await page.goto(`${LIST}/${SAUCE}/receita`);
  await pick(page, "Cebola");
  await type(page, "Quantidade", "100");
  await page.getByRole("radio", { name: "Antes de limpar" }).check();
  await pick(page, "Salvar");
  await expectMessage(page, "“Cebola” entrou na receita.");
  await open(page, SAUCE, "Molho branco");
  await expect(gaps(page)).toHaveCount(0);
  // Corrected, it opens with the answer that was given.
  await page.getByRole("link", { name: /^Cebola/ }).click();
  await expect(
    page.getByRole("radio", { name: "Antes de limpar" }),
  ).toBeChecked();
});
