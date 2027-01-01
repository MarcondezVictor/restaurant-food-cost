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
const UNDONE = "Undone. The recipe is back as it was.";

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
  await asks(page, `How much “${name}” goes in?`);
  await type(page, "Quantity", text, unit);
  await pick(page, "Save");
  await expectMessage(page, `“${name}” went into the recipe.`);
}

const has = (page: Page, text: string) =>
  expect(page.getByRole("main").getByText(text, { exact: true })).toBeVisible();

const open = async (page: Page, itemId: string, name: string) => {
  await page.goto(`${LIST}/${itemId}`);
  await asks(page, name);
};

// The rows of "What is missing", which lead to the answer.
const gaps = (page: Page) =>
  page.getByRole("list", { name: "What is missing" }).getByRole("link");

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
    page.getByRole("link", { name: "Missing the recipe, White sauce" }),
  ).toHaveAttribute("href", `${LIST}/${SAUCE}/receita`);
  await tap(page.getByRole("link", { name: /^White sauce/ }));
  await has(page, "No cost yet. Say how it is made, and the app works it out.");
  await expectNoSideScroll(page, "preparation with no recipe");
  await tap(page.getByRole("link", { name: "Build the recipe" }));
  await asks(page, "How is it made?");
  await pick(page, /^I mix ingredients/);
  await asks(page, "What goes into “White sauce”?");
  await has(page, "No need for water.");
  // Nothing in it yet, so nothing to finish. And it cannot go into itself.
  await expect(page.getByRole("button", { name: "That is all" })).toHaveCount(
    0,
  );
  await expect(page.getByRole("button", { name: "White sauce" })).toHaveCount(
    0,
  );
  await add(page, "Milk", "8", "L");
  await add(page, "Butter", "600");
  await add(page, "Flour", "600");
  await expectNoSideScroll(page, "ingredients");
  await pick(page, "That is all");
  await asks(page, "How much does it make?");
  await type(page, "How much it makes", "7.2");
  await has(page, "Read as 7.2 kg = 7,200 g");
  await pick(page, "Save");
  await asks(page, "White sauce");
  note(`a mixture of 3: ${taps} taps and ${numbers} numbers`);
  // 12, and one more for the milk, said in L.
  expect(taps).toBe(13);
  expect(numbers).toBe(4);

  await has(page, "R$ 9.00 per kilo");
  await has(page, "Entered");
  await has(page, "The whole recipe costs R$ 64.80 and makes 7.2 kg.");
  const lines = page
    .getByRole("list", { name: "What goes in the recipe" })
    .getByRole("listitem");
  await expect(lines).toHaveText([
    /Milk.*8 L.*R\$.36\.00/,
    /Butter.*600 g.*R\$.25\.20/,
    /Flour.*600 g.*R\$.3\.60/,
  ]);
  await expectNoSideScroll(page, "recipe");
  expect(recipeRow(SAUCE)).toEqual(["7200|-|informed"]);
  expect(lineRows(SAUCE)).toEqual([
    "Milk|8000|informed|after|-",
    "Butter|600|informed|after|-",
    "Flour|600|informed|after|-",
  ]);
  // The undo of the last answer came along to this screen.
  await undoButton(page).click();
  await expectMessage(page, UNDONE);
  await expect(gaps(page)).toHaveText([
    "Missing: how much it makes. Without it, there is no cost.",
  ]);
  await gaps(page).click();
  await type(page, "How much it makes", "7.2");
  await pick(page, "Save");
  await has(page, "R$ 9.00 per kilo");
});

