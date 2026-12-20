// Suppliers and what each one sells (#60), end to end: names, products with
// the taps counted, loose by unit and by weight, a new ingredient and a new
// package from the supplier, what is archived, and the roles that may not
// write. Self-contained: its own company (Restaurante F) and e2e-f- accounts.
// Selectors by role, label and visible text; no fixed waits.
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
  header,
  newPhone,
  note,
  signIn,
  tabBar,
} from "./phone.ts";
import { capture, replay, type Captured } from "./replay.ts";

test.describe.configure({ mode: "serial" });

const F = "e2e00000-0000-0000-0000-000000000008";
const LIST = `/empresa/${F}/compras/fornecedores`;
const ITEMS = `/empresa/${F}/insumos`;
const item = (end: string) => `e2e00000-0000-4000-8000-000000000${end}`;
const [EGGS, BANANA, MUSHROOM, OIL] = ["801", "802", "803", "805"].map(item);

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

const FOOD = "Comida carne, arroz, tempero";
const BEVERAGE = "Bebida refrigerante, cerveja, suco";

let taps = 0;

async function tap(target: Locator) {
  taps += 1;
  await target.click();
}

const button = (name: string | RegExp) =>
  page.getByRole("button", { name, exact: true });
const link = (name: string | RegExp) =>
  page.getByRole("link", { name, exact: true });
const products = () => page.getByRole("list", { name: "Produtos" });
const pick = (name: string) => tap(button(name));
const undo = () => button("Desfazer").click();

const asks = (title: string) =>
  expect(
    page.getByRole("heading", { level: 1, name: title, exact: true }),
  ).toBeVisible();

// Opens a supplier from the list.
async function open(name: string) {
  await page.goto(LIST);
  await page.getByRole("link", { name: new RegExp(`^${name}`) }).click();
  await asks(name);
}

// From the screen of the supplier to the screen of the supplier.
async function add(itemName: string, way: string) {
  await tap(link("Colocar produto"));
  await asks("Qual insumo?");
  await pick(itemName);
  await asks("Como ele chega?");
  await pick(way);
}

async function newSupplier(name: string) {
  await page.goto(`${LIST}/novo`);
  await page.getByLabel("Nome da empresa", { exact: true }).fill(name);
  await button("Salvar").click();
}

const productRows = (supplier: string) =>
  query(`
    select i.name, coalesce(p.name, s.loose_unit::text),
      coalesce(s.invoice_name, '-'), s.archived_at is null
    from public.supplier_items s
    join public.suppliers f on f.id = s.supplier_id
    join public.items i on i.id = s.item_id
    left join public.item_packages p on p.id = s.package_id
    where s.company_id = '${F}' and f.name = '${supplier}'
    order by s.created_at, s.id`);

// --- the flow ---------------------------------------------------------------

test("F-01. Compras opens the suppliers, and the first one is registered", async () => {
  await signIn(page, "e2e-f-dono@restaurante-x.test");
  await signIn(team.page, "e2e-f-equipe@restaurante-x.test");
  note(`psql: ${runFixture("e2e-suppliers.sql") || "DO"}`);

  await page.goto(`/empresa/${F}`);
  await tabBar(page).getByRole("link", { name: "Compras" }).click();
  await asks("Compras");
  await link("Fornecedores").click();
  await asks("Fornecedores");
  await expectMessage(
    page,
    "Nenhum fornecedor ainda. Comece por quem entrega toda semana.",
  );
  await link("Cadastrar fornecedor").click();
  await asks("Quem vende para você?");

  const name = page.getByLabel("Nome da empresa", { exact: true });
  await button("Salvar").click();
  await expectMessage(page, "Escreva o nome do fornecedor.");
  await name.fill("Atacado 11 91234-5678");
  await button("Salvar").click();
  await expectMessage(
    page,
    "Isso parece telefone, CPF ou CNPJ. Escreva só o nome da empresa.",
  );
  await expect(name).toHaveValue("Atacado 11 91234-5678");
  await name.fill("  Atacado   Exemplo ");
  await button("Salvar").click();
  await expectMessage(page, "“Atacado Exemplo” cadastrado.");
  await asks("Atacado Exemplo");
  await expectMessage(
    page,
    "Nenhum produto ainda. Coloque o que ele mais entrega.",
  );

  // The undo archives it, and the undo of that brings it back.
  await undo();
  await expectMessage(page, "“Atacado Exemplo” arquivado.");
  await asks("Fornecedores");
  await undo();
  await expectMessage(page, "“Atacado Exemplo” voltou.");
  await expect(link(/^Atacado Exemplo/)).toBeVisible();
  await expectNoSideScroll(page, "suppliers");
});

