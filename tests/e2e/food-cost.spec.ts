// The food cost between two closed counts (#72), end to end: what is missing
// and the tap that answers it, the ingredient that went to the bar, a staff
// meal and a courtesy with the taps counted, the question of the period, what
// is entered during the week, the role that has no screen, and the home that
// shows it (#107), on the computer and on the phone, and the sales of the
// period with the CMV (#113). Self-contained:
// its own company (Restaurant K) and e2e-k- accounts. Selectors by role, label
// and visible text; no fixed waits.
import {
  expect,
  request,
  test,
  type BrowserContext,
  type Locator,
  type Page,
} from "@playwright/test";
import { salesDays } from "../../modules/cmv/text.ts";
import { formatDay } from "../../modules/purchases/text.ts";
import { query, runFixture } from "./db.ts";
import {
  expectMessage,
  expectNoSideScroll,
  newPhone,
  note,
  signIn,
} from "./phone.ts";
import { capture, replay, type Captured } from "./replay.ts";

test.describe.configure({ mode: "serial" });

const K = "e2e00000-0000-0000-0000-000000000012";
const HOME = `/empresa/${K}`;
const row = (end: string) => `e2e00000-0000-4000-8000-00000000${end}`;
const OPENING = row("5001");
const CLOSING = row("5002");
const COST = `${HOME}/custo/${CLOSING}`;
const ENTRIES = `${HOME}/custo/lancamentos`;
const WRONG_ROLE = "Only the owner and admins can open this. Ask the owner.";

let page: Page;
let chef: { context: BrowserContext; page: Page };
let today: string;
let from: string;
let to: string;
// Every action of these screens, to be sent again by who may not.
const actions: Captured[] = [];

test.beforeAll(async ({ browser }) => {
  ({ page } = await newPhone(browser));
  chef = await newPhone(browser);
  await signIn(page, "e2e-k-dono@restaurante-x.test");
  await signIn(chef.page, "e2e-k-chef@restaurante-x.test");
  runFixture("e2e-food-cost.sql");
  [today] = query("select (now() at time zone 'America/Sao_Paulo')::date;");
  [from, to] = query(
    `select count_date from public.stock_counts where company_id = '${K}' order by count_date`,
  ).map((day) => formatDay(day, today));
});

test.afterAll(async () => {
  await page.context().close();
  await chef.context.close();
});

// --- helpers ----------------------------------------------------------------

let taps = 0;
let fields = 0;
const startCounting = () => ([taps, fields] = [0, 0]);
async function tap(target: Locator) {
  taps += 1;
  await target.click();
}
async function type(target: Locator, text: string) {
  await expect(target).toBeFocused();
  fields += 1;
  await target.fill(text);
}

const button = (name: string | RegExp) =>
  page.getByRole("button", { name, exact: true });
const link = (name: string | RegExp) =>
  page.getByRole("link", { name, exact: true });
const field = (label: string) => page.getByLabel(label, { exact: true });
const has = (text: string | RegExp) =>
  expect(page.getByText(text)).toBeVisible();
const asks = (title: string, on = page) =>
  expect(
    on.getByRole("heading", { level: 1, name: title, exact: true }),
  ).toBeVisible();
const list = (name: string) =>
  page.getByRole("list", { name, exact: true }).getByRole("listitem");
const lineOf = (name: string, text: string | RegExp) =>
  list(name).filter({ hasText: text });
// One number of the sum, by its label.
const sum = (label: string, value: string) =>
  expect(lineOf("The numbers", label)).toContainText(value);
const view = (name: "Total" | "Food" | "Beverage") =>
  page.getByRole("radio", { name, exact: true }).check();
// The number of the card, alone in its paragraph.
const sold = (value: string) =>
  expect(
    page.getByRole("paragraph").filter({
      hasText: new RegExp(`^${value.replace("R$ ", "R\\$\\s")}$`),
    }),
  ).toBeVisible();
const stored = () =>
  query(`
    select id, removed_at from public.stock_outflows where company_id = '${K}'
    union all
    select id, undone_at from public.stock_outflow_confirmations where company_id = '${K}'
    union all
    select id, removed_at from public.stock_count_lines where company_id = '${K}'
    union all
    select id, undone_at from public.food_cost_sales where company_id = '${K}'
    order by 1`);

// --- the home ---------------------------------------------------------------