test("P-02. Correcting, taking out and bringing back an ingredient, from the screen of the preparation", async () => {
  const { page } = phones.dono;
  await open(page, SAUCE, "White sauce");
  await page.getByRole("link", { name: /^Milk/ }).click();
  await asks(page, "How much “Milk” goes in?");
  // It opens the way it was said.
  await expect(page.getByLabel("Quantity", { exact: true })).toHaveValue("8");
  await expect(
    page.getByRole("radio", { name: "L", exact: true }),
  ).toBeChecked();
  // Nothing is lost of the milk, so the cleaning is not asked.
  await expect(page.getByText("Already clean")).toHaveCount(0);
  await type(page, "Quantity", "10");
  await page.getByRole("checkbox", { name: "It is a guess" }).check();
  await pick(page, "Save");
  await asks(page, "White sauce");
  await expectMessage(page, "Saved.");
  await has(page, "Estimated: the quantity of “Milk” is a guess.");
  await undoButton(page).click();
  await expectMessage(page, UNDONE);
  await has(page, "R$ 9.00 per kilo");

  await page.getByRole("link", { name: /^Butter/ }).click();
  await pick(page, "Take out of the recipe");
  await expectMessage(page, "“Butter” left the recipe.");
  await expect(page.getByRole("link", { name: /^Butter/ })).toHaveCount(0);
  await undoButton(page).click();
  await expectMessage(page, UNDONE);
  await expect(page.getByRole("link", { name: /^Butter/ })).toBeVisible();
  expect(lineRows(SAUCE)).toHaveLength(3);

  // Looked for again, it opens what is already there.
  await page.getByRole("link", { name: "Add another ingredient" }).click();
  await page.getByRole("searchbox").fill("flo");
  await page
    .getByRole("button", { name: "Flour Already in the recipe · 600 g" })
    .click();
  await expect(page.getByLabel("Quantity", { exact: true })).toHaveValue("600");
  await expectNoSideScroll(page, "quantity");
});

test("P-03. A portioned piece, from the home: 7 taps or less, 2 numbers, and the trimming once", async () => {
  const { page } = phones.dono;
  await page.goto(`/empresa/${P}`);
  taps = 0;
  numbers = 0;
  await tap(tabBar(page).getByRole("link", { name: "Ingredients" }));
  await tap(page.getByRole("link", { name: /^Beef portion/ }));
  await tap(page.getByRole("link", { name: "Build the recipe" }));
  await pick(page, /^I cut or portion a piece/);
  await asks(page, "Which piece do you cut?");
  // Only what is bought, and no liquid.
  await expect(page.getByRole("button", { name: "Milk" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Cheese sauce/ })).toHaveCount(
    0,
  );
  await pick(page, "Beef piece");
  await asks(
    page,
    "How many portions came out of how many kilos of the piece?",
  );
  await type(page, "Piece, before cleaning", "10");
  await type(page, "Portions ready", "32");
  await has(page, "Each portion takes 312.5 g of the piece.");
  await has(
    page,
    "The cleaning is already in this count. No need to give the piece a loss for it.",
  );
  await expectNoSideScroll(page, "piece");
  await pick(page, "Save");
  await asks(page, "Beef portion");
  note(`a portioned piece: ${taps} taps and ${numbers} numbers`);
  expect(taps).toBeLessThanOrEqual(7);
  expect(numbers).toBe(2);
  // Not R$ 15.63: the 20% of loss of the piece is already in the 32.
  await has(page, "R$ 12.50 per unit");
  expect(lineRows(PORTION)).toEqual(["Beef piece|10000|informed|before|piece"]);
  expect(recipeRow(PORTION)).toEqual(["32|-|informed"]);

  // With the weight of one portion, the trimming can be said.
  await page
    .getByRole("link", { name: "How much does 1 portion weigh?" })
    .click();
  await page
    .getByLabel("Weight or volume of 1 unit", { exact: true })
    .fill("250");
  await pick(page, "Continue");
  await has(page, "Of 10 kg, 2 kg was trimmed off (20%).");
});

test("P-04. The yield of a piece opens both numbers, and they are corrected and undone together", async () => {
  const { page } = phones.dono;
  await open(page, PORTION, "Beef portion");
  await page.getByRole("link", { name: "Change how much it makes" }).click();
  await asks(
    page,
    "How many portions came out of how many kilos of the piece?",
  );
  const whole = page.getByLabel("Piece, before cleaning", { exact: true });
  await expect(whole).toHaveValue("10");
  await expect(page.getByLabel("Portions ready", { exact: true })).toHaveValue(
    "32",
  );
  await type(page, "Piece, before cleaning", "5");
  await has(
    page,
    "The portions weigh more than the piece. Check the two numbers.",
  );
  await expect(page.getByRole("button", { name: "Save anyway" })).toBeVisible();
  await type(page, "Piece, before cleaning", "12");
  await type(page, "Portions ready", "38");
  await pick(page, "Save");
  await has(page, "R$ 12.63 per unit");
  expect(lineRows(PORTION)).toEqual(["Beef piece|12000|informed|before|piece"]);
  await undoButton(page).click();
  await expectMessage(page, UNDONE);
  await has(page, "R$ 12.50 per unit");
  expect(recipeRow(PORTION)).toEqual(["32|-|informed"]);
});

