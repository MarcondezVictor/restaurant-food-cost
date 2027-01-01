// Ingredient list and setup wizard (#53), end to end: a nested package with
// its taps counted, "Not sure" and the mark in the list, a draft that survives
// closing the page, saving without internet, an answer of the server lost on
// the way, "Correct", a repeated name, archive with undo, and the roles that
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
  "No internet. Your answers are kept on this phone. Tap “Looks right” again when it is back.";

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
  await pick(page, "Continue");
}

const inList = (page: Page, name: string) =>
  page
    .getByRole("list", { name: "Ingredients" })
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

const FOOD = "Food meat, rice, seasoning";
const BEVERAGE = "Beverage soda, beer, juice";

// Bought by weight, loose, nothing thrown away: the shortest item.
async function answerLoose(page: Page, name: string) {
  await type(page, "Name", name);
  await pick(page, FOOD);
  await pick(page, "By weight (g or kg)");
  await pick(page, "Loose, no package");
  await pick(page, "No, all of it is used");
  await asks(page, `Check: ${name}`);
}

// --- steps ------------------------------------------------------------------

test("I-01. Everyone signs in; the owner opens an empty list from the tab", async () => {
  for (const person of Object.keys(PEOPLE) as Person[])
    await signIn(phones[person].page, PEOPLE[person]);
  note(`psql: ${runFixture("e2e-items.sql") || "DO"}`);

  const { page } = phones.dono;
  await page.goto("/");
  await tabBar(page).getByRole("link", { name: "Ingredients" }).click();
  await asks(page, "Ingredients");
  await expectMessage(
    page,
    "No ingredients yet. Start with the ones you buy most.",
  );
  await expectNoSideScroll(page, "items-empty");
});

test("I-02. A box of eggs, package inside package, with the taps counted", async () => {
  const { page } = phones.dono;
  taps = 0;
  await tap(page.getByRole("link", { name: "Add ingredient" }));
  await asks(page, "What ingredient is it?");
  await expect(page.getByText("1 of 6", { exact: true })).toBeVisible();
  // The question has the whole screen.
  await expect(tabBar(page)).toBeHidden();
  await type(page, "Name", "  White   egg ");
  await asks(page, "Is it food or beverage?");
  await expect(page.getByText("1 of 6", { exact: true })).toBeVisible();
  await expectNoSideScroll(page, "items-group");
  await pick(page, FOOD);
  await asks(page, "How do you use it?");
  await pick(page, "By the unit");
  await asks(page, "How much does 1 unit weigh?");
  await pick(page, "Not sure");
  await asks(page, "How does it arrive?");
  await expectNoSideScroll(page, "items-arrives");
  await pick(page, "Box");
  await asks(page, "What comes inside 1 box?");
  // A package already in this item is not offered again.
  await expect(option(page, "Box")).toHaveCount(0);
  await pick(page, "Tray");
  await asks(page, "How many trays come in 1 box?");
  await type(page, "Quantity", "12");
  await asks(page, "What comes inside 1 tray?");
  await pick(page, "The product itself");
  await asks(page, "How many units come in 1 tray?");
  await type(page, "Quantity", "30");
  await asks(page, "In the stock count, what do you count it in?");
  await pick(page, "Tray");
  await asks(page, "Before use, is any part thrown away?");
  await pick(page, "No, all of it is used");
  await asks(page, "Check: White egg");
  await expect(page.getByText("1 box = 12 trays = 360 units.")).toBeVisible();
  await expectNoSideScroll(page, "items-check");
  await pick(page, "Looks right");
  await expectMessage(page, "“White egg” added.");
  note(`egg box with two levels: ${taps} taps and 3 typed answers`);
  expect(taps).toBe(13);
  expect(stored("White egg")).toEqual(["active|un|0|informed|2|Tray"]);
  expect(groupOf("White egg")).toEqual(["food"]);

  await page.getByRole("link", { name: "See the list" }).click();
  await expect(
    inList(page, "White egg").getByText("Counted by tray"),
  ).toBeVisible();
  // The weight of one egg is optional: nothing is marked as missing.
  await expect(
    inList(page, "White egg").getByText(/Falta|Missing/),
  ).toHaveCount(0);
});

