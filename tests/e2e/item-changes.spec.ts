// Correcting a saved item and completing what is missing (#55), end to end:
// each answer on its own with its undo, two people on the same answer, the
// recipe unit, one more package, archived items, and the roles that may not
// write. Self-contained: its own company (Restaurant U) and e2e-j- accounts.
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

const WRONG_ROLE = "Only the owner and admins can open this. Ask the owner.";
const UNDONE = "Undone. The answer from before is back.";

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
  await pick(page, "Continue");
}

// The row of an answer on the item screen, which opens its question.
const ROWS: Record<string, string> = {
  "What ingredient is it?": "Name",
  "Is it food or beverage?": "Food or beverage",
  "How do you use it?": "How you use it",
  "How much does 1 unit weigh?": "Weight of 1 unit",
  "How many trays come in 1 box?": "1 box holds",
  "How many units come in 1 tray?": "1 tray holds",
  "In the stock count, what do you count it in?": "Counted in",
  "Before use, is any part thrown away?": "Thrown away",
};
const line = (page: Page, question: string) =>
  page.getByRole("main").getByRole("button", { name: ROWS[question] });

const backToList = (page: Page) =>
  header(page).getByRole("link", { name: "Ingredients" }).click();

const COUNTED = "In the stock count, what do you count it in?";
const LOSS = "Before use, is any part thrown away?";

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
  await expectMessage(page, "Saved.");
  await expect(line(page, question)).toContainText(after);
  const changed = stored();
  expect(changed).not.toEqual(start);
  await pick(page, "Undo");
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
  await tap(
    page.getByRole("link", { name: "Missing how much comes in 1 pack" }),
  );
  await asks(page, "How many units come in 1 pack?");
  await type(page, "Quantity", "8");
  await expectMessage(page, "Saved.");
  note(`one missing number, from the list: ${taps} taps and 1 typed answer`);
  expect(taps).toBe(2);
  await asks(page, "Bread");
  await expect(page.getByText("1 pack = 8 units.")).toBeVisible();
  await expectNoSideScroll(page, "item-screen");
  expect(packageRows(BREAD)).toEqual(["Pack|8|real|-"]);

  // Only the ones with something missing, and back to the same list.
  await page.goto(`/empresa/${U}`);
  await page.getByRole("link", { name: "Complete 2 ingredients" }).click();
  await expectMessage(page, "2 ingredients with something missing");
  await expect(page.getByText("Rice", { exact: true })).toHaveCount(0);
  await expectNoSideScroll(page, "items-missing");
  const missingIn = (name: string) =>
    page
      .getByRole("list", { name: "Ingredients" })
      .getByRole("listitem")
      .filter({ has: page.getByText(name, { exact: true }) })
      .getByRole("link", { name: "the loss" });
  await missingIn("Bread").click();
  await pick(page, "No, all of it is used");
  await expectMessage(page, "Saved.");
  await backToList(page);
  await expectMessage(page, "1 ingredient with something missing");
  await expect(page.getByText("Bread", { exact: true })).toHaveCount(0);
  await missingIn("Egg").click();
  await pick(page, "No, all of it is used");
  await backToList(page);
  await expectMessage(page, "Nothing missing now.");
  await pick(page, "Show all");
  await expect(page.getByRole("link", { name: "Bread" })).toBeVisible();
  await expect(page.getByText("something missing")).toHaveCount(0);
  await page.goto(`/empresa/${U}`);
  await expectMessage(page, "3 ingredients in the list.");
  await expect(page.getByRole("link", { name: "Complete" })).toHaveCount(0);
  await page.goto(LIST);
});

test("J-01b. An ingredient from before the question: two taps, nothing typed, and the undo leaves it with no answer", async () => {
  const { page } = phones.dono;
  query(`update public.items set item_group = null where id = '${RICE}';`);
  await page.goto(LIST);
  taps = 0;
  await tap(page.getByRole("link", { name: "Missing food or beverage, Rice" }));
  await asks(page, "Is it food or beverage?");
  await expectMessage(page, "If both, pick where you use it most.");
  await pick(page, "Food meat, rice, seasoning");
  await expectMessage(page, "Saved.");
  note(`one missing group, from the list: ${taps} taps`);
  expect(taps).toBe(2);
  expect(itemRow(RICE)[0]).toMatch(/^Rice\|food\|/);
  await pick(page, "Undo");
  await expectMessage(page, UNDONE);
  await expect(line(page, "Is it food or beverage?")).toContainText(
    "Not answered yet",
  );
  await expect(
    page.getByRole("main").getByText("Missing", { exact: true }),
  ).toBeVisible();
  expect(itemRow(RICE)[0]).toMatch(/^Rice\|-\|/);
  await line(page, "Is it food or beverage?").click();
  await pick(page, "Food meat, rice, seasoning");
  await expectMessage(page, "Saved.");
  await page.goto(LIST);
  await expect(page.getByRole("link", { name: /^Missing/ })).toHaveCount(0);
});

