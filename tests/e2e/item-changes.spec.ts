// Correcting a saved item and completing what is missing (#55), end to end:
// each answer on its own with its undo, two people on the same answer, the
// recipe unit, one more package, archived items, and the roles that may not
// write. Self-contained: its own company (Restaurante U) and e2e-j- accounts.
// Selectors by role, label and visible text; no fixed waits.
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
} from "./phone.ts";
import { capture, replay, type Captured } from "./replay.ts";

test.describe.configure({ mode: "serial" });

const U = "e2e00000-0000-0000-0000-000000000006";
const LIST = `/empresa/${U}/insumos`;
const item = (end: string) => `e2e00000-0000-4000-8000-000000000${end}`;
const [BREAD, EGGS, RICE] = [item("601"), item("602"), item("603")];

const PEOPLE = {
  dono: "e2e-j-dono@restaurante-x.test",
  admin: "e2e-j-admin@restaurante-x.test",
  gerente: "e2e-j-gerente@restaurante-x.test",
  chef: "e2e-j-chef@restaurante-x.test",
} as const;
type Person = keyof typeof PEOPLE;

const WRONG_ROLE =
  "Essa tela é do dono e do administrador. Se precisar dela, fale com o dono.";
const UNDONE = "Desfeito. A resposta de antes voltou.";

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

const pick = (page: Page, name: string) =>
  tap(page.getByRole("button", { name, exact: true }));

const asks = (page: Page, question: string) =>
  expect(
    page.getByRole("heading", { level: 1, name: question, exact: true }),
  ).toBeVisible();

async function type(page: Page, label: string, text: string) {
  await page.getByLabel(label, { exact: true }).fill(text);
  await pick(page, "Continuar");
}

// The row of an answer on the item screen, which opens its question.
const ROWS: Record<string, string> = {
  "Que insumo é esse?": "Nome",
  "É comida ou bebida?": "É comida ou bebida",
  "Como você usa?": "Como você usa",
  "Quanto pesa uma unidade?": "Peso de 1 unidade",
  "Quantas bandejas vêm em 1 caixa?": "1 caixa tem",
  "Quantas unidades vêm em 1 bandeja?": "1 bandeja tem",
  "Na contagem do estoque, você conta em quê?": "Conta em",
  "Antes de usar, vai alguma parte para o lixo?": "Vai para o lixo",
};
const line = (page: Page, question: string) =>
  page.getByRole("main").getByRole("button", { name: ROWS[question] });

const backToList = (page: Page) =>
  header(page).getByRole("link", { name: "Insumos" }).click();

const COUNTED = "Na contagem do estoque, você conta em quê?";
const LOSS = "Antes de usar, vai alguma parte para o lixo?";

// Changes one answer, checks the line and the database, undoes it, and
// checks that both are back.
async function changeAndUndo(
  page: Page,
  question: string,
  answer: () => Promise<void>,
  before: string,
  after: string,
  stored: () => string[],
) {
  const start = stored();
  await expect(line(page, question)).toContainText(before);
  await line(page, question).click();
  await asks(page, question);
  await answer();
  await expectMessage(page, "Salvo.");
  await expect(line(page, question)).toContainText(after);
  const changed = stored();
  expect(changed).not.toEqual(start);
  await pick(page, "Desfazer");
  await expectMessage(page, UNDONE);
  await expect(line(page, question)).toContainText(before);
  expect(stored()).toEqual(start);
  note(`${question} ${start} → ${changed} → ${start}`);
}

const itemRow = (id: string) =>
  query(`
    select concat_ws('|', name, coalesce(item_group::text, '-'), base_unit,
      coalesce(unit_size::float::text, '-'), coalesce(unit_size_status::text, '-'),
      coalesce(loss_percent::float::text, '-'), loss_status,
      coalesce((select p.name from public.item_packages p
                where p.id = i.count_package_id), '-'))
    from public.items i where id = '${id}';`);