test("F-02. A repeated name says which supplier has it, in the list or in the archive", async () => {
  await newSupplier("atacado EXEMPLO");
  await expectMessage(page, "Você já tem “Atacado Exemplo”.");
  await link("Abrir esse fornecedor").click();
  await asks("Atacado Exemplo");

  await button("Arquivar fornecedor").click();
  await expectMessage(page, "“Atacado Exemplo” arquivado.");
  await newSupplier("Atacado Exemplo");
  await expectMessage(
    page,
    "“Atacado Exemplo” está arquivado. Traga de volta em vez de cadastrar outro.",
  );
  await link("Ver arquivados").click();
  await button(/^Trazer de volta Atacado Exemplo/).click();
  await expectMessage(page, "“Atacado Exemplo” voltou.");
  await expectMessage(page, "Nenhum fornecedor arquivado.");
  expect(
    query(`select count(*) from public.suppliers where company_id = '${F}'`),
  ).toEqual(["1"]);
});

test("F-03. Two products, three taps each and nothing typed", async () => {
  await open("Atacado Exemplo");
  taps = 0;
  await add("Ovo", "Caixa 12 bandejas");
  await expectMessage(page, "“Ovo” entrou na lista de “Atacado Exemplo”.");
  await asks("Atacado Exemplo");
  expect(taps).toBe(3);
  note(`one product: ${taps} taps`);

  await add("Cogumelo", "Solto, por quilo");
  await expect(products().getByRole("listitem")).toHaveText([
    /^CogumeloSolto, por quilo$/,
    /^OvoCaixa$/,
  ]);

  // What is there cannot be picked again, and the house sauce is not bought.
  await link("Colocar produto").click();
  await expect(button("Molho da casa")).toHaveCount(0);
  await button("Ovo").click();
  await expect(button("Bandeja 30 unidades")).toBeEnabled();
  await expect(button("Caixa Já está na lista")).toBeDisabled();
  await expectNoSideScroll(page, "how it arrives");

  // Undo takes out only the last one.
  await button("Bandeja 30 unidades").click();
  await expect(products().getByRole("listitem")).toHaveCount(3);
  await undo();
  await expectMessage(page, "“Ovo” saiu da lista.");
  await expect(products().getByRole("listitem")).toHaveCount(2);
});

test("F-04. By the unit and by the kilo, side by side, until the weight is known", async () => {
  await open("Atacado Exemplo");
  await add("Banana", "Solto, por unidade");
  await expect(products().getByRole("listitem")).toHaveCount(3);
  await add("Banana", "Solto, por quilo");
  const byWeight = products()
    .getByRole("listitem")
    .filter({ hasText: "Solto, por quilo · falta o peso de 1 unidade" });
  await expect(byWeight).toBeVisible();

  // Neither is offered again.
  await link("Colocar produto").click();
  await button("Banana").click();
  await expect(page.getByText("Já está na lista")).toHaveCount(2);

  // The mark opens the question, and goes away with the answer.
  await open("Atacado Exemplo");
  await byWeight.getByRole("link", { name: /^Falta o peso/ }).click();
  await asks("Quanto pesa uma unidade?");
  await page
    .getByLabel("Peso ou volume de 1 unidade", { exact: true })
    .fill("120");
  await button("Continuar").click();
  await expectMessage(page, "Salvo.");
  const sellers = page.getByRole("list", { name: "Quem vende" });
  await expect(sellers.getByRole("listitem")).toHaveText([
    "Atacado ExemploSolto, por quilo",
    "Atacado ExemploSolto, por unidade",
  ]);
  await sellers.getByRole("link").first().click();
  await asks("Banana");
  await expect(page.getByText("Falta o peso de 1 unidade")).toHaveCount(0);
});