test("J-02. Each answer changes on its own, and each change is undone", async () => {
  const { page } = phones.dono;
  await page.getByRole("link", { name: "Egg" }).click();
  await asks(page, "Egg");
  const stored = () => itemRow(EGGS);
  const packages = () => packageRows(EGGS);

  // The name is also the title, so it is checked there.
  await line(page, "What ingredient is it?").click();
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue("Egg");
  await type(page, "Name", " bread ");
  await expectMessage(
    page,
    "You already have “Bread” in the list. Use another name, for example with the brand or the type.",
  );
  await type(page, "Name", "  White   egg ");
  await asks(page, "White egg");
  await pick(page, "Undo");
  await asks(page, "Egg");

  await changeAndUndo(
    page,
    "Is it food or beverage?",
    () => pick(page, "Something else cleaning, disposables"),
    "Food",
    "Something else",
    stored,
  );
  await changeAndUndo(
    page,
    "How much does 1 unit weigh?",
    async () => {
      await page
        .getByLabel("Weight or volume of 1 unit", { exact: true })
        .fill("50");
      await page.getByRole("checkbox", { name: "It is a guess" }).check();
      await pick(page, "Continue");
    },
    "Only needed if you buy it by the kilo",
    "50 g (guess)",
    stored,
  );
  await changeAndUndo(
    page,
    "How many trays come in 1 box?",
    async () => {
      await expect(page.getByLabel("Quantity", { exact: true })).toHaveValue(
        "12",
      );
      await type(page, "Quantity", "10");
    },
    "12 trays",
    "10 trays",
    packages,
  );
  await changeAndUndo(
    page,
    "How many units come in 1 tray?",
    () => pick(page, "Not sure"),
    "30 units",
    "Not sure",
    packages,
  );
  await changeAndUndo(
    page,
    COUNTED,
    () => pick(page, "Tray"),
    "Unit",
    "Tray",
    stored,
  );
  await changeAndUndo(
    page,
    LOSS,
    async () => {
      await pick(page, "Yes, I know the percentage");
      await type(page, "Percentage (%)", "5");
    },
    "Nothing, all of it is used",
    "5%",
    stored,
  );
});

test("J-03. Two people on the same answer: the second one sees the new answer and writes over nothing", async () => {
  const [first, second] = [phones.dono.page, phones.admin.page];
  const question = "How many units come in 1 tray?";
  for (const page of [first, second]) {
    await page.goto(`${LIST}/${EGGS}`);
    await line(page, question).click();
    await asks(page, question);
  }
  await type(first, "Quantity", "20");
  await expectMessage(first, "Saved.");
  await type(second, "Quantity", "24");
  await expectMessage(
    second,
    "Someone changed this answer before you. It is now “20 units”. Yours was not saved.",
  );
  await expect(line(second, question)).toContainText("20 units");
  await expectNoSideScroll(second, "item-conflict");
  expect(packageRows(EGGS)).toContain("Tray|20|real|-");

  // The second one may now change it, and then the undo of the first one
  // does not bring an old answer back over it.
  await line(second, question).click();
  await type(second, "Quantity", "24");
  await expectMessage(second, "Saved.");
  await pick(first, "Undo");
  await expectMessage(
    first,
    "Someone changed this answer before you. It is now “24 units”. Yours was not saved.",
  );
  expect(packageRows(EGGS)).toContain("Tray|24|real|-");
});

test("J-04. The recipe unit: locked with a package, free without one", async () => {
  const { page } = phones.dono;
  await page.goto(`${LIST}/${EGGS}`);
  await line(page, "How do you use it?").click();
  await expectMessage(
    page,
    "This ingredient has or had a package, a supplier, a stock count or a recipe, all in this measure. To change it, archive this ingredient and add it again.",
  );
  await expect(page.getByRole("button", { name: "By weight" })).toHaveCount(0);
  await pick(page, "Back");
  await asks(page, "Egg");

  await page.goto(`${LIST}/${RICE}`);
  await changeAndUndo(
    page,
    "How do you use it?",
    () => pick(page, "By the unit"),
    "By weight (g or kg)",
    "By the unit",
    () => itemRow(RICE),
  );
});