// The fix of the review of #91. Without the two marks, the piece would come
// back as "after cleaning", and the portion would cost R$ 15.63.
test("P-05. Taking the piece out and undoing brings back the same cost", async () => {
  const { page } = phones.dono;
  await open(page, PORTION, "Beef portion");
  // Seasoning first: the recipe goes on after the piece is out.
  await page.getByRole("link", { name: "Add another ingredient" }).click();
  await add(page, "Flour", "500");
  await pick(page, "That is all");
  const cost = "R$ 12.59 per unit";
  await has(page, cost);
  const before = lineRows(PORTION);
  expect(before).toEqual([
    "Beef piece|10000|informed|before|piece",
    "Flour|500|informed|after|-",
  ]);

  await page.getByRole("link", { name: /^Beef piece/ }).click();
  await pick(page, "Take out of the recipe");
  await expectMessage(page, "“Beef piece” left the recipe.");
  expect(lineRows(PORTION)).toEqual(["Flour|500|informed|after|-"]);
  await undoButton(page).click();
  await expectMessage(page, UNDONE);
  await has(page, cost);
  expect(lineRows(PORTION)).toEqual(before);
  // It still knows its piece: the yield opens the two numbers.
  await page.getByRole("link", { name: "Change how much it makes" }).click();
  await asks(
    page,
    "How many portions came out of how many kilos of the piece?",
  );

  // Alone and by hand, the last one out leaves nothing, and it comes back too.
  await open(page, PORTION, "Beef portion");
  for (const name of [/^Flour/, /^Beef piece/]) {
    await page.getByRole("link", { name }).click();
    await pick(page, "Take out of the recipe");
    await expect(page.getByRole("link", { name })).toHaveCount(0);
  }
  await expect(
    page.getByRole("link", { name: "Build the recipe" }),
  ).toBeVisible();
  await undoButton(page).click();
  await has(page, "R$ 12.50 per unit");
});

test("P-06. A piece counted by unit asks how many pieces, and can be changed for another one", async () => {
  const { page } = phones.dono;
  await page.goto(`${LIST}/${FISH_STEAK}/receita`);
  await pick(page, /^I cut or portion a piece/);
  await pick(page, "Whole fish");
  await asks(page, "How many portions came out of how many pieces?");
  await type(page, "Pieces, before cleaning", "5");
  await type(page, "Portions ready", "20");
  await has(page, "Each piece makes 4 portions.");
  await pick(page, "Save");
  // 5 × 30.00 ÷ 20
  await has(page, "R$ 7.50 per unit");

  await page.getByRole("link", { name: /^Whole fish/ }).click();
  await pick(page, "Change the piece");
  await pick(page, "Beef piece");
  // The numbers of the fish are not the ones of the meat.
  await expect(
    page.getByLabel("Piece, before cleaning", { exact: true }),
  ).toHaveValue("");
  await pick(page, "Save");
  await has(page, "Type the number.");
  await type(page, "Piece, before cleaning", "0.8");
  await type(page, "Portions ready", "4");
  await pick(page, "Save");
  await has(page, "R$ 8.00 per unit");
  expect(lineRows(FISH_STEAK)).toEqual([
    "Beef piece|800|informed|before|piece",
  ]);
});

test("P-07. Closed halfway: what was answered is there, the cost is missing, and each gap leads to its answer", async () => {
  const { page } = phones.dono;
  await page.goto(`${LIST}/${CHEESE_SAUCE}/receita`);
  await pick(page, /^I mix ingredients/);
  await add(page, "Cheese", "300");
  // Nobody knows its loss, so it is asked how it is weighed.
  await pick(page, "Onion");
  await expect(
    page.getByRole("radio", { name: "Already clean" }),
  ).toBeChecked();
  await type(page, "Quantity", "100");
  await pick(page, "Save");
  await expectMessage(page, "“Onion” went into the recipe.");
  await pick(page, "Butter");
  await pick(page, "Not sure");
  await expectMessage(page, "“Butter” went into the recipe.");

  await page.goto("about:blank");
  await page.goto(LIST);
  // Done before: no mark. Only the first gap of each one is in the list.
  await expect(
    page.getByRole("link", { name: /^Missing .*, White sauce$/ }),
  ).toHaveCount(0);
  await page
    .getByRole("link", { name: "Missing how much it makes, Cheese sauce" })
    .click();
  await asks(page, "How much does it make?");
  await open(page, CHEESE_SAUCE, "Cheese sauce");
  await has(page, "The cost is not known yet.");
  await expect(gaps(page)).toHaveText([
    "Missing: how much of “Onion” is thrown away.",
    "Missing: how much “Butter” goes in.",
    "No price yet for 1 ingredient: “Cheese”. It shows up when you add its invoice.",
    "Missing: how much it makes. Without it, there is no cost.",
  ]);
  await expectNoSideScroll(page, "what is missing");

  await gaps(page).nth(2).click();
  await expect(page).toHaveURL(/\/compras\/lancar$/);
  await open(page, CHEESE_SAUCE, "Cheese sauce");
  await gaps(page).nth(1).click();
  await asks(page, "How much “Butter” goes in?");
  await type(page, "Quantity", "50");
  await pick(page, "Save");
  await expect(gaps(page)).toHaveCount(3);
  await gaps(page).nth(0).click();
  await asks(page, "Before use, is any part thrown away?");
  await pick(page, "No, all of it is used");
  await expectMessage(page, "Saved.");
  // The onion says where it goes.
  await page
    .getByRole("list", { name: "Goes into" })
    .getByRole("link", { name: "Cheese sauce 100 g" })
    .click();
  await asks(page, "Cheese sauce");
  await expect(gaps(page)).toHaveCount(2);
});