const COMPUTER = { width: 1280, height: 800 };
const PHONE = { width: 390, height: 844 };
const region = (name: string) => page.getByRole("region", { name });
const table = (name: string) => page.getByRole("table", { name });
// The rows of a table, its column names left out.
const rowsOf = (name: string) =>
  table(name).getByRole("rowgroup").last().getByRole("row");
const rowOf = (name: string, first: string) =>
  table(name).getByRole("row", { name: new RegExp(`^${first}`) });

test("K-00. The home on the computer (#107): the money of the last period, what to do beside it, and what weighed most", async () => {
  // The same session, only wider: the Auth of the suite is at its limit.
  await page.setViewportSize(COMPUTER);
  await page.goto(HOME);
  await asks("Home");
  const cost = region("Food cost");
  const toDo = region("To do now");
  await expect(cost).toContainText(`From ${from} to ${to} · 7 days`);
  // Two ingredients have no value: no number is drawn, and the sentence says
  // what the rest adds up to. No percentage and no week before (R25).
  await expect(cost.getByText("No value yet")).toBeVisible();
  await expect(cost).toContainText(
    "Missing: the value of 2 ingredients. Without them, what was used from stock adds up to R$ 245.00.",
  );
  await expect(cost).not.toContainText("%");
  // By group, each with its status.
  await expect(rowOf("By group", "Food")).toContainText("No value");
  await expect(rowOf("By group", "Food")).toContainText("Missing");
  await expect(rowOf("By group", "Beverage")).toContainText("R$ 125.00");
  await expect(rowOf("By group", "Beverage")).toContainText("Estimated");
  // Cheese has no group, and none of it left the stock: no line for it.
  await expect(rowOf("By group", "No group")).toHaveCount(0);

  // What to do now sits beside the card, with what the number waits for.
  const left = (await cost.boundingBox())!;
  const right = (await toDo.boundingBox())!;
  expect(right.x).toBeGreaterThanOrEqual(left.x + left.width);
  expect(Math.abs(right.y - left.y)).toBeLessThan(4);
  const transfer = toDo.getByRole("link", {
    name: /^Add a transfer between kitchen and bar/,
  });
  await expect(transfer).toContainText(
    "Lime juice is beverage and uses Lime, which is food.",
  );
  await expect(transfer).toHaveAttribute("href", COST);
  const question = toDo.getByRole("link", { name: /^Is everything from/ });
  await expect(question).toContainText(
    `Is everything from ${from} to ${to} added?`,
  );
  await expect(question).toHaveAttribute("href", COST);

  // What weighed most: a table with its column names, most first, each row
  // with its status. What lost value (the juice that stayed) is not there.
  await expect(
    table("Ingredients that weighed most").getByRole("columnheader", {
      name: "Used",
      exact: true,
    }),
  ).toBeVisible();
  await expect(rowsOf("Ingredients that weighed most")).toHaveCount(3);
  for (const [n, name, group, value] of [
    [0, "Beer", "Beverage", "R$ 140.00"],
    [1, "Egg", "Food", "R$ 80.00"],
    [2, "Lime", "Food", "R$ 40.00"],
  ] as const) {
    const one = rowsOf("Ingredients that weighed most").nth(n);
    for (const text of [name, group, value])
      await expect(one).toContainText(text);
    await expect(
      one.getByText(/^(Real|Entered|Estimated)$/).filter({ visible: true }),
    ).toHaveCount(1);
  }
  await expectNoSideScroll(page, "home on the computer");

  // The phone: the same, in one column, and the table is a list.
  await page.setViewportSize(PHONE);
  const top = (await cost.boundingBox())!;
  const below = (await toDo.boundingBox())!;
  expect(below.y).toBeGreaterThanOrEqual(top.y + top.height);
  await expect(
    rowsOf("Ingredients that weighed most").first().getByText("Group:"),
  ).toBeVisible();
  await expectNoSideScroll(page, "home on the phone");

  // The two with no value are not hidden: one tap to what answers them.
  await link("2 ingredients with no value were left out. Tap to see.").click();
  await asks("Food cost");
  await expect(list("Missing for the numbers to add up")).toHaveCount(2);
});

// --- the period -------------------------------------------------------------