// "name|quantity|status|inside", archived ones left out.
const packageRows = (id: string) =>
  query(`
    select concat_ws('|', p.name, coalesce(p.quantity::float::text, '-'),
      p.quantity_status, coalesce(i.name, '-'))
    from public.item_packages p
    left join public.item_packages i on i.id = p.of_package_id
    where p.item_id = '${id}' and p.archived_at is null order by p.name;`);

// --- steps ------------------------------------------------------------------

test("J-01. Completing a missing answer, with the taps counted: the mark goes away and the count goes down", async () => {
  for (const person of Object.keys(PEOPLE) as Person[])
    await signIn(phones[person].page, PEOPLE[person]);
  note(`psql: ${runFixture("e2e-item-changes.sql") || "DO"}`);

  const { page } = phones.dono;
  query(`update public.items set loss_percent = null, loss_status = 'missing'
         where id = '${EGGS}';`);
  await page.goto(LIST);

  taps = 0;
  await tap(page.getByRole("link", { name: "Falta quanto vem em 1 pacote" }));
  await asks(page, "Quantas unidades vêm em 1 pacote?");
  await type(page, "Quantidade", "8");
  await expectMessage(page, "Salvo.");
  note(`one missing number, from the list: ${taps} taps and 1 typed answer`);
  expect(taps).toBe(2);
  await asks(page, "Pão");
  await expect(page.getByText("1 pacote = 8 unidades.")).toBeVisible();
  await expectNoSideScroll(page, "item-screen");
  expect(packageRows(BREAD)).toEqual(["Pacote|8|real|-"]);

  // Only the ones with something missing, and back to the same list.
  await page.goto(`/empresa/${U}`);
  await page.getByRole("link", { name: "Completar 2 insumos" }).click();
  await expectMessage(page, "2 insumos com algo faltando");
  await expect(page.getByText("Arroz", { exact: true })).toHaveCount(0);
  await expectNoSideScroll(page, "items-missing");
  const missingIn = (name: string) =>
    page
      .getByRole("list", { name: "Insumos" })
      .getByRole("listitem")
      .filter({ has: page.getByText(name, { exact: true }) })
      .getByRole("link", { name: "a perda" });
  await missingIn("Pão").click();
  await pick(page, "Não, usa tudo");
  await expectMessage(page, "Salvo.");
  await backToList(page);
  await expectMessage(page, "1 insumo com algo faltando");
  await expect(page.getByText("Pão", { exact: true })).toHaveCount(0);
  await missingIn("Ovo").click();
  await pick(page, "Não, usa tudo");
  await backToList(page);
  await expectMessage(page, "Nada mais faltando.");
  await pick(page, "Mostrar todos");
  await expect(page.getByRole("link", { name: "Pão" })).toBeVisible();
  await expect(page.getByText("algo faltando")).toHaveCount(0);
  await page.goto(`/empresa/${U}`);
  await expectMessage(page, "3 insumos cadastrados.");
  await expect(page.getByRole("link", { name: "Completar" })).toHaveCount(0);
  await page.goto(LIST);
});

test("J-01b. An ingredient from before the question: two taps, nothing typed, and the undo leaves it with no answer", async () => {
  const { page } = phones.dono;
  query(`update public.items set item_group = null where id = '${RICE}';`);
  await page.goto(LIST);
  taps = 0;
  await tap(
    page.getByRole("link", { name: "Falta se é comida ou bebida, Arroz" }),
  );
  await asks(page, "É comida ou bebida?");
  await expectMessage(page, "Se vai nos dois, escolha onde usa mais.");
  await pick(page, "Comida carne, arroz, tempero");
  await expectMessage(page, "Salvo.");
  note(`one missing group, from the list: ${taps} taps`);
  expect(taps).toBe(2);
  expect(itemRow(RICE)[0]).toMatch(/^Arroz\|food\|/);
  await pick(page, "Desfazer");
  await expectMessage(page, UNDONE);
  await expect(line(page, "É comida ou bebida?")).toContainText(
    "Ninguém respondeu ainda",
  );
  await expect(
    page.getByRole("main").getByText("Falta", { exact: true }),
  ).toBeVisible();
  expect(itemRow(RICE)[0]).toMatch(/^Arroz\|-\|/);
  await line(page, "É comida ou bebida?").click();
  await pick(page, "Comida carne, arroz, tempero");
  await expectMessage(page, "Salvo.");
  await page.goto(LIST);
  await expect(page.getByRole("link", { name: /^Falta/ })).toHaveCount(0);
});