test("J-05. One more package reads as its own sentence, named by its quantity", async () => {
  const { page } = phones.dono;
  await page.goto(`${LIST}/${EGGS}`);
  await pick(page, "Another package");
  await asks(page, "In what other package does it arrive?");
  // The ones it has are offered in another size, and named by the quantity.
  await expect(
    page.getByRole("button", { name: "Box", exact: true }),
  ).toHaveCount(0);
  await expect(page.getByText("Other…", { exact: true })).toHaveCount(1);
  await expectNoSideScroll(page, "item-another-package");
  await pick(page, "Box of another size");
  await asks(page, "What comes inside 1 box of another size?");
  await pick(page, "The product itself");
  await asks(page, "How many units come in 1 box of another size?");
  await type(page, "Quantity", "20");
  await expectMessage(page, "“Box of 20” added to this ingredient.");
  await expectMessage(page, "1 box = 12 trays = 288 units.");
  await expectMessage(page, "1 box of 20 = 20 units.");
  expect(packageRows(EGGS)).toEqual([
    "Box|12|real|Tray",
    "Box of 20|20|real|-",
    "Tray|24|real|-",
  ]);
});

const NAME_IT = "What do you call this package?";
const OTHER_BOX = async (page: Page) => {
  await pick(page, "Another package");
  await pick(page, "Box of another size");
  await pick(page, "The product itself");
};

test("J-05b. A name is asked only for “Not sure” or a repeated one, and says why", async () => {
  const { page } = phones.dono;
  // The same size again: the app has no other name to give.
  await OTHER_BOX(page);
  await type(page, "Quantity", "20");
  await asks(page, NAME_IT);
  await expectMessage(
    page,
    "This ingredient already has box of 20. Type another name for this one, for example with the brand or the supplier.",
  );
  await type(page, "Package name", "box");
  await expect(
    page.getByText("This ingredient already has box. Use another name"),
  ).toBeVisible();
  await type(page, "Package name", "Market box");
  await expectMessage(page, "“Market box” added to this ingredient.");
  expect(packageRows(EGGS)).toContain("Market box|20|real|-");
  await pick(page, "Undo");
  await expectMessage(page, "“Market box” removed from this ingredient.");

  await OTHER_BOX(page);
  await pick(page, "Not sure");
  await asks(page, NAME_IT);
  await expectMessage(
    page,
    "This ingredient already has box. Without the quantity, the app cannot name this one. Type a name, like “Small box”.",
  );
  await expectNoSideScroll(page, "item-package-name");
  await type(page, "Package name", "Small box");
  await expectMessage(page, "“Small box” added to this ingredient.");
  expect(packageRows(EGGS)).toContain("Small box|-|missing|-");
  await pick(page, "Undo");
  await expectMessage(page, "“Small box” removed from this ingredient.");
  expect(packageRows(EGGS)).toHaveLength(3);
});

const takeOut = (page: Page, name: string) =>
  pick(page, `Remove this package ${name}`);
const names = () => packageRows(EGGS).map((row) => row.split("|")[0]);

test("J-05c. A wrong quantity also corrects the name that says it, with one undo", async () => {
  const { page } = phones.dono;
  const edit = async (name: string, quantity: string) => {
    await page.getByRole("button", { name }).click();
    await type(page, "Quantity", quantity);
  };
  await edit("1 box of 20 holds", "36");
  await expectMessage(page, "Saved. The name is now “Box of 36”.");
  await expectMessage(page, "1 box of 36 = 36 units.");
  expect(packageRows(EGGS)).toContain("Box of 36|36|real|-");
  await pick(page, "Undo");
  await expectMessage(page, UNDONE);
  expect(packageRows(EGGS)).toContain("Box of 20|20|real|-");

  // A name written by hand stays.
  await edit("1 box holds", "10");
  await expectMessage(page, "Saved.");
  expect(packageRows(EGGS)).toContain("Box|10|real|Tray");
  await pick(page, "Undo");
  await expectMessage(page, UNDONE);
});