test("P-08. A loop is refused with the names, and nothing is saved", async () => {
  const { page } = phones.dono;
  await page.goto(`${LIST}/${CHEESE_SAUCE}/receita`);
  await add(page, "White sauce", "2", "kg");
  await page.goto(`${LIST}/${SAUCE}/receita`);
  await pick(page, /^Cheese sauce/);
  // Its loss is leftovers: how it is weighed is not asked.
  await expect(page.getByText("Already clean")).toHaveCount(0);
  await type(page, "Quantity", "100");
  await pick(page, "Save");
  await has(
    page,
    "“Cheese sauce” already has “White sauce”. One cannot go inside the other.",
  );
  await expect(page.getByLabel("Quantity", { exact: true })).toHaveValue("100");
  expect(lineRows(SAUCE)).toHaveLength(3);
});

test("P-09. The yield in pots: what the app understood, and a word when the pot changes", async () => {
  const { page } = phones.dono;
  await page.goto(`${LIST}/${SAUCE}/receita?passo=rende&de=insumo`);
  await page.getByRole("radio", { name: "Ladles" }).check();
  await type(page, "How much it makes", "120");
  await has(page, "Read as 120 ladles = 7.2 kg");
  await expectNoSideScroll(page, "yield");
  await page.getByRole("radio", { name: "Tubs" }).check();
  await type(page, "How much it makes", "2");
  await pick(page, "Save");
  await has(page, "The whole recipe costs R$ 64.80 and makes 2 tubs (8 kg).");
  expect(recipeRow(SAUCE)).toEqual(["2|Tub|informed"]);
  await has(
    page,
    "The recipe yield is in this package. If you take it out, the yield still counts.",
  );

  await page.goto(`${LIST}/${SAUCE}?passo=quanto-${POT}`);
  await page.getByLabel("Quantity", { exact: true }).fill("5");
  await page.getByRole("radio", { name: "kg", exact: true }).check();
  await pick(page, "Continue");
  await expectMessage(
    page,
    "Saved. The recipe makes 2 tubs: before 8 kg, now 10 kg. Check it.",
  );
  await has(page, "R$ 6.48 per kilo");
  await undoButton(page).click();
  await has(page, "R$ 8.10 per kilo");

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
    await page.getByRole("button", { name: /^Milk/ }).click();
    await asks(page, "How much “Milk” goes in?");
  }
  await type(first, "Quantity", "9");
  await pick(first, "Save");
  await expectMessage(first, "Saved.");
  await type(second, "Quantity", "7");
  await pick(second, "Save");
  await expectMessage(
    second,
    "Someone else changed this recipe. Check it and answer again.",
  );
  await expect(second.getByRole("button", { name: "Milk 9 L" })).toBeVisible();
  expect(lineRows(SAUCE)[0]).toBe("Milk|9000|informed|after|-");

  // An undo that is already old is refused too.
  await second.getByRole("button", { name: "Milk 9 L" }).click();
  await type(second, "Quantity", "8.5");
  await pick(second, "Save");
  await expectMessage(second, "Saved.");
  await undoButton(first).click();
  await expectMessage(
    first,
    "Someone else changed this recipe. Check it and answer again.",
  );
  expect(lineRows(SAUCE)[0]).toBe("Milk|8500|informed|after|-");
});

