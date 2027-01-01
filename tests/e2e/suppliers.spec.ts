// Suppliers and what each one sells (#60), end to end: names, products with
// the taps counted, loose by unit and by weight, a new ingredient and a new
// package from the supplier, what is archived, and the roles that may not
// write. Self-contained: its own company (Restaurant F) and e2e-f- accounts.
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

const WRONG_ROLE = "Only the owner and admins can open this. Ask the owner.";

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

const FOOD = "Food meat, rice, seasoning";
const BEVERAGE = "Beverage soda, beer, juice";

let taps = 0;

async function tap(target: Locator) {
  taps += 1;
  await target.click();
}

const button = (name: string | RegExp) =>
  page.getByRole("button", { name, exact: true });
const link = (name: string | RegExp) =>
  page.getByRole("link", { name, exact: true });
const products = () => page.getByRole("list", { name: "Products" });
const pick = (name: string) => tap(button(name));
const undo = () => button("Undo").click();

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
  await tap(link("Add product"));
  await asks("Which ingredient?");
  await pick(itemName);
  await asks("How does it arrive?");
  await pick(way);
}

async function newSupplier(name: string) {
  await page.goto(`${LIST}/novo`);
  await page.getByLabel("Company name", { exact: true }).fill(name);
  await button("Save").click();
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

test("F-01. Purchases opens the suppliers, and the first one is registered", async () => {
  await signIn(page, "e2e-f-dono@restaurante-x.test");
  await signIn(team.page, "e2e-f-equipe@restaurante-x.test");
  note(`psql: ${runFixture("e2e-suppliers.sql") || "DO"}`);

  await page.goto(`/empresa/${F}`);
  await tabBar(page).getByRole("link", { name: "Purchases" }).click();
  await asks("Compras");
  await link("Fornecedores").click();
  await asks("Suppliers");
  await expectMessage(
    page,
    "No suppliers yet. Start with who delivers every week.",
  );
  await link("Add supplier").click();
  await asks("Who sells to you?");

  const name = page.getByLabel("Company name", { exact: true });
  await button("Save").click();
  await expectMessage(page, "Type the name of the supplier.");
  await name.fill("Wholesale 11 91234-5678");
  await button("Save").click();
  await expectMessage(
    page,
    "This looks like a phone, CPF or CNPJ number. Type only the name of the company.",
  );
  await expect(name).toHaveValue("Wholesale 11 91234-5678");
  await name.fill("  Example   Wholesale ");
  await button("Save").click();
  await expectMessage(page, "“Example Wholesale” added.");
  await asks("Example Wholesale");
  await expectMessage(page, "No products yet. Add what they deliver most.");

  // The undo archives it, and the undo of that brings it back.
  await undo();
  await expectMessage(page, "“Example Wholesale” archived.");
  await asks("Suppliers");
  await undo();
  await expectMessage(page, "“Example Wholesale” is back.");
  await expect(link(/^Example Wholesale/)).toBeVisible();
  await expectNoSideScroll(page, "suppliers");
});

test("F-02. A repeated name says which supplier has it, in the list or in the archive", async () => {
  await newSupplier("example WHOLESALE");
  await expectMessage(page, "You already have “Example Wholesale”.");
  await link("Open this supplier").click();
  await asks("Example Wholesale");

  await button("Archive supplier").click();
  await expectMessage(page, "“Example Wholesale” archived.");
  await newSupplier("Example Wholesale");
  await expectMessage(
    page,
    "“Example Wholesale” is archived. Bring it back instead of adding another.",
  );
  await link("See archived").click();
  await button(/^Bring back Example Wholesale/).click();
  await expectMessage(page, "“Example Wholesale” is back.");
  await expectMessage(page, "No archived suppliers.");
  expect(
    query(`select count(*) from public.suppliers where company_id = '${F}'`),
  ).toEqual(["1"]);
});

test("F-03. Two products, three taps each and nothing typed", async () => {
  await open("Example Wholesale");
  taps = 0;
  await add("Egg", "Box 12 trays");
  await expectMessage(page, "“Egg” added to the list of “Example Wholesale”.");
  await asks("Example Wholesale");
  expect(taps).toBe(3);
  note(`one product: ${taps} taps`);

  await add("Mushroom", "Loose, by the kilo");
  await expect(products().getByRole("listitem")).toHaveText([
    /^EggBox$/,
    /^MushroomLoose, by the kilo$/,
  ]);

  // What is there cannot be picked again, and the house sauce is not bought.
  await link("Add product").click();
  await expect(button("House sauce")).toHaveCount(0);
  await button("Egg").click();
  await expect(button("Tray 30 units")).toBeEnabled();
  await expect(button("Box Already in the list")).toBeDisabled();
  await expectNoSideScroll(page, "how it arrives");

  // Undo takes out only the last one.
  await button("Tray 30 units").click();
  await expect(products().getByRole("listitem")).toHaveCount(3);
  await undo();
  await expectMessage(page, "“Egg” removed from the list.");
  await expect(products().getByRole("listitem")).toHaveCount(2);
});

test("F-04. By the unit and by the kilo, side by side, until the weight is known", async () => {
  await open("Example Wholesale");
  await add("Banana", "Loose, by the unit");
  await expect(products().getByRole("listitem")).toHaveCount(3);
  await add("Banana", "Loose, by the kilo");
  const byWeight = products()
    .getByRole("listitem")
    .filter({ hasText: "Loose, by the kilo · missing the weight of 1 unit" });
  await expect(byWeight).toBeVisible();

  // Neither is offered again.
  await link("Add product").click();
  await button("Banana").click();
  await expect(page.getByText("Already in the list")).toHaveCount(2);

  // The mark opens the question, and goes away with the answer.
  await open("Example Wholesale");
  await byWeight.getByRole("link", { name: /^Missing the weight/ }).click();
  await asks("How much does 1 unit weigh?");
  await page
    .getByLabel("Weight or volume of 1 unit", { exact: true })
    .fill("120");
  await button("Continue").click();
  await expectMessage(page, "Saved.");
  const sellers = page.getByRole("list", { name: "Sold by" });
  await expect(sellers.getByRole("listitem")).toHaveText([
    "Example WholesaleLoose, by the kilo",
    "Example WholesaleLoose, by the unit",
  ]);
  await sellers.getByRole("link").first().click();
  await asks("Banana");
  await expect(page.getByText(/missing the weight of 1 unit/i)).toHaveCount(0);
});

test("F-05. The recipe unit of what a supplier sells cannot change", async () => {
  await page.goto(`${ITEMS}/${MUSHROOM}?passo=receita`);
  await expectMessage(
    page,
    "This ingredient has or had a package, a supplier, a stock count or a recipe, all in this measure. To change it, archive this ingredient and add it again.",
  );

  // It changed while the person was answering: nothing goes in. The second
  // try is right.
  await open("Example Wholesale");
  await link("Add product").click();
  await button("Olive oil").click();
  await expect(button("Loose, by the kilo")).toBeVisible();
  query(`update public.items set base_unit = 'ml' where id = '${OIL}'`);
  await button("Loose, by the kilo").click();
  await expectMessage(
    page,
    "The measure of this ingredient changed while you answered. The product was not added. Add it again.",
  );
  expect(productRows("Example Wholesale").join()).not.toContain("Olive oil");
  await button("Loose, by the litre").click();
  await expectMessage(
    page,
    "“Olive oil” added to the list of “Example Wholesale”.",
  );
});

test("F-06. What was taken out comes back as the same product, with its invoice name", async () => {
  await open("Example Wholesale");
  await products()
    .getByRole("link", { name: /^Olive oil/ })
    .click();
  await asks("Olive oil");
  await button("Name on the invoice No name yet").click();
  await asks("How is it written on the invoice?");
  await page
    .getByLabel("Name on the invoice", { exact: true })
    .fill("OLIVE OIL EXV 1L");
  await button("Save").click();
  await expectMessage(page, "Saved.");
  await undo();
  await expectMessage(page, "Undone. The name from before is back.");
  await button("Name on the invoice No name yet").click();
  await page
    .getByLabel("Name on the invoice", { exact: true })
    .fill("OLIVE OIL EXV 1L");
  await button("Save").click();
  await expect(button("Name on the invoice OLIVE OIL EXV 1L")).toBeVisible();

  await button("Remove from the list").click();
  await expectMessage(page, "“Olive oil” removed from the list.");
  await asks("Example Wholesale");
  await undo();
  await expectMessage(page, "“Olive oil” is back in the list.");
  await expect(products()).toContainText("on the invoice: OLIVE OIL EXV 1L");

  // From "what left the list".
  await products()
    .getByRole("link", { name: /^Olive oil/ })
    .click();
  await button("Remove from the list").click();
  await expectMessage(page, "“Olive oil” removed from the list.");
  await link("See what left the list").click();
  await button(/^Bring back Olive oil/).click();
  await expectMessage(page, "“Olive oil” is back in the list.");

  // Put in again by hand. The app also takes a product out by itself, when
  // the unit changes at the same moment; "Add it again" finds that row.
  query(
    `update public.supplier_items set archived_at = now() where item_id = '${OIL}'`,
  );
  await open("Example Wholesale");
  await add("Olive oil", "Loose, by the litre");
  await expectMessage(
    page,
    "“Olive oil” added to the list of “Example Wholesale”.",
  );
  expect(
    productRows("Example Wholesale").filter((row) =>
      row.startsWith("Olive oil"),
    ),
  ).toEqual(["Olive oil|ml|OLIVE OIL EXV 1L|t"]);
});

test("F-07. A new ingredient from the supplier, closing the page halfway", async () => {
  await newSupplier("Example Dairy");
  await asks("Example Dairy");
  await link("Add product").click();
  await page
    .getByRole("searchbox", { name: "Search by name" })
    .fill("Crème fraîche");
  await expectMessage(page, "Tap the ingredient this supplier sells.");
  await expectMessage(page, "No ingredient with this name.");
  await link("Add “Crème fraîche”").click();
  await asks("What ingredient is it?");
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue(
    "Crème fraîche",
  );
  // A supplier only sells what is bought.
  await expect(page.getByText("Made in-house")).toHaveCount(0);
  await button("Continue").click();
  await button(FOOD).click();
  await button("By weight (g or kg)").click();
  await asks("How does it arrive?");
  const address = new URL(page.url()).pathname;

  // The half-finished one is only here: not in Ingredients, nor in another one.
  await page.goto(`${ITEMS}/novo`);
  await asks("What ingredient is it?");
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue("");
  await open("Example Wholesale");
  await link("Add product").click();
  await link("Add a new ingredient").click();
  await asks("What ingredient is it?");
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue("");

  await page.goto(address);
  await expectMessage(page, "Going on with “Crème fraîche”.");
  await asks("How does it arrive?");
  await button("Bag").click();
  await button("The product itself").click();
  await page.getByLabel("Quantity", { exact: true }).fill("500");
  await button("Continue").click();
  await button("Bag").click();
  await button("No, all of it is used").click();
  await button("Looks right").click();

  // In the list already, in the package that was just described.
  await expectMessage(
    page,
    "“Crème fraîche” added to the list of “Example Dairy”.",
  );
  expect(productRows("Example Dairy")).toEqual(["Crème fraîche|Bag|-|t"]);
});

// From a supplier with the new-item wizard open, up to "How do you use it?".
async function startItem(supplier: string, name: string, group = FOOD) {
  await open(supplier);
  await link("Add product").click();
  await link("Add a new ingredient").click();
  await page.getByLabel("Name", { exact: true }).fill(name);
  await button("Continue").click();
  await button(group).click();
  await asks("How do you use it?");
}

const RESALE = "I sell it as it arrives can, bottle";

test("F-07b. A pack of soda goes in by its outer package, and the undo leaves the ingredient", async () => {
  await startItem("Example Dairy", "Soda", BEVERAGE);
  await button(RESALE).click();
  await button("Case").click();
  await button("The product itself").click();
  await page.getByLabel("Quantity", { exact: true }).fill("12");
  await button("Continue").click();
  await button("Unit").click();
  await button("Looks right").click();
  await expectMessage(page, "“Soda” added to the list of “Example Dairy”.");
  await asks("Example Dairy");
  await expect(products()).toContainText("SodaCase");
  await undo();
  await expectMessage(page, "“Soda” removed from the list.");
  await expect(products()).not.toContainText("Soda");
  expect(productRows("Example Dairy")).toContain("Soda|Case|-|f");
  expect(
    query(
      `select item_group from public.items where company_id = '${F}' and name = 'Soda'`,
    ),
  ).toEqual(["beverage"]);
  await link("Add product").click();
  await expect(button("Soda")).toBeVisible();
});

test("F-07c. Loose: by weight and resold go straight in, and by the unit is asked", async () => {
  const added = (name: string) =>
    expectMessage(page, `“${name}” added to the list of “Example Dairy”.`);

  await startItem("Example Dairy", "Aged cheese");
  await button("By weight (g or kg)").click();
  await button("Loose, no package").click();
  await button("No, all of it is used").click();
  await button("Looks right").click();
  await added("Aged cheese");

  await startItem("Example Dairy", "Water", BEVERAGE);
  await button(RESALE).click();
  await button("Loose, no package").click();
  await button("Looks right").click();
  await added("Water");

  await startItem("Example Dairy", "Mango");
  await button("By the unit").click();
  await button("Not sure").click();
  await button("Loose, no package").click();
  await button("No, all of it is used").click();
  await button("Looks right").click();
  await expect(page).toHaveURL(/\/colocar\?insumo=/);
  await asks("How does it arrive?");
  await expect(header(page)).toContainText("Mango");
  await button("Loose, by the kilo").click();
  await added("Mango");
  const rows = productRows("Example Dairy");
  for (const row of ["Aged cheese|g|-|t", "Water|un|-|t", "Mango|g|-|t"])
    expect(rows).toContain(row);
});

test("F-07d. The ingredient is saved and the product fails: the question, with the reason", async () => {
  await startItem("Example Dairy", "Yogurt");
  await button("By volume (ml or L)").click();
  await button("Loose, no package").click();
  await button("No, all of it is used").click();
  await asks("Check: Yogurt");
  // The database refuses any product of this company for a moment.
  const block = "alter table public.supplier_items";
  query(
    `${block} add constraint e2e_block check (company_id <> '${F}') not valid`,
  );
  try {
    await button("Looks right").click();
    await asks("How does it arrive?");
    await expectMessage(
      page,
      "The ingredient was saved, but not added to the list. Could not save now. Try again.",
    );
  } finally {
    query(`${block} drop constraint if exists e2e_block`);
  }
  await button("Loose, by the litre").click();
  await expectMessage(page, "“Yogurt” added to the list of “Example Dairy”.");
  expect(
    query(
      `select count(*) from public.items where company_id = '${F}' and name = 'Yogurt'`,
    ),
  ).toEqual(["1"]);
});

test("F-07e. The answer is lost on the way: a second try makes one ingredient and one product", async () => {
  await startItem("Example Dairy", "Curd");
  await button("By weight (g or kg)").click();
  await button("Loose, no package").click();
  await button("No, all of it is used").click();
  await asks("Check: Curd");
  await page.route("**/insumo-novo*", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    await route.fetch();
    await route.abort();
  });
  await button("Looks right").click();
  await expect(page.getByText(/^No internet\./)).toBeVisible();
  await page.unroute("**/insumo-novo*");
  await button("Looks right").click();
  await expectMessage(page, "“Curd” added to the list.");
  await asks("Example Dairy");
  expect(
    productRows("Example Dairy").filter((row) => row.startsWith("Curd")),
  ).toEqual(["Curd|g|-|t"]);
});