test("K-01. What is missing: one tap from the count, and one tap or a count for each answer", async () => {
  await page.goto(`${HOME}/estoque/${CLOSING}`);
  startCounting();
  await tap(link(`Food cost since ${from}`));
  await asks("Food cost");
  expect(taps).toBe(1);
  await has(`From ${from} to ${to} · 7 days`);
  await has(
    "Missing: the value of 2 ingredients. Without them, what was used from stock adds up to R$ 245.00.",
  );
  await has("R$ 80.00 of purchases that are not ingredients was left out.");
  await sum("Used", "No value");
  await expect(list("Missing for the numbers to add up")).toHaveCount(2);
  await expectNoSideScroll(page, "food cost");

  // Registered after the first count.
  await expect(
    lineOf("Missing for the numbers to add up", "Garlic"),
  ).toContainText(`Not in the count of ${from}. Tap to say if there was any.`);
  await button(/^Garlic/).click();
  await asks(`Was there any garlic on ${from}?`);
  await expectNoSideScroll(page, "the question of a day");
  await button("There was none").click();
  await expectMessage(page, `Garlic: none on ${from}.`);
  await expect(list("Missing for the numbers to add up")).toHaveCount(1);
  await has(
    "Missing: the value of 1 ingredient. Without it, what was used from stock adds up to R$ 265.00.",
  );
  await button("Undo").click();
  await expect(list("Missing for the numbers to add up")).toHaveCount(2);
  await button(/^Garlic/).click();
  actions.push(await capture(page, () => button("There was none").click()));
  await expect(list("Missing for the numbers to add up")).toHaveCount(1);

  // Archived before the last one, with some left: it is counted, and comes back.
  await button(/^Onion/).click();
  await asks(`Was any onion left on ${to}?`);
  await has(`Onion was not in the count of ${to}: it left the list before it.`);
  await button(/^Some was left/).click();
  await asks("Onion: how much is there?");
  await field("How many kilos").fill("1");
  await button("Save").click();
  await asks("Food cost");
  await expectMessage(page, "Added to the count.");
  await expect(list("Missing for the numbers to add up")).toHaveCount(0);
  await sum(`Stock on ${from}`, "R$ 208.00");
  await sum("Purchases", "+ R$ 250.00");
  await sum(`Stock on ${to}`, "− R$ 189.00");
  await sum("Used", "= R$ 269.00");
  await sold("R$ 269.00");
  await has("Estimated: is everything added? Answer below.");
});

test("K-02. The lemon that became juice: asked by the app, and entered with 2 taps and 1 field", async () => {
  await page.goto(COST);
  await has(
    "No staff meals, comps or transfers between kitchen and bar were added.",
  );
  await view("Food");
  await sold("R$ 144.00");
  await has(
    "Estimated: a transfer between kitchen and bar is not added. See below.",
  );
  await view("Beverage");
  await sold("R$ 125.00");
  await has(/^Lime juice is beverage and uses Lime, which is food\./);

  startCounting();
  await tap(link("Add lime"));
  await asks("How much lime went to the bar?");
  // Entered after the week ended, the day is the last one of it.
  await has(`Day ${to}`);
  await type(field("Quantity"), "3");
  await has("Read as 3 kg = 3,000 g");
  await expectNoSideScroll(page, "how much");
  actions.push(await capture(page, () => tap(button("Add"))));
  await asks("Food cost");
  await expectMessage(page, "Added: kitchen to bar, 3 kg of lime.");
  expect([taps, fields]).toEqual([2, 1]);
  note(`transfer: ${taps} taps, ${fields} field`);

  await expect(link("Add lime")).toHaveCount(0);
  await sum("Used", "= R$ 269.00");
  await view("Food");
  await sum("To the bar", "− R$ 15.00");
  await sold("R$ 129.00");
  await view("Beverage");
  await sum("From the kitchen", "+ R$ 15.00");
  await sold("R$ 140.00");
  await has("Is everything for this period added?");
});