test("F-05. The recipe unit of what a supplier sells cannot change", async () => {
  await page.goto(`${ITEMS}/${MUSHROOM}?passo=receita`);
  await expectMessage(
    page,
    "Esse insumo já tem ou já teve embalagem, fornecedor, contagem ou receita, e isso foi dito nessa medida. Para trocar, arquive este insumo e cadastre de novo.",
  );

  // It changed while the person was answering: nothing goes in. The second
  // try is right.
  await open("Atacado Exemplo");
  await link("Colocar produto").click();
  await button("Azeite").click();
  await expect(button("Solto, por quilo")).toBeVisible();
  query(`update public.items set base_unit = 'ml' where id = '${OIL}'`);
  await button("Solto, por quilo").click();
  await expectMessage(
    page,
    "A medida deste insumo mudou enquanto você respondia. O produto não entrou. Coloque de novo.",
  );
  expect(productRows("Atacado Exemplo").join()).not.toContain("Azeite");
  await button("Solto, por litro").click();
  await expectMessage(page, "“Azeite” entrou na lista de “Atacado Exemplo”.");
});

test("F-06. What was taken out comes back as the same product, with its invoice name", async () => {
  await open("Atacado Exemplo");
  await products()
    .getByRole("link", { name: /^Azeite/ })
    .click();
  await asks("Azeite");
  await button("Nome na nota Ainda sem nome").click();
  await asks("Como ele aparece na nota?");
  await page.getByLabel("Nome na nota", { exact: true }).fill("AZ EXT VG LT");
  await button("Salvar").click();
  await expectMessage(page, "Salvo.");
  await undo();
  await expectMessage(page, "Desfeito. O nome de antes voltou.");
  await button("Nome na nota Ainda sem nome").click();
  await page.getByLabel("Nome na nota", { exact: true }).fill("AZ EXT VG LT");
  await button("Salvar").click();
  await expect(button("Nome na nota AZ EXT VG LT")).toBeVisible();

  await button("Tirar da lista").click();
  await expectMessage(page, "“Azeite” saiu da lista.");
  await asks("Atacado Exemplo");
  await undo();
  await expectMessage(page, "“Azeite” voltou para a lista.");
  await expect(products()).toContainText("na nota: AZ EXT VG LT");

  // From "what left the list".
  await products()
    .getByRole("link", { name: /^Azeite/ })
    .click();
  await button("Tirar da lista").click();
  await expectMessage(page, "“Azeite” saiu da lista.");
  await link("Ver o que saiu da lista").click();
  await button(/^Trazer de volta Azeite/).click();
  await expectMessage(page, "“Azeite” voltou para a lista.");

  // Put in again by hand. The app also takes a product out by itself, when
  // the unit changes at the same moment; "Coloque de novo" finds that row.
  query(
    `update public.supplier_items set archived_at = now() where item_id = '${OIL}'`,
  );
  await open("Atacado Exemplo");
  await add("Azeite", "Solto, por litro");
  await expectMessage(page, "“Azeite” entrou na lista de “Atacado Exemplo”.");
  expect(
    productRows("Atacado Exemplo").filter((row) => row.startsWith("Azeite")),
  ).toEqual(["Azeite|ml|AZ EXT VG LT|t"]);
});