test("F-08. Another package from the supplier, and one undo for both", async () => {
  await open("Example Dairy");
  const newBox = async () => {
    await link("Add product").click();
    await button("Egg").click();
    await button("Another package").click();
    await asks("In what other package does it arrive?");
    await button("Pack").click();
    await button("The product itself").click();
    await page.getByLabel("Quantity", { exact: true }).fill("6");
    await button("Continue").click();
    await expectMessage(page, "“Egg” added to the list of “Example Dairy”.");
    await asks("Example Dairy");
  };
  await newBox();
  await undo();
  await expectMessage(page, "“Pack” removed from this ingredient.");
  await expect(products()).not.toContainText("Egg");
  const packs = () =>
    query(`select quantity::int, archived_at is null from public.item_packages
      where item_id = '${EGGS}' and name = 'Pack' order by created_at`);
  expect(packs()).toEqual(["6|f"]);
  await newBox();
  expect(packs()).toEqual(["6|f", "6|t"]);
  await expect(products()).toContainText("Pack");
});

test("F-09. An archived ingredient stays in the list with a mark, and is not offered", async () => {
  await page.goto(`${ITEMS}/${BANANA}`);
  await button("Archive ingredient").click();
  await expectMessage(page, "“Banana” archived.");
  await open("Example Wholesale");
  await expect(page.getByText("Ingredient archived")).toHaveCount(2);
  await link("Add product").click();
  await expect(button("Egg")).toBeVisible();
  await expect(button("Banana")).toHaveCount(0);

  await page.goto(`${ITEMS}/arquivados`);
  await button("Bring back Banana").click();
  await expectMessage(page, "“Banana” is back.");
  await open("Example Wholesale");
  await expect(products()).toContainText("Banana");
  await expect(page.getByText("Ingredient archived")).toHaveCount(0);
});