test("J-02. Each answer changes on its own, and each change is undone", async () => {
  const { page } = phones.dono;
  await page.getByRole("link", { name: "Ovo" }).click();
  await asks(page, "Ovo");
  const stored = () => itemRow(EGGS);
  const packages = () => packageRows(EGGS);

  // The name is also the title, so it is checked there.
  await line(page, "Que insumo é esse?").click();
  await expect(page.getByLabel("Nome", { exact: true })).toHaveValue("Ovo");
  await type(page, "Nome", " pão ");
  await expectMessage(
    page,
    "Você já tem “Pão” na lista. Use outro nome, por exemplo com a marca ou o tipo.",
  );
  await type(page, "Nome", "  Ovo   branco ");
  await asks(page, "Ovo branco");
  await pick(page, "Desfazer");
  await asks(page, "Ovo");

  await changeAndUndo(
    page,
    "É comida ou bebida?",
    () => pick(page, "Outra coisa limpeza, descartável"),
    "Comida",
    "Outra coisa",
    stored,
  );
  await changeAndUndo(
    page,
    "Quanto pesa uma unidade?",
    async () => {
      await page
        .getByLabel("Peso ou volume de 1 unidade", { exact: true })
        .fill("50");
      await page.getByRole("checkbox", { name: "É um chute" }).check();
      await pick(page, "Continuar");
    },
    "Só precisa se você compra por quilo",
    "50 g (chute)",
    stored,
  );
  await changeAndUndo(
    page,
    "Quantas bandejas vêm em 1 caixa?",
    async () => {
      await expect(page.getByLabel("Quantidade", { exact: true })).toHaveValue(
        "12",
      );
      await type(page, "Quantidade", "10");
    },
    "12 bandejas",
    "10 bandejas",
    packages,
  );
  await changeAndUndo(
    page,
    "Quantas unidades vêm em 1 bandeja?",
    () => pick(page, "Não sei"),
    "30 unidades",
    "Não sei",
    packages,
  );
  await changeAndUndo(
    page,
    COUNTED,
    () => pick(page, "Bandeja"),
    "Unidade",
    "Bandeja",
    stored,
  );
  await changeAndUndo(
    page,
    LOSS,
    async () => {
      await pick(page, "Sim, sei a porcentagem");
      await type(page, "Porcentagem (%)", "5");
    },
    "Nada, usa tudo",
    "5%",
    stored,
  );
});

test("J-03. Two people on the same answer: the second one sees the new answer and writes over nothing", async () => {
  const [first, second] = [phones.dono.page, phones.admin.page];
  const question = "Quantas unidades vêm em 1 bandeja?";
  for (const page of [first, second]) {
    await page.goto(`${LIST}/${EGGS}`);
    await line(page, question).click();
    await asks(page, question);
  }
  await type(first, "Quantidade", "20");
  await expectMessage(first, "Salvo.");
  await type(second, "Quantidade", "24");
  await expectMessage(
    second,
    "Alguém mudou essa resposta antes de você. Agora está “20 unidades”. A sua não foi salva.",
  );
  await expect(line(second, question)).toContainText("20 unidades");
  await expectNoSideScroll(second, "item-conflict");
  expect(packageRows(EGGS)).toContain("Bandeja|20|real|-");

  // The second one may now change it, and then the undo of the first one
  // does not bring an old answer back over it.
  await line(second, question).click();
  await type(second, "Quantidade", "24");
  await expectMessage(second, "Salvo.");
  await pick(first, "Desfazer");
  await expectMessage(
    first,
    "Alguém mudou essa resposta antes de você. Agora está “24 unidades”. A sua não foi salva.",
  );
  expect(packageRows(EGGS)).toContain("Bandeja|24|real|-");
});