test("F-07. A new ingredient from the supplier, closing the page halfway", async () => {
  await newSupplier("Laticínios Exemplo");
  await asks("Laticínios Exemplo");
  await link("Colocar produto").click();
  await page
    .getByRole("searchbox", { name: "Procurar pelo nome" })
    .fill("Muçarela");
  await expectMessage(page, "Toque no insumo que esse fornecedor vende.");
  await expectMessage(page, "Nenhum insumo com esse nome.");
  await link("Cadastrar “Muçarela”").click();
  await asks("Que insumo é esse?");
  await expect(page.getByLabel("Nome", { exact: true })).toHaveValue(
    "Muçarela",
  );
  // A supplier only sells what is bought.
  await expect(page.getByText("Feito na casa")).toHaveCount(0);
  await button("Continuar").click();
  await button(FOOD).click();
  await button("Por peso (g ou kg)").click();
  await asks("Como ele chega?");
  const address = new URL(page.url()).pathname;

  // The half-finished one is only here: not in Insumos, nor in another one.
  await page.goto(`${ITEMS}/novo`);
  await asks("Que insumo é esse?");
  await expect(page.getByLabel("Nome", { exact: true })).toHaveValue("");
  await open("Atacado Exemplo");
  await link("Colocar produto").click();
  await link("Cadastrar insumo novo").click();
  await asks("Que insumo é esse?");
  await expect(page.getByLabel("Nome", { exact: true })).toHaveValue("");

  await page.goto(address);
  await expectMessage(page, "Continuando o cadastro de “Muçarela”.");
  await asks("Como ele chega?");
  await button("Saco").click();
  await button("O produto direto").click();
  await page.getByLabel("Quantidade", { exact: true }).fill("500");
  await button("Continuar").click();
  await button("Saco").click();
  await button("Não, usa tudo").click();
  await button("Está certo").click();

  // In the list already, in the package that was just described.
  await expectMessage(
    page,
    "“Muçarela” entrou na lista de “Laticínios Exemplo”.",
  );
  expect(productRows("Laticínios Exemplo")).toEqual(["Muçarela|Saco|-|t"]);
});

// From a supplier with the new-item wizard open, up to "Como você usa?".
async function startItem(supplier: string, name: string, group = FOOD) {
  await open(supplier);
  await link("Colocar produto").click();
  await link("Cadastrar insumo novo").click();
  await page.getByLabel("Nome", { exact: true }).fill(name);
  await button("Continuar").click();
  await button(group).click();
  await asks("Como você usa?");
}

const RESALE = "Vendo do jeito que chega lata, garrafa";

test("F-07b. A pack of soda goes in by its outer package, and the undo leaves the ingredient", async () => {
  await startItem("Laticínios Exemplo", "Refrigerante", BEVERAGE);
  await button(RESALE).click();
  await button("Fardo").click();
  await button("O produto direto").click();
  await page.getByLabel("Quantidade", { exact: true }).fill("12");
  await button("Continuar").click();
  await button("Unidade").click();
  await button("Está certo").click();
  await expectMessage(
    page,
    "“Refrigerante” entrou na lista de “Laticínios Exemplo”.",
  );
  await asks("Laticínios Exemplo");
  await expect(products()).toContainText("RefrigeranteFardo");
  await undo();
  await expectMessage(page, "“Refrigerante” saiu da lista.");
  await expect(products()).not.toContainText("Refrigerante");
  expect(productRows("Laticínios Exemplo")).toContain("Refrigerante|Fardo|-|f");
  expect(
    query(
      `select item_group from public.items where company_id = '${F}' and name = 'Refrigerante'`,
    ),
  ).toEqual(["beverage"]);
  await link("Colocar produto").click();
  await expect(button("Refrigerante")).toBeVisible();
});