test("F-09b. A package taken out: the item warns first, and the product stays with a mark", async () => {
  await page.goto(`${ITEMS}/${EGGS}`);
  await expectMessage(
    page,
    "Example Dairy sells in this package: if you remove it, the product stays in their list, marked “Package archived”.",
  );
  await button("Remove this package Pack").click();
  await expectMessage(page, "“Pack” removed from this ingredient.");
  await open("Example Dairy");
  await expect(products()).toContainText("Package archived");

  // F-08 left another one out: told apart by its quantity.
  query(`update public.item_packages set quantity = 5
         where item_id = '${EGGS}' and name = 'Pack' and id not in (
           select package_id from public.supplier_items
           where package_id is not null and archived_at is null);`);
  await page.goto(`${ITEMS}/${EGGS}?passo=embalagens-tiradas`);
  await button("Bring back Pack, 6 units").click();
  await expectMessage(page, "“Pack” is back.");
  await open("Example Dairy");
  await expect(page.getByText("Package archived")).toHaveCount(0);
});

test("F-10. A supplier gets another name, and an archived one keeps its list", async () => {
  await open("Example Dairy");
  await button("Change name").click();
  const name = page.getByLabel("Company name", { exact: true });
  await name.fill("Example Wholesale");
  await button("Save").click();
  await expectMessage(page, "You already have “Example Wholesale”.");
  await name.fill("Example Cheeses");
  await button("Save").click();
  await asks("Example Cheeses");
  await undo();
  await expectMessage(page, "Undone. The name from before is back.");
  await asks("Example Dairy");

  await button("Archive supplier").click();
  await expectMessage(page, "“Example Dairy” archived.");
  // Its name is free meanwhile, and then it cannot come back.
  query(
    `insert into public.suppliers (company_id, name) values ('${F}', 'Example Dairy')`,
  );
  await page.goto(`${LIST}/arquivados`);
  await button(/^Bring back Example Dairy/).click();
  await expectMessage(
    page,
    "There is already another “Example Dairy” in the list. Archive that one before bringing this one back.",
  );
  query(
    `update public.suppliers set name = 'Another Example' where company_id = '${F}' and name = 'Example Dairy' and archived_at is null`,
  );
  await button(/^Bring back Example Dairy/).click();
  await expectMessage(page, "“Example Dairy” is back.");
  const kept = productRows("Example Dairy").filter((row) => row.endsWith("|t"));
  await open("Example Dairy");
  await expect(products().getByRole("listitem")).toHaveCount(kept.length);
});