test("J-05d. A wrong package goes out in one tap, and comes back after the undo is gone", async () => {
  const { page } = phones.dono;
  await takeOut(page, "Box of 20");
  await expectMessage(page, "“Box of 20” removed from this ingredient.");
  expect(names()).toEqual(["Box", "Tray"]);
  await pick(page, "Undo");
  await expectMessage(page, "“Box of 20” is back.");
  expect(names()).toEqual(["Box", "Box of 20", "Tray"]);
  await takeOut(page, "Box of 20");
  await expectMessage(page, "“Box of 20” removed from this ingredient.");
  // Nothing was deleted.
  expect(
    query(`select count(*) from public.item_packages
      where item_id = '${EGGS}' and name = 'Box of 20'
        and quantity = 20 and archived_at is not null;`),
  ).toEqual(["1"]);

  await page.reload();
  await pick(page, "Removed packages");
  await asks(page, "Removed packages");
  await expectNoSideScroll(page, "item-packages-out");
  await pick(page, "Bring back Box of 20, 20 units");
  await expectMessage(page, "“Box of 20” is back.");
  await pick(page, "Back");
  await expectMessage(page, "1 box of 20 = 20 units.");
});

test("J-05e. A package in use does not go: it says where, and leads there", async () => {
  const { page } = phones.dono;
  query(`update public.items set count_package_id = (
           select id from public.item_packages
           where item_id = '${EGGS}' and name = 'Tray')
         where id = '${EGGS}';`);
  await page.goto(`${LIST}/${EGGS}`);
  await takeOut(page, "Tray");
  await asks(page, "“Tray” is still in use");
  await expectMessage(page, "You count the stock by tray.");
  await expectMessage(page, "It comes inside 1 box.");
  await expectNoSideScroll(page, "item-package-in-use");
  expect(names()).toContain("Tray");

  await pick(page, "Count in something else");
  await asks(page, COUNTED);
  await pick(page, "Unit");
  await expectMessage(page, "Saved.");
  await takeOut(page, "Tray");
  await expect(page.getByText("You count the stock")).toHaveCount(0);
  await pick(page, "Remove box");
  await expectMessage(page, "“Box” removed from this ingredient.");
  await takeOut(page, "Tray");
  await expectMessage(page, "“Tray” removed from this ingredient.");
  expect(names()).toEqual(["Box of 20"]);

  // The box brings the tray that is inside of it, and one undo takes both.
  await pick(page, "Removed packages");
  const back = "Bring back Box, 12 trays";
  await pick(page, back);
  await expectMessage(page, "“Box” and “Tray” are back.");
  expect(names()).toEqual(["Box", "Box of 20", "Tray"]);
  await pick(page, "Undo");
  await expectMessage(page, "“Box” and “Tray” removed from this ingredient.");
  expect(names()).toEqual(["Box of 20"]);

  // Not while its name is taken.
  query(`update public.item_packages set name = 'BOX'
         where item_id = '${EGGS}' and name = 'Box of 20';`);
  await pick(page, back);
  await expectMessage(
    page,
    "This ingredient already has another package named “BOX”. Remove that one before bringing this one back.",
  );
  expect(names()).toEqual(["BOX"]);
  query(`update public.item_packages set name = 'Box of 20'
         where item_id = '${EGGS}' and name = 'BOX';`);
  await pick(page, back);
  await expectMessage(page, "“Box” and “Tray” are back.");
});

test("J-05f. An old screen cannot take out what someone else started to use", async () => {
  const { page } = phones.dono;
  await page.goto(`${LIST}/${EGGS}`);
  await expect(
    page.getByRole("button", { name: "Remove this package Box of 20" }),
  ).toBeVisible();
  query(`update public.items set count_package_id = (
           select id from public.item_packages
           where item_id = '${EGGS}' and name = 'Box of 20')
         where id = '${EGGS}';`);
  await takeOut(page, "Box of 20");
  await expectMessage(
    page,
    "This package is in use in this ingredient. Tap remove again to see where.",
  );
  expect(names()).toContain("Box of 20");
  await takeOut(page, "Box of 20");
  await expectMessage(page, "You count the stock by box of 20.");
  query(
    `update public.items set count_package_id = null where id = '${EGGS}';`,
  );
});

test("J-06. A new package is refused when the recipe unit is no longer the one on the screen", async () => {
  const { page } = phones.dono;
  await page.goto(`${LIST}/${RICE}`);
  await pick(page, "Add package");
  await pick(page, "Bag");
  await asks(page, "How much comes in 1 bag?");
  // Meanwhile someone says that it goes into the recipe by volume.
  query(`update public.items set base_unit = 'ml' where id = '${RICE}';`);
  await type(page, "Quantity", "5");
  await expectMessage(
    page,
    "The measure of this ingredient changed to “By volume (ml or L)” while you answered. The package was not added. Add it again in the new measure.",
  );
  await expect(line(page, "How do you use it?")).toContainText(
    "By volume (ml or L)",
  );
  expect(packageRows(RICE)).toEqual([]);
});