test("F-07c. Loose: by weight and resold go straight in, and by the unit is asked", async () => {
  const added = (name: string) =>
    expectMessage(page, `“${name}” entrou na lista de “Laticínios Exemplo”.`);

  await startItem("Laticínios Exemplo", "Queijo curado");
  await button("Por peso (g ou kg)").click();
  await button("Solto, sem embalagem").click();
  await button("Não, usa tudo").click();
  await button("Está certo").click();
  await added("Queijo curado");

  await startItem("Laticínios Exemplo", "Água", BEVERAGE);
  await button(RESALE).click();
  await button("Solto, sem embalagem").click();
  await button("Está certo").click();
  await added("Água");

  await startItem("Laticínios Exemplo", "Manga");
  await button("Por unidade").click();
  await button("Não sei").click();
  await button("Solto, sem embalagem").click();
  await button("Não, usa tudo").click();
  await button("Está certo").click();
  await expect(page).toHaveURL(/\/colocar\?insumo=/);
  await asks("Como ele chega?");
  await expect(header(page)).toContainText("Manga");
  await button("Solto, por quilo").click();
  await added("Manga");
  const rows = productRows("Laticínios Exemplo");
  for (const row of ["Queijo curado|g|-|t", "Água|un|-|t", "Manga|g|-|t"])
    expect(rows).toContain(row);
});

test("F-07d. The ingredient is saved and the product fails: the question, with the reason", async () => {
  await startItem("Laticínios Exemplo", "Iogurte");
  await button("Por volume (ml ou L)").click();
  await button("Solto, sem embalagem").click();
  await button("Não, usa tudo").click();
  await asks("Confira: Iogurte");
  // The database refuses any product of this company for a moment.
  const block = "alter table public.supplier_items";
  query(
    `${block} add constraint e2e_block check (company_id <> '${F}') not valid`,
  );
  try {
    await button("Está certo").click();
    await asks("Como ele chega?");
    await expectMessage(
      page,
      "O insumo foi salvo, mas não entrou na lista. Não deu para salvar agora. Tente de novo.",
    );
  } finally {
    query(`${block} drop constraint if exists e2e_block`);
  }
  await button("Solto, por litro").click();
  await expectMessage(
    page,
    "“Iogurte” entrou na lista de “Laticínios Exemplo”.",
  );
  expect(
    query(
      `select count(*) from public.items where company_id = '${F}' and name = 'Iogurte'`,
    ),
  ).toEqual(["1"]);
});

test("F-07e. The answer is lost on the way: a second try makes one ingredient and one product", async () => {
  await startItem("Laticínios Exemplo", "Coalhada");
  await button("Por peso (g ou kg)").click();
  await button("Solto, sem embalagem").click();
  await button("Não, usa tudo").click();
  await asks("Confira: Coalhada");
  await page.route("**/insumo-novo*", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    await route.fetch();
    await route.abort();
  });
  await button("Está certo").click();
  await expect(page.getByText(/^Sem internet\./)).toBeVisible();
  await page.unroute("**/insumo-novo*");
  await button("Está certo").click();
  await expectMessage(page, "“Coalhada” entrou na lista.");
  await asks("Laticínios Exemplo");
  expect(
    productRows("Laticínios Exemplo").filter((row) =>
      row.startsWith("Coalhada"),
    ),
  ).toEqual(["Coalhada|g|-|t"]);
});

test("F-08. Another package from the supplier, and one undo for both", async () => {
  await open("Laticínios Exemplo");
  const newBox = async () => {
    await link("Colocar produto").click();
    await button("Ovo").click();
    await button("Outra embalagem").click();
    await asks("Em que outra embalagem ele chega?");
    await button("Pacote").click();
    await button("O produto direto").click();
    await page.getByLabel("Quantidade", { exact: true }).fill("6");
    await button("Continuar").click();
    await expectMessage(page, "“Ovo” entrou na lista de “Laticínios Exemplo”.");
    await asks("Laticínios Exemplo");
  };
  await newBox();
  await undo();
  await expectMessage(page, "“Pacote” saiu deste insumo.");
  await expect(products()).not.toContainText("Ovo");
  const packs = () =>
    query(`select quantity::int, archived_at is null from public.item_packages
      where item_id = '${EGGS}' and name = 'Pacote' order by created_at`);
  expect(packs()).toEqual(["6|f"]);
  await newBox();
  expect(packs()).toEqual(["6|f", "6|t"]);
  await expect(products()).toContainText("Pacote");
});