test("K-03. A staff meal by its value: 4 taps and 1 field, and a courtesy by the ingredient", async () => {
  await page.goto(COST);
  startCounting();
  await tap(link("Add another"));
  await asks("What left the stock without being sold?");
  await has("What went bad does not go here.");
  await expectNoSideScroll(page, "the kinds");
  await tap(button(/^Staff meals/));
  await asks("How do you want to add it?");
  await tap(button(/^Value only, food/));
  await asks("How much did the food cost?");
  await has("What it cost the house, not the menu price.");
  // "Next" on the phone keyboard, with nothing typed: the cursor stays there.
  await page.keyboard.press("Enter");
  await has("Type how much it cost.");
  await type(field("Value"), "30");
  await tap(button("Add"));
  await expectMessage(page, "Added: staff meals, R$ 30.00.");
  expect([taps, fields]).toEqual([4, 1]);
  note(`staff meal: ${taps} taps, ${fields} field`);

  await link("Add another").click();
  await button(/^Comp/).click();
  await button(/^Choose the ingredient/).click();
  // Neither food nor beverage is not offered, and what is archived is gone.
  await expect(list("Ingredients")).toHaveCount(6);
  await expect(lineOf("Ingredients", "Detergent")).toHaveCount(0);
  await expect(
    lineOf("Ingredients", "Cheese").getByRole("link"),
  ).toHaveAttribute("href", `${HOME}/insumos/${row("5106")}?passo=grupo`);
  await field("Search by name").fill("bee");
  await button("Beer").click();
  await asks("How much beer left the stock?");
  await field("Quantity").fill("4");
  // The back button of the phone goes one question back.
  await page.goBack();
  await asks("Which ingredient?");
  await button("Beer").click();
  await field("Quantity").fill("4");
  await button("Add").click();
  await expectMessage(page, "Added: comp, 4 units of beer.");

  await sum("Staff meals", "− R$ 30.00");
  await sum("Comp", "− R$ 20.00");
  await sold("R$ 219.00");
  await view("Food");
  await sold("R$ 99.00");
  await view("Beverage");
  await sold("R$ 120.00");
});

test("K-04. Taking out, more than what left, and the answer of the period with its undo", async () => {
  await page.goto(COST);
  await button(/^See what was added/).click();
  await asks("What was added");
  await expect(list("Entries")).toHaveCount(3);
  await expectNoSideScroll(page, "the entries");
  const beer = lineOf("Entries", "4 units of beer");
  await expect(beer).toContainText("R$ 20.00");
  actions.push(
    await capture(page, () =>
      beer.getByRole("button", { name: "Remove" }).click(),
    ),
  );
  await expectMessage(page, "Entry removed.");
  await expect(list("Entries")).toHaveCount(2);
  actions.push(await capture(page, () => button("Undo").click()));
  await expectMessage(page, "The entry is back.");
  await expect(list("Entries")).toHaveCount(3);

  // 28 left the stock.
  await link("Add").click();
  await button(/^Comp/).click();
  await button(/^Choose the ingredient/).click();
  await button("Beer").click();
  await field("Quantity").fill("30");
  await button("Add").click();
  await has(
    "Estimated: more left without a sale than the stock lost. Check the entries.",
  );
  await button(/^Check the entries/).click();
  await expect(lineOf("Entries", "30 units of beer")).toContainText(
    "It is more than what was used from stock. Check it.",
  );
  await lineOf("Entries", "30 units of beer")
    .getByRole("button", { name: "Remove" })
    .click();
  await expect(list("Entries")).toHaveCount(3);

  await button("Back").click();
  await has("Is everything for this period added?");
  actions.push(await capture(page, () => button("That is all").click()));
  await expectMessage(page, "Period answered.");
  await has("Everything for this period is added.");
  await expect(page.getByText(/^Estimated:/)).toHaveCount(0);
  await sold("R$ 219.00");
  await button("Undo").click();
  await expectMessage(page, "The question is back.");
  await button("That is all").click();
  await has("Everything for this period is added.");

  // Answered, an entry that goes out says so.
  await button(/^See what was added/).click();
  await lineOf("Entries", "Staff meals")
    .getByRole("button", { name: "Remove" })
    .click();
  await expectMessage(
    page,
    "Entry removed. This period still says “That is all”.",
  );
  await button("Undo").click();
  await expect(list("Entries")).toHaveCount(3);
  await button("Back").click();
  actions.push(await capture(page, () => button("Change the answer").click()));
  await has("Is everything for this period added?");
});

// --- during the week --------------------------------------------------------