test("J-07. The first weight survives closing the page, and an answer survives having no internet", async () => {
  const { context, page } = phones.dono;
  await page.goto(`${LIST}/${RICE}`);
  await line(page, LOSS).click();
  await pick(page, "I will weigh before and after");
  await page.getByLabel("Whole weight", { exact: true }).fill("2");
  await page.goto(`${LIST}/${RICE}`);
  await line(page, LOSS).click();
  await pick(page, "I will weigh before and after");
  await expect(page.getByLabel("Whole weight", { exact: true })).toHaveValue(
    "2",
  );
  await page.getByLabel("Clean weight", { exact: true }).fill("1.5");

  await context.setOffline(true);
  await pick(page, "Continue");
  await expectMessage(
    page,
    "No internet. Your answer was not saved. Answer again when it is back.",
  );
  await expect(page.getByLabel("Clean weight", { exact: true })).toHaveValue(
    "1.5",
  );
  await context.setOffline(false);
  await pick(page, "Continue");
  await expectMessage(page, "Saved.");
  await expect(line(page, LOSS)).toContainText("25%");
  expect(itemRow(RICE)).toEqual(["Rice|food|ml|-|-|25|real|-"]);
});

test("J-08. An archived item comes back, unless its name was taken", async () => {
  const { page } = phones.dono;
  await page.goto(`${LIST}/${RICE}`);
  await pick(page, "Archive ingredient");
  await expectMessage(page, "“Rice” archived.");
  await page.getByRole("link", { name: "See archived" }).click();
  await asks(page, "Archived ingredients");
  await expectNoSideScroll(page, "items-archived");
  const bringBack = page.getByRole("button", {
    name: "Bring back Rice",
    exact: true,
  });

  query(`insert into public.items
      (company_id, name, kind, item_group, base_unit, loss_percent, loss_status)
    values ('${U}', 'RICE', 'purchased', 'food', 'g', 0, 'informed');`);
  await bringBack.click();
  await expectMessage(
    page,
    "There is already another “RICE” in the list. Archive that one before bringing this one back.",
  );
  query(`update public.items set archived_at = now()
         where company_id = '${U}' and name = 'RICE';`);
  await bringBack.click();
  await expectMessage(page, "“Rice” is back.");
  await expect(bringBack).toHaveCount(0);
  await pick(page, "Undo");
  await expect(bringBack).toBeVisible();

  // An archived item cannot be changed by its address.
  await page.goto(`${LIST}/${RICE}`);
  await expectMessage(
    page,
    "This ingredient is archived. Bring it back to change an answer.",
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
      await expect(page.getByText("Egg", { exact: true })).toHaveCount(0);
    }
  }

  // Each action as the owner's phone sends it.
  const { page, api } = phones.dono;
  await page.goto(`${LIST}/${BREAD}`);
  await line(page, LOSS).click();
  await pick(page, "Yes, but not sure how much");
  await expectMessage(page, "Saved.");
  const undo = await capture(page, () => pick(page, "Undo"));
  await expectMessage(page, UNDONE);
  await line(page, LOSS).click();
  const change = await capture(page, () =>
    pick(page, "Yes, but not sure how much"),
  );
  await expectMessage(page, "Saved.");
  await undoNow(page);

  await pick(page, "Another package");
  await pick(page, "Bag");
  await pick(page, "The product itself");
  await page.getByLabel("Quantity", { exact: true }).fill("50");
  const add = await capture(page, () => pick(page, "Continue"));
  await expectMessage(page, "“Bag” added to this ingredient.");
  const remove = await capture(page, () => pick(page, "Undo"));
  await expectMessage(page, "“Bag” removed from this ingredient.");
  await pick(page, "Removed packages");
  const bringBack = await capture(page, () =>
    pick(page, "Bring back Bag, 50 units"),
  );
  await expectMessage(page, "“Bag” is back.");
  await pick(page, "Undo");
  await expectMessage(page, "“Bag” removed from this ingredient.");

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
  expect((await replay(api, change, [])).text).toContain("Saved.");
  await refuse([undo, remove, bringBack]);
  expect((await replay(api, undo, [])).text).toContain(UNDONE);
});

async function undoNow(page: Page) {
  await pick(page, "Undo");
  await expectMessage(page, UNDONE);
}