test("F-09. An archived ingredient stays in the list with a mark, and is not offered", async () => {
  await page.goto(`${ITEMS}/${BANANA}`);
  await button("Arquivar insumo").click();
  await expectMessage(page, "“Banana” arquivado.");
  await open("Atacado Exemplo");
  await expect(page.getByText("Insumo arquivado")).toHaveCount(2);
  await link("Colocar produto").click();
  await expect(button("Ovo")).toBeVisible();
  await expect(button("Banana")).toHaveCount(0);

  await page.goto(`${ITEMS}/arquivados`);
  await button("Trazer de volta Banana").click();
  await expectMessage(page, "“Banana” voltou.");
  await open("Atacado Exemplo");
  await expect(products()).toContainText("Banana");
  await expect(page.getByText("Insumo arquivado")).toHaveCount(0);
});

test("F-09b. A package taken out: the item warns first, and the product stays with a mark", async () => {
  await page.goto(`${ITEMS}/${EGGS}`);
  await expectMessage(
    page,
    "Laticínios Exemplo vende nesta embalagem: se tirar, o produto fica na lista dele marcado “Embalagem arquivada”.",
  );
  await button("Tirar esta embalagem Pacote").click();
  await expectMessage(page, "“Pacote” saiu deste insumo.");
  await open("Laticínios Exemplo");
  await expect(products()).toContainText("Embalagem arquivada");

  // F-08 left another one out: told apart by its quantity.
  query(`update public.item_packages set quantity = 5
         where item_id = '${EGGS}' and name = 'Pacote' and id not in (
           select package_id from public.supplier_items
           where package_id is not null and archived_at is null);`);
  await page.goto(`${ITEMS}/${EGGS}?passo=embalagens-tiradas`);
  await button("Trazer de volta Pacote, 6 unidades").click();
  await expectMessage(page, "“Pacote” voltou.");
  await open("Laticínios Exemplo");
  await expect(page.getByText("Embalagem arquivada")).toHaveCount(0);
});

test("F-10. A supplier gets another name, and an archived one keeps its list", async () => {
  await open("Laticínios Exemplo");
  await button("Mudar nome").click();
  const name = page.getByLabel("Nome da empresa", { exact: true });
  await name.fill("Atacado Exemplo");
  await button("Salvar").click();
  await expectMessage(page, "Você já tem “Atacado Exemplo”.");
  await name.fill("Queijos Exemplo");
  await button("Salvar").click();
  await asks("Queijos Exemplo");
  await undo();
  await expectMessage(page, "Desfeito. O nome de antes voltou.");
  await asks("Laticínios Exemplo");

  await button("Arquivar fornecedor").click();
  await expectMessage(page, "“Laticínios Exemplo” arquivado.");
  // Its name is free meanwhile, and then it cannot come back.
  query(
    `insert into public.suppliers (company_id, name) values ('${F}', 'Laticínios Exemplo')`,
  );
  await page.goto(`${LIST}/arquivados`);
  await button(/^Trazer de volta Laticínios/).click();
  await expectMessage(
    page,
    "Já existe outro “Laticínios Exemplo” na lista. Arquive esse outro antes de trazer este de volta.",
  );
  query(
    `update public.suppliers set name = 'Outro Exemplo' where company_id = '${F}' and name = 'Laticínios Exemplo' and archived_at is null`,
  );
  await button(/^Trazer de volta Laticínios/).click();
  await expectMessage(page, "“Laticínios Exemplo” voltou.");
  const kept = productRows("Laticínios Exemplo").filter((row) =>
    row.endsWith("|t"),
  );
  await open("Laticínios Exemplo");
  await expect(products().getByRole("listitem")).toHaveCount(kept.length);
});