test("K-05. During the week, from Estoque: today is filled in, another day, and no internet", async () => {
  await page.goto(`${HOME}/estoque`);
  await link(/^Staff meals, comps and transfers/).click();
  await asks("Staff meals, comps and transfers");
  await has(`Since the count of ${to}`);
  await has("Nothing was added yet.");
  await expectNoSideScroll(page, "entries of the week");

  await link("Add").click();
  await button(/^Bar to kitchen/).click();
  await button(/^Choose the ingredient/).click();
  // Only what is of the bar, and what nobody said yet.
  await field("Search by name").fill("egg");
  await has("No beverage with this name.");
  await field("Search by name").fill("");
  await button("Beer").click();
  await asks("How much beer went to the kitchen?");
  await has(`Day ${formatDay(today, today)} (today)`);
  await field("Quantity").fill("2");
  await button("Change the day").click();
  await asks("On which day?");
  await button(/^Yesterday/).click();
  // What was typed stays.
  await expect(field("Quantity")).toHaveValue("2");

  await page.context().setOffline(true);
  await button("Add").click();
  await has("No internet. Nothing changed. Try again when it is back.");
  await page.context().setOffline(false);
  const sent = await capture(page, () => button("Add").click());
  await expectMessage(page, "Added: bar to kitchen, 2 units of beer.");
  await asks("Staff meals, comps and transfers");
  await expect(list("Entries")).toHaveCount(1);
  // No count closed the week, so it has no money yet, and nothing says it is
  // wrong.
  await expect(list("Entries")).toContainText("2 units of beer");
  await expect(list("Entries")).not.toContainText(/Missing/);

  // The answer got lost and the phone sends it again: it counts once.
  const before = stored();
  expect((await replay(page.context().request, sent, [])).text).toContain(
    "This was already added.",
  );
  expect(stored()).toEqual(before);

  // It is of the next period: this one did not change.
  await link(`See the food cost up to ${to}`).click();
  await sold("R$ 219.00");

  // A day of a closed period says that it counts there.
  await link("Add another").click();
  await button(/^Comp/).click();
  await button(/^Value only, beverage/).click();
  await button("Change the day").click();
  await button("Another day").click();
  await field("Day").fill(today);
  await button("Use this day").click();
  await has("This day is in another period, and counts in its cost.");
});

test("K-06. A count with no period, and the chef, who has no screen and writes nothing", async ({
  baseURL,
}) => {
  await page.goto(`${HOME}/custo/${OPENING}`);
  await has(/^This is the first count\./);
  await page.goto(`${HOME}/custo/${row("9999")}`);
  await has("This link is not for a count in your list.");
  await page.goto(`${HOME}/estoque/${OPENING}`);
  await has("Stock value");
  await expect(link(/^Food cost/)).toHaveCount(0);

  for (const screen of [COST, ENTRIES, `${HOME}/custo/lancar`]) {
    await chef.page.goto(screen);
    await expectMessage(chef.page, WRONG_ROLE);
    await expect(chef.page.getByText("Lime")).toHaveCount(0);
  }
  expect(actions).toHaveLength(6);
  const before = stored();
  for (const action of actions)
    expect((await replay(chef.context.request, action, [])).text).toContain(
      WRONG_ROLE,
    );
  const signedOut = await request.newContext({ baseURL });
  for (const action of actions)
    expect((await replay(signedOut, action, [])).redirect).toMatch(/^\/entrar/);
  await signedOut.dispose();
  expect(stored()).toEqual(before);
});

test("K-07. The home after the answers: every ingredient has a value, and the question of the period is one tap from it", async () => {
  await page.goto(HOME);
  const cost = region("Food cost");
  await sold("R$ 219.00");
  await expect(cost).toContainText("Estimated: is everything added?");
  await expect(cost).not.toContainText("below");
  await expect(rowOf("By group", "Food")).toContainText("R$ 99.00");
  await expect(rowOf("By group", "Beverage")).toContainText("R$ 120.00");
  await expect(rowsOf("Ingredients that weighed most")).toHaveCount(5);
  await expect(rowsOf("Ingredients that weighed most").nth(3)).toContainText(
    "Garlic",
  );
  await expect(page.getByText(/with no value w/)).toHaveCount(0);
  // The lemon was entered: only the question is left.
  const toDo = region("To do now");
  await expect(toDo.getByRole("link", { name: /^Add a transfer/ })).toHaveCount(
    0,
  );

  startCounting();
  await tap(toDo.getByRole("link", { name: /^Is everything from/ }));
  await asks("Food cost");
  await tap(button("That is all"));
  await expectMessage(page, "Period answered.");
  expect(taps).toBe(2);
  await page.goto(HOME);
  await sold("R$ 219.00");
  await expect(page.getByText(/^Estimated:/)).toHaveCount(0);
  await expect(
    toDo.getByRole("link", { name: /^Is everything from/ }),
  ).toHaveCount(0);
  await expectNoSideScroll(page, "home answered");
});