test("I-03. Not sure: saved empty, as missing, and marked in the list", async () => {
  const { page } = phones.dono;
  await page.goto(NEW);
  await type(page, "Name", "Lettuce");
  await pick(page, FOOD);
  await pick(page, "By weight (g or kg)");
  await pick(page, "Other…");
  await type(page, "Package name", "Crate");
  await pick(page, "The product itself");
  await asks(page, "How much comes in 1 “Crate”?");
  await expectMessage(
    page,
    "Check the package. If it changes every time, go back and pick Loose.",
  );
  await pick(page, "Not sure");
  await pick(page, "Crate");
  await pick(page, "Yes, but not sure how much");
  await asks(page, "Check: Lettuce");
  await pick(page, "Looks right");
  await expectMessage(page, "“Lettuce” added.");
  expect(stored("Lettuce")).toEqual(["active|g|-|missing|1|Crate"]);

  await page.getByRole("link", { name: "See the list" }).click();
  const item = inList(page, "Lettuce");
  // One mark per item; it opens the first question with no answer.
  await expect(
    item.getByRole("link", { name: "Missing how much comes in 1 “Crate”" }),
  ).toBeVisible();
  await expectNoSideScroll(page, "items-list");

  await page.getByLabel("Search by name").fill("LÉTTUCE");
  await expect(inList(page, "White egg")).toHaveCount(0);
  await expect(item).toBeVisible();
});

test("I-04. The answers survive closing the page, and back goes to the question before", async () => {
  const { context } = phones.dono;
  const first = await context.newPage();
  await first.goto(NEW);
  await type(first, "Name", "Cheese");
  await pick(first, FOOD);
  await pick(first, "By weight (g or kg)");
  await pick(first, "Pack");
  await asks(first, "What comes inside 1 pack?");
  await first.goBack();
  await asks(first, "How does it arrive?");
  await expect(option(first, "Pack")).toHaveAttribute("aria-pressed", "true");
  await first.close();

  const { page } = phones.dono;
  await page.goto(NEW);
  await expectMessage(page, "Going on with “Cheese”.");
  await asks(page, "What comes inside 1 pack?");

  // Starting again can be undone.
  await pick(page, "Start again");
  await asks(page, "What ingredient is it?");
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue("");
  await pick(page, "Undo");
  await asks(page, "What comes inside 1 pack?");

  // What the app understood shows up under the number.
  await pick(page, "The product itself");
  await page.getByRole("radio", { name: "g", exact: true }).check();
  await page.getByLabel("Quantity", { exact: true }).fill("1,500");
  await expect(page.getByText("1,500 g", { exact: false })).toBeVisible();
  await pick(page, "Continue");
  await pick(page, "Pack");
  await pick(page, "I will weigh before and after");
  await page.getByLabel("Whole weight", { exact: true }).fill("2");
  await type(page, "Clean weight", "1.9");
  await expectMessage(page, "5% is thrown away.");
});

test("I-05. Correct changes one answer and keeps the others", async () => {
  const { page } = phones.dono;
  await pick(page, "Correct");
  await asks(page, "What do you want to correct?");
  await expectNoSideScroll(page, "items-correct");
  await page
    .getByRole("button", { name: "Before use, is any part thrown away?" })
    .click();
  await pick(page, "Yes, I know the percentage");
  await page.getByLabel("Percentage (%)", { exact: true }).fill("3");
  await page.getByRole("checkbox", { name: "It is a guess" }).check();
  await pick(page, "Continue");
  await asks(page, "Check: Cheese");
  await expect(page.getByText("3% is thrown away.")).toBeVisible();
  await expect(page.getByText("1 pack = 1.5 kg.")).toBeVisible();
});

test("I-06. Saving without internet keeps the answers; a second try saves once", async () => {
  const { context, page } = phones.dono;
  await context.setOffline(true);
  await pick(page, "Looks right");
  await expectMessage(page, OFFLINE);
  expect(stored("Cheese")).toEqual([]);
  await context.setOffline(false);
  await pick(page, "Looks right");
  await expectMessage(page, "“Cheese” added.");
  expect(stored("Cheese")).toEqual(["active|g|3|simulated|1|Pack"]);
});

test("I-07. Saved but the answer was lost: new answers are not taken as saved", async () => {
  const { page } = phones.dono;
  await pick(page, "Add another");
  await answerLoose(page, "Onion");

  // The server gets the request and saves; the phone never hears back.
  await page.route(`**${NEW}*`, async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    await route.fetch();
    await route.abort();
  });
  await pick(page, "Looks right");
  await expectMessage(page, OFFLINE);
  expect(stored("Onion")).toEqual(["active|g|0|informed|0|-"]);
  await page.unroute(`**${NEW}*`);

  await pick(page, "Correct");
  await page
    .getByRole("button", { name: "Before use, is any part thrown away?" })
    .click();
  await pick(page, "Yes, I know the percentage");
  await type(page, "Percentage (%)", "10");
  await pick(page, "Looks right");
  await asks(page, "This was already saved");
  await expectMessage(
    page,
    "“Onion” was already saved with the answers from before. The correction was not saved.",
  );
  await expectMessage(page, "All of it is used, nothing is thrown away.");
  await expect(page.getByText("“Onion” added.")).toHaveCount(0);
  await expectNoSideScroll(page, "items-already-saved");
  expect(stored("Onion")).toEqual(["active|g|0|informed|0|-"]);
});