test("J-04. The recipe unit: locked with a package, free without one", async () => {
  const { page } = phones.dono;
  await page.goto(`${LIST}/${EGGS}`);
  await line(page, "Como você usa?").click();
  await expectMessage(
    page,
    "Esse insumo já tem ou já teve embalagem, fornecedor, contagem ou receita, e isso foi dito nessa medida. Para trocar, arquive este insumo e cadastre de novo.",
  );
  await expect(page.getByRole("button", { name: "Por peso" })).toHaveCount(0);
  await pick(page, "Voltar");
  await asks(page, "Ovo");

  await page.goto(`${LIST}/${RICE}`);
  await changeAndUndo(
    page,
    "Como você usa?",
    () => pick(page, "Por unidade"),
    "Por peso (g ou kg)",
    "Por unidade",
    () => itemRow(RICE),
  );
});

test("J-05. One more package reads as its own sentence, named by its quantity", async () => {
  const { page } = phones.dono;
  await page.goto(`${LIST}/${EGGS}`);
  await pick(page, "Outra embalagem");
  await asks(page, "Em que outra embalagem ele chega?");
  // The ones it has are offered in another size, and named by the quantity.
  await expect(
    page.getByRole("button", { name: "Caixa", exact: true }),
  ).toHaveCount(0);
  await expect(page.getByText("Outra…", { exact: true })).toHaveCount(1);
  await expectNoSideScroll(page, "item-another-package");
  await pick(page, "Caixa de outro tamanho");
  await asks(page, "O que vem dentro de 1 caixa de outro tamanho?");
  await pick(page, "O produto direto");
  await asks(page, "Quantas unidades vêm em 1 caixa de outro tamanho?");
  await type(page, "Quantidade", "20");
  await expectMessage(page, "“Caixa de 20” entrou neste insumo.");
  await expectMessage(page, "1 caixa = 12 bandejas = 288 unidades.");
  await expectMessage(page, "1 caixa de 20 = 20 unidades.");
  expect(packageRows(EGGS)).toEqual([
    "Bandeja|24|real|-",
    "Caixa|12|real|Bandeja",
    "Caixa de 20|20|real|-",
  ]);
});

const NAME_IT = "Que nome você dá para essa embalagem?";
const OTHER_BOX = async (page: Page) => {
  await pick(page, "Outra embalagem");
  await pick(page, "Caixa de outro tamanho");
  await pick(page, "O produto direto");
};

test("J-05b. A name is asked only for “Não sei” or a repeated one, and says why", async () => {
  const { page } = phones.dono;
  // The same size again: the app has no other name to give.
  await OTHER_BOX(page);
  await type(page, "Quantidade", "20");
  await asks(page, NAME_IT);
  await expectMessage(
    page,
    "Este insumo já tem caixa de 20. Escreva outro nome para esta, por exemplo com a marca ou o fornecedor.",
  );
  await type(page, "Nome da embalagem", "caixa");
  await expect(
    page.getByText("Você já usou caixa neste insumo."),
  ).toBeVisible();
  await type(page, "Nome da embalagem", "Caixa da feira");
  await expectMessage(page, "“Caixa da feira” entrou neste insumo.");
  expect(packageRows(EGGS)).toContain("Caixa da feira|20|real|-");
  await pick(page, "Desfazer");
  await expectMessage(page, "“Caixa da feira” saiu deste insumo.");

  await OTHER_BOX(page);
  await pick(page, "Não sei");
  await asks(page, NAME_IT);
  await expectMessage(
    page,
    "Este insumo já tem caixa. Sem a quantidade, o app não sabe que nome dar. Escreva um, como “Caixa menor”.",
  );
  await expectNoSideScroll(page, "item-package-name");
  await type(page, "Nome da embalagem", "Caixa menor");
  await expectMessage(page, "“Caixa menor” entrou neste insumo.");
  expect(packageRows(EGGS)).toContain("Caixa menor|-|missing|-");
  await pick(page, "Desfazer");
  await expectMessage(page, "“Caixa menor” saiu deste insumo.");
  expect(packageRows(EGGS)).toHaveLength(3);
});

const takeOut = (page: Page, name: string) =>
  pick(page, `Tirar esta embalagem ${name}`);