// --- the sales and the CMV (#113) ------------------------------------------

test("K-08. The sales of the period: typed from the home, split, undone, only the total in 3 taps, and who may not", async ({
  baseURL,
}) => {
  const [opening, closing] = query(
    `select count_date from public.stock_counts where company_id = '${K}' order by count_date`,
  );
  const days = salesDays({ openingId: OPENING, opening, closing }, today);
  await page.setViewportSize(COMPUTER);
  await page.goto(HOME);
  const cost = region("Food cost");
  const toDo = region("To do now");
  const typeSales = toDo.getByRole("link", {
    name: new RegExp(`^Type the sales from ${days}`),
  });
  await expect(
    cost.getByRole("link", { name: "Missing: the sales." }),
  ).toBeVisible();

  // Below the cost: asked once.
  await typeSales.click();
  await asks(`How much did the house sell from ${days}?`);
  await has("Without the service charge and the cover charge.");
  await field("Sales").fill("150");
  await button("Continue").click();
  await has(
    "The cost is more than the sales (146%). Check the total you typed.",
  );
  await field("Sales").fill("1,000");
  await expect(page.getByText(/^The cost is more/)).toHaveCount(0);
  // The button waits a second after a tap that sent nothing: "Next" on the
  // keyboard does not.
  await field("Sales").press("Enter");

  // Split: beverage is the rest.
  await asks("Split food and beverage?");
  await button("Split").click();
  await asks("How much was food?");
  await field("Food").fill("1,001");
  await button("Save").click();
  await has("The food is more than the total. Check both.");
  await field("Food").fill("600");
  await has("Beverage: R$ 400.00, the rest.");
  const saved = await capture(page, () => field("Food").press("Enter"));
  await expectMessage(page, "Sales saved.");
  await asks("Food cost");
  await sold("21.9%");
  await has("Sales: R$ 1,000.00.");
  await view("Food");
  await sold("16.5%");
  await view("Beverage");
  await sold("30.0%");
  await view("Total");
  await expect(link(/^Sales of the period/)).toContainText(
    "R$ 1,000.00: food R$ 600.00 and beverage R$ 400.00.",
  );

  // Undone: nothing typed again.
  await button("Undo").click();
  await expectMessage(page, "Sales undone.");
  await has("Missing: the sales.");

  // Only the total, from the home: 3 taps and 1 number.
  await page.goto(HOME);
  startCounting();
  await tap(typeSales);
  await type(field("Sales"), "1,095");
  await tap(button("Continue"));
  await tap(button("Only the total"));
  await expectMessage(page, "Sales saved.");
  expect([taps, fields]).toEqual([3, 1]);
  await sold("20.0%");
  await view("Food");
  await has("Split the sales to see it.");

  // Correcting opens the numbers of this period.
  await link(/^Sales of the period/).click();
  await asks(`How much did the house sell from ${days}?`);
  await expect(field("Sales")).toHaveValue("1095.00");

  // On the home: one line under the money, and nothing left to type.
  await page.goto(HOME);
  await expect(cost).toContainText("Food cost 20.0%");
  await expect(cost).toContainText("Sales: R$ 1,095.00.");
  await expect(typeSales).toHaveCount(0);
  await expectNoSideScroll(page, "home with the CMV");

  // A count that ends no period has no sales to type.
  await page.goto(`${HOME}/custo/${OPENING}/vendas`);
  await has(/^This count does not close a period/);

  // The chef has no screen and writes nothing, nor does who is signed out.
  await chef.page.goto(`${COST}/vendas`);
  await expectMessage(chef.page, WRONG_ROLE);
  const before = stored();
  expect((await replay(chef.context.request, saved, [])).text).toContain(
    WRONG_ROLE,
  );
  const signedOut = await request.newContext({ baseURL });
  expect((await replay(signedOut, saved, [])).redirect).toMatch(/^\/entrar/);
  await signedOut.dispose();
  expect(stored()).toEqual(before);
});