test("I-08. A repeated name is said at the first question", async () => {
  const { page } = phones.dono;
  await pick(page, "Add another");
  await type(page, "Name", " white  EGG ");
  await expectMessage(
    page,
    "You already have “White egg” in the list. Use another name, for example with the brand or the type.",
  );
  await asks(page, "What ingredient is it?");
});

test("I-09. Archive in one tap, undo, and undo with the name taken", async () => {
  const { page } = phones.dono;
  await header(page).getByRole("link", { name: "Ingredients" }).click();
  await inList(page, "Onion").getByRole("link").click();
  await asks(page, "Onion");
  const archive = option(page, "Archive ingredient");
  await archive.click();
  await expectMessage(page, "“Onion” archived.");
  // The item stays on the screen, as archived, with the undo.
  await expectMessage(
    page,
    "This ingredient is archived. Bring it back to change an answer.",
  );
  await pick(page, "Undo");
  await expect(archive).toBeVisible();
  expect(stored("Onion")).toEqual(["active|g|0|informed|0|-"]);

  await archive.click();
  await expectMessage(page, "“Onion” archived.");
  // Meanwhile someone else registers the same name.
  query(`insert into public.items
      (company_id, name, kind, item_group, base_unit, loss_percent, loss_status)
    values ('${V}', 'Onion', 'purchased', 'food', 'g', 0, 'informed');`);
  await pick(page, "Undo");
  await expectMessage(
    page,
    "There is already another “Onion” in the list. Archive that one before bringing this one back.",
  );
  expect(stored("Onion").sort()).toEqual([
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
      await expect(page.getByText("White egg")).toHaveCount(0);
    }
  }

  const { page, api } = phones.dono;
  await page.goto(NEW);
  await answerLoose(page, "Tomato");
  const save = await capture(page, () => pick(page, "Looks right"));
  await expectMessage(page, "“Tomato” added.");
  const [tomato] = query(
    `select id from public.items where company_id = '${V}' and name = 'Tomato';`,
  );
  await page.getByRole("link", { name: "See the list" }).click();
  await inList(page, "Tomato").getByRole("link").click();
  const archive = await capture(page, () => pick(page, "Archive ingredient"));
  await expectMessage(page, "“Tomato” archived.");
  const restore = await capture(page, () => pick(page, "Undo"));
  await expectMessage(page, "“Tomato” is back.");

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
          field("id", tomato),
          field("id", `e2e00000-0000-4000-8000-00000000000${at}`),
        ],
        [field("name", "Tomato"), field("name", `Tomato ${one.who}`)],
      ]),
    );
    expect(stored(`Tomato ${one.who}`), one.who).toEqual([]);
    refused(await replay(one.api, archive, []));
    expect(stored("Tomato")[0], one.who).toMatch(/^active/);
    note(`${one.who}: save and archive refused`);
  }

  // The same request works for the owner, so the refusals above are about
  // the role. Then only the undo is left to refuse.
  expect((await replay(api, archive, [])).text).toContain("archived");
  for (const one of people) {
    await replay(one.api, restore, []);
    expect(stored("Tomato")[0], one.who).toMatch(/^archived/);
  }
});

test("I-11. The second tap of a double tap does not answer the next question", async () => {
  const { page } = phones.dono;
  await page.goto(NEW);
  await type(page, "Name", "Juice");
  await pick(page, BEVERAGE);
  await pick(page, "By volume (ml or L)");
  await expectMessage(
    page,
    "Does the weight change every time, like a bunch, a cut or a box of meat? Pick Loose.",
  );
  await pick(page, "Box");
  // On a short screen "Bottle" sits where "Not sure" will be.
  const full = page.viewportSize()!;
  await page.setViewportSize({ ...full, height: 550 });
  // The delay counts twice between the two clicks: 60, 120 and 200 ms.
  for (const delay of [30, 60, 100]) {
    await asks(page, "What comes inside 1 box?");
    const tapped = (await option(page, "Bottle").boundingBox())!;
    await option(page, "Bottle").click({ clickCount: 2, delay });
    // Enabled again: the wait is over and the second tap changed nothing.
    await expect(option(page, "Not sure")).toBeEnabled();
    await asks(page, "How many bottles come in 1 box?");
    // The test means something only while the tap lands on "Not sure".
    const unknown = (await option(page, "Not sure").boundingBox())!;
    const y = tapped.y + tapped.height / 2;
    expect(y).toBeGreaterThan(unknown.y);
    expect(y).toBeLessThan(unknown.y + unknown.height);
    await pick(page, "Back");
  }
  await page.setViewportSize(full);
  await page.goto(NEW);
  await pick(page, "Start again");
  await asks(page, "What ingredient is it?");
});