const names = () => packageRows(EGGS).map((row) => row.split("|")[0]);

test("J-05c. A wrong quantity also corrects the name that says it, with one undo", async () => {
  const { page } = phones.dono;
  const edit = async (name: string, quantity: string) => {
    await page.getByRole("button", { name }).click();
    await type(page, "Quantidade", quantity);
  };
  await edit("1 caixa de 20 tem", "36");
  await expectMessage(page, "Salvo. O nome agora é “Caixa de 36”.");
  await expectMessage(page, "1 caixa de 36 = 36 unidades.");
  expect(packageRows(EGGS)).toContain("Caixa de 36|36|real|-");
  await pick(page, "Desfazer");
  await expectMessage(page, UNDONE);
  expect(packageRows(EGGS)).toContain("Caixa de 20|20|real|-");

  // A name written by hand stays.
  await edit("1 caixa tem", "10");
  await expectMessage(page, "Salvo.");
  expect(packageRows(EGGS)).toContain("Caixa|10|real|Bandeja");
  await pick(page, "Desfazer");
  await expectMessage(page, UNDONE);
});

test("J-05d. A wrong package goes out in one tap, and comes back after the undo is gone", async () => {
  const { page } = phones.dono;
  await takeOut(page, "Caixa de 20");
  await expectMessage(page, "“Caixa de 20” saiu deste insumo.");
  expect(names()).toEqual(["Bandeja", "Caixa"]);
  await pick(page, "Desfazer");
  await expectMessage(page, "“Caixa de 20” voltou.");
  expect(names()).toEqual(["Bandeja", "Caixa", "Caixa de 20"]);
  await takeOut(page, "Caixa de 20");
  await expectMessage(page, "“Caixa de 20” saiu deste insumo.");
  // Nothing was deleted.
  expect(
    query(`select count(*) from public.item_packages
      where item_id = '${EGGS}' and name = 'Caixa de 20'
        and quantity = 20 and archived_at is not null;`),
  ).toEqual(["1"]);

  await page.reload();
  await pick(page, "Embalagens tiradas");
  await asks(page, "Embalagens tiradas");
  await expectNoSideScroll(page, "item-packages-out");
  await pick(page, "Trazer de volta Caixa de 20, 20 unidades");
  await expectMessage(page, "“Caixa de 20” voltou.");
  await pick(page, "Voltar");
  await expectMessage(page, "1 caixa de 20 = 20 unidades.");
});

test("J-05e. A package in use does not go: it says where, and leads there", async () => {
  const { page } = phones.dono;
  query(`update public.items set count_package_id = (
           select id from public.item_packages
           where item_id = '${EGGS}' and name = 'Bandeja')
         where id = '${EGGS}';`);
  await page.goto(`${LIST}/${EGGS}`);
  await takeOut(page, "Bandeja");
  await asks(page, "“Bandeja” ainda está em uso");
  await expectMessage(page, "Você conta o estoque em bandeja.");
  await expectMessage(page, "Ela vem dentro de 1 caixa.");
  await expectNoSideScroll(page, "item-package-in-use");
  expect(names()).toContain("Bandeja");

  await pick(page, "Contar em outra coisa");
  await asks(page, COUNTED);
  await pick(page, "Unidade");
  await expectMessage(page, "Salvo.");
  await takeOut(page, "Bandeja");
  await expect(page.getByText("Você conta o estoque")).toHaveCount(0);
  await pick(page, "Tirar caixa");
  await expectMessage(page, "“Caixa” saiu deste insumo.");
  await takeOut(page, "Bandeja");
  await expectMessage(page, "“Bandeja” saiu deste insumo.");
  expect(names()).toEqual(["Caixa de 20"]);

  // The box brings the tray that is inside of it, and one undo takes both.
  await pick(page, "Embalagens tiradas");
  const back = "Trazer de volta Caixa, 12 bandejas";
  await pick(page, back);
  await expectMessage(page, "“Caixa” e “Bandeja” voltaram.");
  expect(names()).toEqual(["Bandeja", "Caixa", "Caixa de 20"]);
  await pick(page, "Desfazer");
  await expectMessage(page, "“Caixa” e “Bandeja” saíram deste insumo.");
  expect(names()).toEqual(["Caixa de 20"]);

  // Not while its name is taken.
  query(`update public.item_packages set name = 'CAIXA'
         where item_id = '${EGGS}' and name = 'Caixa de 20';`);
  await pick(page, back);
  await expectMessage(
    page,
    "Este insumo já tem outra embalagem com o nome “CAIXA”. Tire essa antes de trazer esta de volta.",
  );
  expect(names()).toEqual(["CAIXA"]);
  query(`update public.item_packages set name = 'Caixa de 20'
         where item_id = '${EGGS}' and name = 'CAIXA';`);
  await pick(page, back);
  await expectMessage(page, "“Caixa” e “Bandeja” voltaram.");
});