test("P-11. With no internet the answer stays on the screen; saved but with no answer back, a second try saves nothing twice", async () => {
  const { page } = phones.dono;
  await page.goto(`${LIST}/${SAUCE}/receita?passo=quanto-${FLOUR}`);
  await page.getByLabel("Quantity", { exact: true }).fill("700");
  const isAction = (url: URL) => url.pathname.endsWith("/receita");
  await page.route(isAction, (route) =>
    route.request().method() === "POST" ? route.abort() : route.continue(),
  );
  await pick(page, "Save");
  const offline =
    "No answer from the internet. Your answer is still here. Try again when it is back.";
  await has(page, offline);
  await expect(page.getByLabel("Quantity", { exact: true })).toHaveValue("700");
  expect(lineRows(SAUCE)[2]).toBe("Flour|600|informed|after|-");

  // It gets there, and the answer is lost on the way back.
  await page.unroute(isAction);
  await page.route(isAction, async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    await route.fetch();
    await route.abort();
  });
  await pick(page, "Save");
  await expect
    .poll(() => lineRows(SAUCE)[2])
    .toBe("Flour|700|informed|after|-");
  await has(page, offline);
  await page.unroute(isAction);
  const version = () =>
    query(`select version from public.recipes where item_id = '${SAUCE}';`);
  const saved = version();
  await pick(page, "Save");
  await expectMessage(page, "Saved.");
  expect(version()).toEqual(saved);
});

test("P-12. A new ingredient from the recipe goes straight to how much of it, and a new preparation to its recipe", async () => {
  const { page } = phones.dono;
  await page.goto(`${LIST}/${CHEESE_SAUCE}/receita`);
  await page.getByRole("searchbox").fill("nutmeg");
  await page.getByRole("link", { name: "Add “nutmeg”" }).click();
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue("nutmeg");
  const register = async () => {
    await pick(page, /^Food/);
    await pick(page, "By weight (g or kg)");
  };
  await pick(page, "Continue");
  await register();
  await pick(page, "Loose, no package");
  await pick(page, "No, all of it is used");
  await pick(page, "Looks right");
  await asks(page, "How much “nutmeg” goes in?");
  await type(page, "Quantity", "2");
  await pick(page, "Save");
  await expectMessage(page, "“nutmeg” went into the recipe.");
  await header(page).getByRole("link", { name: "Cheese sauce" }).click();
  await asks(page, "Cheese sauce");

  await page.goto(`${LIST}/novo`);
  await page.getByLabel("Name", { exact: true }).fill("Cooked rice");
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
  await asks(page, "How is it made?");
});

test("P-13. Archived, an ingredient stays in the recipe with its price, and is not offered again", async () => {
  const { page } = phones.dono;
  query(`update public.items set archived_at = now() where id = '${FLOUR}';`);
  await open(page, SAUCE, "White sauce");
  await has(page, "700 g · Archived. Still counted at the last price.");
  await expect(gaps(page)).toHaveCount(0);
  await page.goto(`${LIST}/${CHEESE_SAUCE}/receita`);
  await page.getByRole("searchbox").fill("flour");
  await has(page, "No ingredient with this name.");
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
  // This one has a loss, so it is asked. Nobody changes it: "already clean".
  await type(dono, "Quantity", "500");
  const sent = await capture(dono, () => pick(dono, "Save"));
  await expectMessage(dono, "“Beef piece” went into the recipe.");
  // 0.5 × 40.00 ÷ 0.80
  await dono.goto(`${LIST}/${SAUCE}`);
  await expect(dono.getByRole("link", { name: /^Beef piece/ })).toBeVisible();
  await has(dono, "R$ 25.00");

  const undo = await capture(dono, async () => {
    await dono.getByRole("link", { name: /^Beef piece/ }).click();
    await pick(dono, "Take out of the recipe");
  });
  await expectMessage(dono, "“Beef piece” left the recipe.");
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
  await pick(page, "Onion");
  await type(page, "Quantity", "100");
  await page.getByRole("radio", { name: "Before cleaning" }).check();
  await pick(page, "Save");
  await expectMessage(page, "“Onion” went into the recipe.");
  await open(page, SAUCE, "White sauce");
  await expect(gaps(page)).toHaveCount(0);
  // Corrected, it opens with the answer that was given.
  await page.getByRole("link", { name: /^Onion/ }).click();
  await expect(
    page.getByRole("radio", { name: "Before cleaning" }),
  ).toBeChecked();
});