test("I-12. Weighing: the first weight survives closing the page, and a dot is the decimal point", async () => {
  const { page } = phones.dono;
  await answerLoose(page, "Beef");
  await pick(page, "Correct");
  await page
    .getByRole("button", { name: "Before use, is any part thrown away?" })
    .click();
  await pick(page, "I will weigh before and after");
  await page.getByLabel("Whole weight", { exact: true }).fill("1.500");
  await page.goto(NEW);
  await asks(page, "Weigh it before and after cleaning.");
  await expect(page.getByLabel("Whole weight", { exact: true })).toHaveValue(
    "1.500",
  );
  await page.getByLabel("Clean weight", { exact: true }).fill("0.900");
  await expectMessage(page, "Read as 1.5");
  await expectMessage(page, "Read as 0.9");
  await expectNoSideScroll(page, "items-weigh");
  await pick(page, "Continue");
  await expectMessage(page, "40% is thrown away.");

  // Made in house is another question about loss: only that one is asked.
  await pick(page, "Correct");
  await page.getByRole("button", { name: "What ingredient is it?" }).click();
  await page.getByRole("radio", { name: "Made in-house" }).check();
  await pick(page, "Continue");
  await asks(page, "Once ready, is any part thrown away?");
  await pick(page, "No, all of it is used");
  await asks(page, "Check: Beef");
});

test("I-13. Sold as it arrives: no weight and no loss asked, and changing it leaves nothing behind", async () => {
  const { page } = phones.dono;
  const RESALE = "I sell it as it arrives can, bottle";
  await page.goto(NEW);
  await pick(page, "Start again");
  // What is made in the house is not resold.
  await page.getByLabel("Name", { exact: true }).fill("Soda");
  await page.getByRole("radio", { name: "Made in-house" }).check();
  await pick(page, "Continue");
  await pick(page, BEVERAGE);
  await asks(page, "How do you use it?");
  await expect(option(page, "By the unit")).toBeVisible();
  await expect(option(page, RESALE)).toHaveCount(0);
  await header(page).getByRole("button", { name: "Back" }).click();
  await asks(page, "Is it food or beverage?");
  await header(page).getByRole("button", { name: "Back" }).click();
  await page.getByRole("radio", { name: "Bought" }).check();
  await pick(page, "Continue");

  // By the unit with a weight, then back and changed.
  await pick(page, "By the unit");
  await type(page, "Weight or volume of 1 unit", "350");
  await asks(page, "How does it arrive?");
  await header(page).getByRole("button", { name: "Back" }).click();
  await asks(page, "How much does 1 unit weigh?");
  await header(page).getByRole("button", { name: "Back" }).click();
  await pick(page, RESALE);
  await asks(page, "How does it arrive?");
  await pick(page, "Case");
  await pick(page, "The product itself");
  await type(page, "Quantity", "12");
  await pick(page, "Unit");
  await asks(page, "Check: Soda");
  await expect(page.getByText("1 case = 12 units.")).toBeVisible();
  await expect(page.getByText("It is a beverage.")).toBeVisible();

  // "Correct" has no weight and no loss.
  await pick(page, "Correct");
  const answers = page.getByRole("list", { name: "Answers" });
  await expect(answers).toContainText("I sell it as it arrives");
  await expect(answers).not.toContainText("How much does 1 unit weigh?");
  await expect(answers).not.toContainText("thrown away");
  await header(page).getByRole("button", { name: "Back" }).click();
  await pick(page, "Looks right");
  await expectMessage(page, "“Soda” added.");
  expect(stored("Soda")).toEqual(["active|un|0|informed|1|-"]);
  expect(groupOf("Soda")).toEqual(["beverage"]);
  expect(
    query(
      `select coalesce(unit_size::text, '-'), unit_size_status from public.items where company_id = '${V}' and name = 'Soda'`,
    ),
  ).toEqual(["-|missing"]);

  await page.getByRole("link", { name: "See the list" }).click();
  await expect(inList(page, "Soda").getByText(/Falta|Missing/)).toHaveCount(0);
  await inList(page, "Soda").getByRole("link").click();
  await asks(page, "Soda");
  await expect(
    option(page, "Weight of 1 unit Only needed if you buy it by the kilo"),
  ).toBeVisible();
  await expectNoSideScroll(page, "resale item");
});