test("J-05f. An old screen cannot take out what someone else started to use", async () => {
  const { page } = phones.dono;
  await page.goto(`${LIST}/${EGGS}`);
  await expect(
    page.getByRole("button", { name: "Tirar esta embalagem Caixa de 20" }),
  ).toBeVisible();
  query(`update public.items set count_package_id = (
           select id from public.item_packages
           where item_id = '${EGGS}' and name = 'Caixa de 20')
         where id = '${EGGS}';`);
  await takeOut(page, "Caixa de 20");
  await expectMessage(
    page,
    "Essa embalagem está em uso neste insumo. Toque em tirar de novo para ver onde.",
  );
  expect(names()).toContain("Caixa de 20");
  await takeOut(page, "Caixa de 20");
  await expectMessage(page, "Você conta o estoque em caixa de 20.");
  query(
    `update public.items set count_package_id = null where id = '${EGGS}';`,
  );
});

test("J-06. A new package is refused when the recipe unit is no longer the one on the screen", async () => {
  const { page } = phones.dono;
  await page.goto(`${LIST}/${RICE}`);
  await pick(page, "Cadastrar embalagem");
  await pick(page, "Saco");
  await asks(page, "Quanto vem em 1 saco?");
  // Meanwhile someone says that it goes into the recipe by volume.
  query(`update public.items set base_unit = 'ml' where id = '${RICE}';`);
  await type(page, "Quantidade", "5");
  await expectMessage(
    page,
    "A medida deste insumo mudou para “Por volume (ml ou L)” enquanto você respondia. A embalagem não entrou. Cadastre de novo na medida nova.",
  );
  await expect(line(page, "Como você usa?")).toContainText(
    "Por volume (ml ou L)",
  );
  expect(packageRows(RICE)).toEqual([]);
});

test("J-07. The first weight survives closing the page, and an answer survives having no internet", async () => {
  const { context, page } = phones.dono;
  await page.goto(`${LIST}/${RICE}`);
  await line(page, LOSS).click();
  await pick(page, "Vou pesar antes e depois");
  await page.getByLabel("Peso inteiro", { exact: true }).fill("2");
  await page.goto(`${LIST}/${RICE}`);
  await line(page, LOSS).click();
  await pick(page, "Vou pesar antes e depois");
  await expect(page.getByLabel("Peso inteiro", { exact: true })).toHaveValue(
    "2",
  );
  await page.getByLabel("Peso limpo", { exact: true }).fill("1,5");

  await context.setOffline(true);
  await pick(page, "Continuar");
  await expectMessage(
    page,
    "Sem internet. Sua resposta não foi salva. Responda de novo quando ela voltar.",
  );
  await expect(page.getByLabel("Peso limpo", { exact: true })).toHaveValue(
    "1,5",
  );
  await context.setOffline(false);
  await pick(page, "Continuar");
  await expectMessage(page, "Salvo.");
  await expect(line(page, LOSS)).toContainText("25%");
  expect(itemRow(RICE)).toEqual(["Arroz|food|ml|-|-|25|real|-"]);
});