test("F-11. With no internet nothing typed is lost, and the page says what to do", async () => {
  await page.goto(`${LIST}/novo`);
  await page.getByLabel("Nome da empresa", { exact: true }).fill("Sem Rede");
  await page.route("**/*", (route) =>
    route.request().method() === "POST" ? route.abort() : route.fallback(),
  );
  await button("Salvar").click();
  await expectMessage(
    page,
    "Sem resposta da internet. Atualize a tela e confira a lista antes de tentar de novo.",
  );
  await expect(page.getByLabel("Nome da empresa", { exact: true })).toHaveValue(
    "Sem Rede",
  );
  await page.unroute("**/*");
  await button("Salvar").click();
  await expectMessage(page, "“Sem Rede” cadastrado.");
});

test("F-12. Before hydration the form still posts to the server action", async ({
  browser,
}) => {
  const context = await browser.newContext({
    storageState: await page.context().storageState(),
  });
  const slow = await context.newPage();
  await slow.route("**/_next/static/chunks/**/*.js", (route) => route.abort());
  await slow.goto(`${LIST}/novo`);
  await slow.getByLabel("Nome da empresa").fill("Feira Exemplo");
  await slow.getByRole("button", { name: "Salvar" }).click();
  await expect(slow.getByText("“Feira Exemplo” cadastrado.")).toBeVisible();
  expect(new URL(slow.url()).search).toBe("");
  await context.close();
});

test("F-13. Manager and chef have no screen, and their requests write nothing", async ({
  baseURL,
}) => {
  // Each action as the owner's phone sends it.
  await page.goto(`${LIST}/novo`);
  await page.getByLabel("Nome da empresa", { exact: true }).fill("Bebidas");
  const save = await capture(page, () => button("Salvar").click());
  await asks("Bebidas");
  await button("Mudar nome").click();
  await page.getByLabel("Nome da empresa", { exact: true }).fill("Bebidas 2");
  const rename = await capture(page, () => button("Salvar").click());
  await asks("Bebidas 2");
  const path = new URL(page.url()).pathname;
  await link("Colocar produto").click();
  await button("Ovo").click();
  const put = await capture(page, () => button("Caixa 12 bandejas").click());
  await expect(products().getByRole("listitem")).toHaveCount(1);
  await products().getByRole("link", { name: /^Ovo/ }).click();
  await button(/^Nome na nota/).click();
  await page.getByLabel("Nome na nota", { exact: true }).fill("OVO CX");
  const invoice = await capture(page, () => button("Salvar").click());
  await expect(button("Nome na nota OVO CX")).toBeVisible();
  const remove = await capture(page, () => button("Tirar da lista").click());
  await expectMessage(page, "“Ovo” saiu da lista.");
  const restore = await capture(page, undo);
  await expectMessage(page, "“Ovo” voltou para a lista.");
  const archive = await capture(page, () =>
    button("Arquivar fornecedor").click(),
  );
  await expectMessage(page, "“Bebidas 2” arquivado.");
  const bringBack = await capture(page, undo);
  await expectMessage(page, "“Bebidas 2” voltou.");
  const actions: Captured[] = [
    save,
    rename,
    put,
    invoice,
    remove,
    restore,
    archive,
    bringBack,
  ];

  const stored = () =>
    query(`select name, archived_at from public.suppliers where company_id = '${F}'
      union all
      select id || coalesce(invoice_name, ''), archived_at from public.supplier_items
      where company_id = '${F}' order by 1, 2`);
  const before = stored();

  for (const role of ["manager", "chef"]) {
    query(`update public.memberships set role = '${role}' where company_id = '${F}'
      and user_id = (select id from auth.users where email = 'e2e-f-equipe@restaurante-x.test')`);
    for (const screen of [LIST, `${LIST}/novo`, path, `${path}/colocar`]) {
      await team.page.goto(screen);
      await expectMessage(team.page, WRONG_ROLE);
      await expect(team.page.getByText("Bebidas")).toHaveCount(0);
    }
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
  expect(stored()).toEqual(before);

  // The owner's own request does work, so the refusals are about the role.
  expect((await replay(page.context().request, remove, [])).text).toContain(
    "saiu da lista",
  );
});