test("F-11. With no internet nothing typed is lost, and the page says what to do", async () => {
  await page.goto(`${LIST}/novo`);
  await page.getByLabel("Company name", { exact: true }).fill("No Network");
  await page.route("**/*", (route) =>
    route.request().method() === "POST" ? route.abort() : route.fallback(),
  );
  await button("Save").click();
  await expectMessage(
    page,
    "No answer from the internet. Refresh the page and check the list before trying again.",
  );
  await expect(page.getByLabel("Company name", { exact: true })).toHaveValue(
    "No Network",
  );
  await page.unroute("**/*");
  await button("Save").click();
  await expectMessage(page, "“No Network” added.");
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
  await slow.getByLabel("Company name").fill("Example Market");
  await slow.getByRole("button", { name: "Save" }).click();
  await expect(slow.getByText("“Example Market” added.")).toBeVisible();
  expect(new URL(slow.url()).search).toBe("");
  await context.close();
});

test("F-13. Manager and chef have no screen, and their requests write nothing", async ({
  baseURL,
}) => {
  // Each action as the owner's phone sends it.
  await page.goto(`${LIST}/novo`);
  await page.getByLabel("Company name", { exact: true }).fill("Drinks");
  const save = await capture(page, () => button("Save").click());
  await asks("Drinks");
  await button("Change name").click();
  await page.getByLabel("Company name", { exact: true }).fill("Drinks 2");
  const rename = await capture(page, () => button("Save").click());
  await asks("Drinks 2");
  const path = new URL(page.url()).pathname;
  await link("Add product").click();
  await button("Egg").click();
  const put = await capture(page, () => button("Box 12 trays").click());
  await expect(products().getByRole("listitem")).toHaveCount(1);
  await products().getByRole("link", { name: /^Egg/ }).click();
  await button(/^Name on the invoice/).click();
  await page.getByLabel("Name on the invoice", { exact: true }).fill("EGG BX");
  const invoice = await capture(page, () => button("Save").click());
  await expect(button("Name on the invoice EGG BX")).toBeVisible();
  const remove = await capture(page, () =>
    button("Remove from the list").click(),
  );
  await expectMessage(page, "“Egg” removed from the list.");
  const restore = await capture(page, undo);
  await expectMessage(page, "“Egg” is back in the list.");
  const archive = await capture(page, () => button("Archive supplier").click());
  await expectMessage(page, "“Drinks 2” archived.");
  const bringBack = await capture(page, undo);
  await expectMessage(page, "“Drinks 2” is back.");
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
      await expect(team.page.getByText("Drinks")).toHaveCount(0);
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
    "removed from the list",
  );
});