test("J-08. An archived item comes back, unless its name was taken", async () => {
  const { page } = phones.dono;
  await page.goto(`${LIST}/${RICE}`);
  await pick(page, "Arquivar insumo");
  await expectMessage(page, "“Arroz” arquivado.");
  await page.getByRole("link", { name: "Ver arquivados" }).click();
  await asks(page, "Insumos arquivados");
  await expectNoSideScroll(page, "items-archived");
  const bringBack = page.getByRole("button", {
    name: "Trazer de volta Arroz",
    exact: true,
  });

  query(`insert into public.items
      (company_id, name, kind, item_group, base_unit, loss_percent, loss_status)
    values ('${U}', 'ARROZ', 'purchased', 'food', 'g', 0, 'informed');`);
  await bringBack.click();
  await expectMessage(
    page,
    "Já existe outro “ARROZ” na lista. Arquive esse outro antes de trazer este de volta.",
  );
  query(`update public.items set archived_at = now()
         where company_id = '${U}' and name = 'ARROZ';`);
  await bringBack.click();
  await expectMessage(page, "“Arroz” voltou.");
  await expect(bringBack).toHaveCount(0);
  await pick(page, "Desfazer");
  await expect(bringBack).toBeVisible();

  // An archived item cannot be changed by its address.
  await page.goto(`${LIST}/${RICE}`);
  await expectMessage(
    page,
    "Este insumo está arquivado. Traga de volta para mudar uma resposta.",
  );
});

test("J-09. Manager and chef cannot open the screens or write through the actions", async ({
  request: signedOut,
}) => {
  for (const person of ["gerente", "chef"] as const) {
    const { page } = phones[person];
    for (const path of [`${LIST}/${EGGS}`, `${LIST}/arquivados`]) {
      await page.goto(path);
      await expectMessage(page, WRONG_ROLE);
      await expect(page.getByText("Ovo", { exact: true })).toHaveCount(0);
    }
  }

  // Each action as the owner's phone sends it.
  const { page, api } = phones.dono;
  await page.goto(`${LIST}/${BREAD}`);
  await line(page, LOSS).click();
  await pick(page, "Sim, mas não sei quanto");
  await expectMessage(page, "Salvo.");
  const undo = await capture(page, () => pick(page, "Desfazer"));
  await expectMessage(page, UNDONE);
  await line(page, LOSS).click();
  const change = await capture(page, () =>
    pick(page, "Sim, mas não sei quanto"),
  );
  await expectMessage(page, "Salvo.");
  await undoNow(page);

  await pick(page, "Outra embalagem");
  await pick(page, "Saco");
  await pick(page, "O produto direto");
  await page.getByLabel("Quantidade", { exact: true }).fill("50");
  const add = await capture(page, () => pick(page, "Continuar"));
  await expectMessage(page, "“Saco” entrou neste insumo.");
  const remove = await capture(page, () => pick(page, "Desfazer"));
  await expectMessage(page, "“Saco” saiu deste insumo.");
  await pick(page, "Embalagens tiradas");
  const bringBack = await capture(page, () =>
    pick(page, "Trazer de volta Saco, 50 unidades"),
  );
  await expectMessage(page, "“Saco” voltou.");
  await pick(page, "Desfazer");
  await expectMessage(page, "“Saco” saiu deste insumo.");

  const stored = () => [...itemRow(BREAD), ...packageRows(BREAD)];
  const refuse = async (actions: Captured[]) => {
    const before = stored();
    for (const [who, one] of [
      ["gerente", phones.gerente.api],
      ["chef", phones.chef.api],
      ["signed-out", signedOut],
    ] as const) {
      for (const action of actions) {
        const answer = await replay(one, action, []);
        if (who === "signed-out") expect(answer.redirect).toMatch(/^\/entrar/);
        else expect(answer.text, who).toContain(WRONG_ROLE);
      }
      expect(stored(), who).toEqual(before);
    }
  };
  await refuse([change, add]);
  // The owner's own requests do work, so the refusals are about the role.
  expect((await replay(api, change, [])).text).toContain("Salvo.");
  await refuse([undo, remove, bringBack]);
  expect((await replay(api, undo, [])).text).toContain(UNDONE);
});

async function undoNow(page: Page) {
  await pick(page, "Desfazer");
  await expectMessage(page, UNDONE);
}
