// Stock counts (#67), end to end: the taps and the fields of 10 ingredients
// with one list, with three places, and building the places; a partial count,
// correcting, cancelling, the draft on the phone, no internet, two people at
// once, every warning, and the roles that may not write. Self-contained: its
// own company (Restaurant C) and e2e-c- accounts. Selectors by role, label and
// visible text; no fixed waits.
import { readFileSync } from "node:fs";
import {
  expect,
  request,
  test,
  type BrowserContext,
  type Locator,
  type Page,
} from "@playwright/test";
import { formatDay } from "../../modules/purchases/text.ts";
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

const C = "e2e00000-0000-0000-0000-000000000010";
const HOME = `/empresa/${C}`;
const STOCK = `${HOME}/estoque`;
const row = (end: string) => `e2e00000-0000-4000-8000-00000000${end}`;
const MILK = `${HOME}/insumos/${row("1004")}`;

const WRONG_ROLE = "Only the owner and admins can open this. Ask the owner.";
const OFFLINE =
  "No internet. What you counted is still on this phone. Try again when it is back.";

let page: Page;
let team: { context: BrowserContext; page: Page };
// Using the package of today, recorded in C-13 and sent again in C-15.
let recalculate: Captured;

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

const button = (name: string | RegExp, on = page) =>
  on.getByRole("button", { name, exact: true });
const link = (name: string | RegExp, on = page) =>
  on.getByRole("link", { name, exact: true });
const field = (label: string, on = page) =>
  on.getByLabel(label, { exact: true });
const undo = () => button("Undo").click();
// Visible only: on the phone the list of counts is also on the page of a
// count, hidden until the computer (ListDetail.tsx).
const has = (text: string | RegExp, on = page) =>
  expect(on.getByText(text).filter({ visible: true })).toBeVisible();
const rows = (list: string) =>
  page.getByRole("list", { name: list, exact: true }).getByRole("listitem");
// What was counted of each item: a table on the computer, a list on the phone
// (CountTable.tsx, issue 105).
const counted = () =>
  page
    .getByRole("table", { name: "Ingredients in the count" })
    .getByRole("row")
    .filter({ has: page.getByRole("cell") });
const countedRow = (name: string) =>
  counted().filter({
    has: page.getByRole("cell", { name: new RegExp(`^${name}`) }),
  });
const column = (name: string) =>
  page
    .getByRole("table", { name: "Ingredients in the count" })
    .getByRole("columnheader", { name, exact: true });
const COMPUTER = { width: 1280, height: 800 };
const PHONE = { width: 390, height: 844 };
async function hasCounted(name: string, ...texts: string[]) {
  for (const text of texts) await expect(countedRow(name)).toContainText(text);
}

const asks = (title: string, on = page) =>
  expect(
    on.getByRole("heading", { level: 1, name: title, exact: true }),
  ).toBeVisible();

// What is on the shelf: the name, each field, or null for "None left".
type Shelf = [name: string, ...typed: [label: string, text: string][]];
const SHELF: Record<string, Shelf> = {
  banana: ["Banana", ["How many units", "40"]],
  mushroom: ["Mushroom", ["How many kilos", "1.5"]],
  flour: ["Flour", ["Closed bags", "2"], ["Open or loose", "500"]],
  milk: ["Milk", ["Closed bottles", "6"]],
  butter: ["Butter", ["How many kilos", "2"]],
  sauce: ["White sauce", ["Closed tubs", "3"], ["Open or loose", "500"]],
  eggs: ["Egg", ["Closed trays", "4"]],
  bread: ["Bread", ["How many units", "60"]],
  cheese: ["Cheese"],
  soda: ["Soda", ["How many units", "48"]],
};
const {
  banana,
  mushroom,
  flour,
  milk,
  butter,
  sauce,
  eggs,
  bread,
  cheese,
  soda,
} = SHELF;

// One ingredient, on its own screen.
async function countOne([name, ...typed]: Shelf, done: string) {
  await asks(`${name}: how much is there?`);
  if (typed.length === 0) return tap(button("None left"));
  for (const [at, [label, text]] of typed.entries()) {
    if (at > 0) await next();
    await type(field(label), text);
  }
  await tap(button(done));
}

// One after the other, from "Count".
async function countAll(shelf: Shelf[]) {
  for (const [at, one] of shelf.entries())
    await countOne(one, at < shelf.length - 1 ? "Next" : "Done");
}

async function open(day: RegExp) {
  await page.goto(STOCK);
  await link("Count stock").click();
  await asks("The stock is for the end of which day?");
  await button(day).click();
}

// From the newest to the oldest: one that a later count started from stays.
const cancelAll = (which = "true") =>
  query(`do $$
    declare one uuid;
    begin
      for one in select id from public.stock_counts
        where company_id = '${C}' and cancelled_at is null and (${which})
        order by count_date desc
      loop
        update public.stock_counts set cancelled_at = now() where id = one;
      end loop;
    end $$`);
const RECENT = `finished_at is null
  or count_date >= (now() at time zone 'America/Sao_Paulo')::date - 1`;

// A new count of today, with the places of before.
async function openAgain() {
  cancelAll(RECENT);
  await open(/^Today/);
  await asks("Where will you count?");
}

// What is stored in the newest count: item, place and what was typed. Only
// the end of each chain: a correction stands in for the line it corrects.
const stored = (item: string) =>
  query(`
    select coalesce(p.name, '-'), string_agg(coalesce(k.name, 'loose') || '=' || a.quantity::float, ' ' order by k.name nulls last)
    from public.stock_count_lines l
    join public.items i on i.id = l.item_id
    left join public.stock_places p on p.id = l.place_id
    left join public.stock_count_amounts a on a.line_id = l.id and a.quantity is not null
    left join public.item_packages k on k.id = a.package_id
    where l.removed_at is null and i.name = '${item}'
      and not exists (select 1 from public.stock_count_lines n
        where n.replaces_id = l.id and n.removed_at is null)
      and l.count_id = (
      select id from public.stock_counts where company_id = '${C}'
        and cancelled_at is null order by created_at desc limit 1)
    group by l.id, p.name, p.position order by p.position nulls last`);

const place = (name: string, on = page) =>
  button(new RegExp(`^${name}`), on).click();

// The second person, in the count that is open.
async function teamOpens() {
  await team.page.goto(STOCK);
  await link("Go on counting", team.page).click();
  await asks("Where will you count?", team.page);
}

async function teamCounts(
  where: string,
  item: string,
  label: string,
  text: string,
) {
  await place(where, team.page);
  await button(new RegExp(`^${item}`), team.page).click();
  await field(label, team.page).fill(text);
  await button(/^(Next|Done)$/, team.page).click();
  // The next question, or the place again.
  await expect(
    team.page.getByRole("heading", {
      name: `${item}: how much is there?`,
    }),
  ).toHaveCount(0);
  const back = button("Back", team.page);
  await expect(back.or(button("Places", team.page))).toBeVisible();
  if (await back.isVisible()) await back.click();
  await button("Places", team.page).click();
  await asks("Where will you count?", team.page);
}

// --- taps -------------------------------------------------------------------

test("C-01. Ten ingredients in one list: 15 taps, 2 next keys and 11 fields", async () => {
  await signIn(page, "e2e-c-dono@restaurante-x.test");
  await signIn(team.page, "e2e-c-equipe@restaurante-x.test");
  note(`psql: ${runFixture("e2e-counts.sql") || "DO"}`);

  await page.goto(HOME);
  startCounting();
  await tap(tabBar(page).getByRole("link", { name: "Stock" }));
  await expectMessage(
    page,
    "No counts yet. Two counts and the purchases between them show the food cost.",
  );
  await tap(link("Count stock"));
  await asks("The stock is for the end of which day?");
  await tap(button(/^Today/));
  await asks("Count stock");
  await has("0 of 10 counted");
  await tap(button("Count"));
  // By name, as the list shows them.
  await countAll([
    banana,
    bread,
    butter,
    cheese,
    eggs,
    flour,
    milk,
    mushroom,
    soda,
    sauce,
  ]);
  await asks("Count stock");
  await has("10 of 10 counted");
  await expectNoSideScroll(page, "one list");
  await tap(button("Finish count"));
  await expectMessage(page, "Count finished. You counted everything.");
  note(`one list: ${JSON.stringify(count)}`);
  expect(count).toEqual({ taps: 15, fields: 11, next: 2 });

  await has("Complete. It is the stock at the end of that day.");
  await expect(counted()).toHaveCount(10);
  await hasCounted("Flour", "10.5 kg", "2 bags + 500 g");
  expect(stored("Flour")).toEqual(["-|Bag=2 loose=500"]);
  expect(stored("Cheese")).toEqual(["-|loose=0"]);
  // From here on it is the last count, of a week ago.
  query(`update public.stock_counts set count_date = count_date - 7
    where company_id = '${C}'`);
});

test("C-02. The first count by place builds the places: 33 taps, 2 next keys and 14 fields", async () => {
  await page.goto(HOME);
  startCounting();
  await tap(tabBar(page).getByRole("link", { name: "Stock" }));
  await expect(rows("Stock counts")).toHaveCount(1);
  await tap(link("Count stock"));
  await tap(button(/^Yesterday/));
  let isFirst = true;
  for (const [name, shelf] of [
    ["Walk-in cooler", [milk, cheese, butter, eggs]],
    ["Dry store", [flour, sauce, bread, banana]],
    ["Bar", [soda, mushroom]],
  ] as const) {
    await tap(
      button(
        isFirst ? "Kept in more than one place? Split by place" : "New place",
      ),
    );
    isFirst = false;
    await type(field("Place name"), name);
    await tap(button("Create place"));
    await asks(name);
    for (const one of shelf) {
      await tap(button(new RegExp(`^${one[0]}`)));
      await countOne(one, "Done");
      await asks(name);
    }
    await tap(button("Done"));
    await asks("Where will you count?");
  }
  await has("10 of 10 counted");
  await expect(button(/^No place yet/)).toHaveCount(0);
  await tap(button("Finish count"));
  await expectMessage(page, "Count finished. You counted everything.");
  note(`new places: ${JSON.stringify(count)}`);
  expect(count).toEqual({ taps: 33, fields: 14, next: 2 });
  expect(stored("Milk")).toEqual(["Walk-in cooler|Bottle=6"]);
});

test("C-03. Ten ingredients in three places: 20 taps, 2 next keys and 11 fields", async () => {
  await page.goto(HOME);
  startCounting();
  await tap(tabBar(page).getByRole("link", { name: "Stock" }));
  await tap(link("Count stock"));
  // Yesterday has one, and the question says so.
  await has("There is already a count for the end of");
  await expect(link("Open that count")).toBeVisible();
  await tap(button(/^Today/));
  for (const [name, shelf] of [
    ["Walk-in cooler", [milk, cheese, butter, eggs]],
    ["Dry store", [flour, sauce, bread, banana]],
    ["Bar", [soda, mushroom]],
  ] as const) {
    await tap(button(new RegExp(`^${name}`)));
    // The order it was first counted in.
    await expect(rows("Ingredients")).toHaveText(
      shelf.map((one) => new RegExp(`^${one[0]}Not counted`)),
    );
    await tap(button("Count"));
    await countAll([...shelf]);
    // The last one goes back to the places by itself.
    await asks("Where will you count?");
  }
  // On the computer the open count is a page beside the list (issue 105):
  // the main button at the top, and what was counted of each item in all of
  // its places, with no money: an open count has no value yet.
  await page.setViewportSize(COMPUTER);
  await has(
    "10 of 10 counted. The stock value shows when the count is finished.",
  );
  const finish = page
    .getByRole("main")
    .getByRole("button", { name: "Finish count", exact: true });
  await expect(finish).toBeInViewport({ ratio: 1 });
  expect((await finish.boundingBox())!.y).toBeLessThan(200);
  await expect(counted()).toHaveCount(10);
  await expect(column("Counted")).toBeVisible();
  await expect(column("Value")).toHaveCount(0);
  await hasCounted("Milk", "Walk-in cooler", "6 L", "6 bottles");
  await page.setViewportSize(PHONE);
  await tap(button("Finish count"));
  await expectMessage(page, "Count finished. You counted everything.");
  note(`three places: ${JSON.stringify(count)}`);
  expect(count).toEqual({ taps: 20, fields: 11, next: 2 });
});

// --- partial, corrected, cancelled ------------------------------------------

test("C-04. What is typed wrong says what to do, and the last count is only shown", async () => {
  await openAgain();
  // Nothing counted yet.
  await button("Finish count").click();
  await expectMessage(page, "Count at least one ingredient before finishing.");

  await place("Walk-in cooler");
  await button("Count").click();
  await asks("Milk: how much is there?");
  await has("Last time: 6 bottles, with no place, on");
  await expect(field("Closed bottles")).toHaveValue("");
  await button("Next").click();
  await expectMessage(
    page,
    "Type how much there is. If there is none, tap “None left”.",
  );
  await field("Closed bottles").fill("2.5");
  await page.keyboard.press("Enter");
  await expectMessage(
    page,
    "Count only the closed packages. What is open goes in the other field.",
  );
  await field("Closed bottles").fill("3");
  await field("Open or loose").fill("500");
  await expectMessage(page, "Read as 3 bottles + 500 ml = 3.5 L.");
  await page.keyboard.press("Enter");
  await asks("Cheese: how much is there?");
  await button("Skip").click();
  await asks("Butter: how much is there?");
  await field("How many kilos").fill("1500");
  await expectMessage(page, "Read as 1,500 kg = 1,500,000 g.");
  await page.getByText("g", { exact: true }).click();
  await expectMessage(page, "Read as 1,500 g = 1.5 kg.");
  await button("Next").click();

  // In two kinds of package.
  await asks("Egg: how much is there?");
  await button("It has another package").click();
  await field("Closed boxes").fill("1");
  await field("Closed trays").fill("3");
  await expectMessage(page, "Read as 1 box + 3 trays = 450 units.");
  await button("Next").click();
  await asks("Cheese: how much is there?");
  await button("Back").click();
  await has("3 of 4 counted");
  await button("Places").click();
  await asks("Where will you count?");
  await expect
    .poll(() => stored("Egg"))
    .toEqual(["Walk-in cooler|Box=1 Tray=3"]);
});

test("C-05. Closing with something missing, a size nobody knows, and correcting later", async () => {
  query(`update public.item_packages set quantity = null, quantity_status = 'missing'
    where id = '${row("1103")}'`);
  await page.reload();
  await place("Dry store");
  await button("Count").click();
  await asks("Flour: how much is there?");
  await field("Closed bags").fill("2");
  await has("Missing: how much comes in 1 bag. You can count it anyway");
  await button("Next").click();
  await button("Back").click();
  await button("Places").click();

  await button("Finish count").click();
  await asks("6 ingredients not counted");
  await has("The count is partial, and the food cost is estimated.");
  await expectNoSideScroll(page, "closing");
  // One of them from here, and back.
  await button(/^Cheese/).click();
  await button("None left").click();
  await asks("5 ingredients not counted");
  await button("Go back and count").click();
  await asks("Where will you count?");
  await button("Finish count").click();
  await button("Finish anyway").click();
  await expectMessage(
    page,
    "Count finished. It is partial: 5 ingredients not counted.",
  );

  await has("Partial, 5 not counted. It is the stock at the end of that day.");
  await expect(rows("Not counted")).toHaveCount(5);
  const flourRow = countedRow("Flour");
  await expect(flourRow).toContainText("Missing");
  await expect(flourRow).toContainText("Missing: how much comes in 1 bag.");
  await expectNoSideScroll(page, "closed");
  await button(/^Flour/).click();
  await link("Answer").click();
  await asks("How much comes in 1 bag?");
  await page.getByRole("textbox").fill("5");
  await button("Continue").click();
  await expect
    .poll(() =>
      query(
        `select quantity::float from public.item_packages where id = '${row("1103")}'`,
      ),
    )
    .toEqual(["5000"]);
  await page.goto(STOCK);
  await rows("Stock counts").first().getByRole("link").click();
  await hasCounted("Flour", "Dry store", "10 kg", "2 bags");

  // What was left can still be answered, and undone.
  await button(/^Banana/).click();
  await field("How many units").fill("12");
  await button("Save").click();
  await expectMessage(page, "Added to the count.");
  await has("Partial, 4 not counted.");
  await has(/^Dry store: Not counted\. Added after closing, on .+, by you\.$/);
  expect(stored("Banana")).toEqual(["Dry store|loose=12"]);
  await undo();
  await expectMessage(page, "Undone. It is back as it was.");
  await has("Partial, 5 not counted.");
  expect(stored("Banana")).toEqual(["Dry store|"]);

  // Over an answer, it asks why first, and keeps both.
  await button(/^Flour/).click();
  await field("Closed bags").fill("3");
  await button("Save").click();
  await asks("Why did it change?");
  await has("In the count: 2 bags. Now: 3 bags (1 bag more).");
  await expectNoSideScroll(page, "reason");
  await button("Another reason").click();
  await asks("What happened?");
  await field("What happened").fill("  Found a bag   behind the door ");
  await button("Save").click();
  await expectMessage(page, "Count corrected.");
  await hasCounted("Flour", "15 kg", "3 bags");
  await has(
    /^Dry store: In the count: 2 bags\. Corrected on .+, by you: 3 bags \(1 bag more\)\. “Found a bag behind the door”$/,
  );
  expect(stored("Flour")).toEqual(["Dry store|Bag=3"]);
  await undo();
  await expectMessage(page, "Undone. It is back as it was.");
  await hasCounted("Flour", "Dry store", "10 kg", "2 bags");
  expect(stored("Flour")).toEqual(["Dry store|Bag=2"]);
});

test("C-06. Another day, cancelling and bringing back", async () => {
  await button("Change the day").click();
  await asks("The stock is for the end of which day?");
  await button("Another day").click();
  await field("Day of the count").fill("2099-01-01");
  await button("Save").click();
  await expectMessage(
    page,
    "This day has not come yet. Choose today or a day before.",
  );
  // Not to before a count that is closed.
  await field("Day of the count").fill("2025-01-31");
  await button("Save").click();
  await has("There is a closed count between these two days, of");
  await page.goto(page.url().split("?")[0]);
  const heading = page.getByRole("heading", { level: 1 });
  const before = await heading.innerText();
  await button("Change the day").click();
  await button(/^Yesterday/).click();
  await has("Now it is for the end of");
  await expect(heading).not.toHaveText(before);
  await expect(heading).toContainText("Count of");
  await undo();
  await asks(before);

  const address = page.url();
  await button("Cancel count").click();
  await expectMessage(page, "Count cancelled.");
  await asks("Stock");
  await undo();
  await expectMessage(page, "The count is back.");
  await page.goto(address);
  await button("Cancel count").click();
  await asks("Stock");

  // Its day is taken by a new one, first open and then closed.
  await open(/^Today/);
  await place("Bar");
  await button("Count").click();
  await field("How many units").fill("5");
  await button("Next").click();
  await button("Back").click();
  await button("Places").click();
  await page.goto(STOCK);
  await link("See cancelled").click();
  await asks("Cancelled counts");
  await page.goto(address);
  await has("This count is cancelled.");
  await button("Bring back").click();
  await expect(
    page.getByText(/^(Finish the open count|There is already another count)/),
  ).toBeVisible();
});

// --- the draft --------------------------------------------------------------

test("C-07. Closed halfway, no internet between two places, and a lost answer", async () => {
  await openAgain();
  await place("Walk-in cooler");
  await button("Count").click();
  await field("Closed bottles").fill("2");
  await button("Next").click();
  await asks("Cheese: how much is there?");
  // The page closes before anything is sent.
  const address = new URL(page.url()).pathname;
  await page.goto(HOME);
  await has("0 of 10 counted");
  await link(/^Open count/).click();
  await has("1 of 10 counted");
  expect(stored("Milk")).toEqual([]);

  await page.context().setOffline(true);
  await place("Bar");
  await button("Count").click();
  await field("How many units").fill("7");
  await button("Next").click();
  await field("How many kilos").fill("0.8");
  await button("Done").click();
  await asks("Where will you count?");
  await expectMessage(page, OFFLINE);
  await place("Dry store");
  await button(/^Banana/).click();
  await field("How many units").fill("9");
  await button("Next").click();
  await button("Back").click();
  await button("Places").click();
  await has("4 of 10 counted");
  expect(new URL(page.url()).pathname).toBe(address);
  await page.context().setOffline(false);

  // It gets there, and the phone never knows.
  let lost = false;
  await page.route("**/*", async (route) => {
    if (lost || route.request().method() !== "POST") return route.fallback();
    lost = true;
    await route.fetch();
    await route.abort();
  });
  await button("Finish count").click();
  await expect.poll(() => stored("Banana")).toEqual(["Dry store|loose=9"]);
  await expectMessage(page, OFFLINE);
  await page.unroute("**/*");
  await button("Finish count").click();
  await asks("6 ingredients not counted");
  expect(stored("Milk")).toEqual(["Walk-in cooler|Bottle=2"]);
  expect(stored("Soda")).toEqual(["Bar|loose=7"]);
});

// --- two people -------------------------------------------------------------

test("C-08. Two people: the same count, two answers for one line, and one closes it", async () => {
  await openAgain();
  await teamOpens();
  await place("Walk-in cooler");
  await button("Count").click();
  await field("Closed bottles").fill("3");
  await button("Next").click();
  await teamCounts("Walk-in cooler", "Milk", "Closed bottles", "4");
  expect(stored("Milk")).toEqual(["Walk-in cooler|Bottle=4"]);

  await button("Back").click();
  await button("Places").click();
  await asks("Which one is right?");
  await has("Someone else already answered milk in Walk-in cooler.");
  await has("They entered 4 bottles; you entered 3 bottles.");
  expect(stored("Milk")).toEqual(["Walk-in cooler|Bottle=4"]);
  await button("3 bottles").click();
  await asks("Where will you count?");
  await expect.poll(() => stored("Milk")).toEqual(["Walk-in cooler|Bottle=3"]);

  // Someone closes it while this phone still has an answer.
  await place("Bar");
  await button("Count").click();
  await field("How many units").fill("11");
  await button("Next").click();
  await button("Finish count", team.page).click();
  await button("Finish anyway", team.page).click();
  await has("Count finished. It is partial", team.page);
  await button("Back").click();
  await button("Places").click();
  await expectMessage(
    page,
    "Someone else finished this count. What you counted went in too.",
  );
  await has("It is the stock at the end of that day.");
  expect(stored("Soda")).toEqual(["Bar|loose=11"]);
});

// --- places -----------------------------------------------------------------

test("C-09. Counted with no place: putting it in one moves it, and it never adds up twice", async () => {
  await openAgain();
  await place("Walk-in cooler");
  await button(/^Cheese/).click();
  await button("No longer here").click();
  await expectMessage(page, "Cheese is no longer in Walk-in cooler.");
  await undo();
  await expectMessage(page, "Cheese is back in Walk-in cooler.");
  await page.goto(page.url().split("?")[0]);
  await place("Walk-in cooler");
  await button(/^Cheese/).click();
  await button("No longer here").click();
  await expectMessage(page, "Cheese is no longer in Walk-in cooler.");
  await page.goto(page.url().split("?")[0]);
  await place("No place yet");
  await button(/^Cheese/).click();
  await field("How many kilos").fill("2");
  await button("Done").click();
  await expect.poll(() => stored("Cheese")).toEqual(["-|loose=2000"]);

  await place("Bar");
  await expect(button(/^Cheese/)).toContainText(
    "Already counted with no place: 2 kg",
  );
  await button(/^Cheese/).click();
  await has(
    "Already counted with no place: 2 kg. If you go on, it moves to Bar and does not add up twice.",
  );
  await expect(field("How many kilos")).toHaveValue("2");
  await button("Done").click();
  await asks("Bar");
  await button("Places").click();
  await expect.poll(() => stored("Cheese")).toEqual(["Bar|loose=2000"]);
  await expect(button(/^No place yet/)).toHaveCount(0);

  // In two places on purpose: says what is already there.
  await place("Walk-in cooler");
  await expect(button(/^Cheese/)).toContainText("Already counted in Bar: 2 kg");
  await button(/^Cheese/).click();
  await has("Already counted in Bar: 2 kg. Count only what is here.");
  await button("Back").click();
  await button("Places").click();
});

test("C-10. Sent with no place when someone already put it in one", async () => {
  // Nobody knows where the cheese is, on both phones.
  query(`update public.stock_place_items s set removed_at = now() from public.items i
    where i.id = s.item_id and i.name = 'Cheese' and s.company_id = '${C}'`);
  await page.reload();
  await teamOpens();
  await place("No place yet");
  await button(/^Cheese/).click();
  await field("How many kilos").fill("3");
  await teamCounts("Walk-in cooler", "Cheese", "How many kilos", "0.5");
  expect(stored("Cheese")).toEqual(["Walk-in cooler|loose=500"]);

  await button("Done").click();
  await asks("Cheese has a place now");
  await expectMessage(page, "Already counted in Walk-in cooler: 500 g.");
  await has("You entered 3 kg with no place.");
  await expectNoSideScroll(page, "placed");
  expect(stored("Cheese")).toEqual(["Walk-in cooler|loose=500"]);
  await button("I counted it somewhere else").click();
  await button("Dry store").click();
  await asks("Where will you count?");
  await expect
    .poll(() => stored("Cheese"))
    .toEqual(["Walk-in cooler|loose=500", "Dry store|loose=3000"]);
});

test("C-11. Arranging the places, and the warning before one is taken out", async () => {
  await button("Arrange places").click();
  const names = () => rows("Places").getByRole("heading", { level: 2 });
  await button("Move up Bar").click();
  await expectMessage(page, "New order saved.");
  await expect(names()).toHaveText(["Walk-in cooler", "Bar", "Dry store"]);
  await button("Rename Bar").click();
  await field("Place name").fill("walk-in  cooler");
  await button("Save").click();
  await expectMessage(page, "You already have “walk-in cooler”.");
  await field("Place name").fill("Wine cellar");
  await button("Save").click();
  await expectMessage(page, "Now the name is “Wine cellar”.");
  await undo();
  await expectMessage(page, "Now the name is “Bar”.");

  // Cold room: cheese is counted there, milk is not.
  await button("Remove place Walk-in cooler").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText(
    "Remove Walk-in cooler with the count open?",
  );
  await expect(dialog).toContainText(
    "What was already counted here still counts in this count.",
  );
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(names()).toHaveCount(3);
  await button("Remove place Walk-in cooler").click();
  await dialog.getByRole("button", { name: "Remove place" }).click();
  await expectMessage(page, "Walk-in cooler left the list.");
  await button("Places").click();
  await expect(button(/^Walk-in cooler/)).toContainText(
    "1 of 1 · left the list",
  );
  await expect(button(/^No place yet/)).toContainText("3 ingredients");
  await place("Walk-in cooler");
  await has("This place left the list. What was counted here is still");
  await button("Places").click();

  // Counting the same cheese again somewhere else says it is already there.
  await place("Bar");
  await button(/^Cheese/).click();
  await has(
    "Already counted in Walk-in cooler: 500 g. Count only what is here.",
  );
  await button("Back").click();
  await button("Places").click();

  // The same name brings it back, with what was in it.
  await button("New place").click();
  await field("Place name").fill("Walk-in cooler");
  await button("Create place").click();
  await expectMessage(
    page,
    "Walk-in cooler is back, with the ingredients it had.",
  );
  await asks("Walk-in cooler");
  await has("1 of 4 counted");
});

// --- the warnings -----------------------------------------------------------

test("C-12. A count left open asks before going on", async () => {
  query(`update public.stock_counts set count_date = date '2025-02-14'
    where company_id = '${C}' and finished_at is null and cancelled_at is null`);
  await page.goto(STOCK);
  await link("Go on counting").click();
  await asks("The count of 14 Feb 2025 was left open");
  await expectNoSideScroll(page, "left open");
  await button(/^Go on, it is for the end of 14 Feb 2025/).click();
  await asks("Where will you count?");
  // Asked once a day, not at every visit.
  await page.reload();
  await asks("Where will you count?");

  await team.page.goto(page.url());
  await button(/^Change the day/, team.page).click();
  await button(/^Today/, team.page).click();
  await has("Now it is for the end of", team.page);
  await asks("Where will you count?", team.page);
  query(`update public.stock_counts set count_date = date '2025-02-14'
    where company_id = '${C}' and finished_at is null and cancelled_at is null`);
  await team.page.evaluate(() => localStorage.clear());
  await team.page.reload();
  await button(/^Cancel this count/, team.page).click();
  await has("Count cancelled.", team.page);
  await button("Undo", team.page).click();
  await has("The count is back.", team.page);
});

test("C-13. A package corrected after it was counted changes the count only when someone says so", async () => {
  await openAgain();
  await place("Walk-in cooler");
  await button("Count").click();
  await field("Closed bottles").fill("4");
  await button("Next").click();
  await button("Back").click();
  await button("Places").click();
  await expect.poll(() => stored("Milk")).toEqual(["Walk-in cooler|Bottle=4"]);
  const size = (value: number) =>
    query(
      `update public.item_packages set quantity = ${value} where id = '${row("1104")}'`,
    );
  const base = () =>
    query(`select a.base_quantity::float from public.stock_count_amounts a
      join public.stock_count_lines l on l.id = a.line_id
      join public.stock_counts c on c.id = l.count_id
      where c.company_id = '${C}' and c.cancelled_at is null
        and a.package_id = '${row("1104")}' and a.quantity = 4`);

  size(900);
  await page.reload();
  await place("Walk-in cooler");
  await expect(button(/^Milk/)).toContainText(
    "The package changed later. Tap to see.",
  );
  await button(/^Milk/).click();
  await has("It was counted when 1 bottle had 1 L. Today it has 900 ml.");
  expect(base()).toEqual(["4000"]);
  await button("Use 900 ml in this count").click();
  const dialog = page.getByRole("dialog");
  recalculate = await capture(page, () =>
    dialog.getByRole("button", { name: "Use 900 ml" }).click(),
  );
  await expectMessage(page, "Count updated with the package of today.");
  await expect(page.getByText(/It was counted when/)).toHaveCount(0);
  expect(base()).toEqual(["3600"]);
  await button("Back").click();
  await button("Places").click();

  // In a closed count too.
  await button("Finish count").click();
  await button("Finish anyway").click();
  await hasCounted("Milk", "Walk-in cooler", "3.6 L", "4 bottles");
  size(1000);
  await page.reload();
  await expect(button(/^Milk/)).toContainText("The package changed later.");
  await button(/^Milk/).click();
  // Closed, it is a correction: one tap, with undo.
  await button("Use 1 L in this count").click();
  await expectMessage(page, "Count corrected with the package of today.");
  await button("Back").click();
  await hasCounted("Milk", "4 L", "4 bottles");
  await has(
    /^Walk-in cooler: In the count: 4 bottles\. Corrected on .+, by you, with the package of today\.$/,
  );
});

test("C-14. A counted ingredient keeps its recipe unit, and the screen says why", async () => {
  await page.goto(`${HOME}/insumos/${row("1002")}?passo=receita`);
  await has(
    "This ingredient has or had a package, a supplier, a stock count or a recipe",
  );
  await page.goto(MILK);
  await asks("Milk");
});

// --- roles ------------------------------------------------------------------

test("C-15. Manager and chef have no screen, and their requests write nothing", async ({
  baseURL,
}) => {
  // Each action as the owner's phone sends it.
  cancelAll(RECENT);
  await page.goto(`${STOCK}/contar`);
  const start = await capture(page, () => button(/^Today/).click());
  await asks("Where will you count?");
  const address = new URL(page.url()).pathname;
  const actions: Captured[] = [recalculate, start];
  const record = async (act: () => Promise<unknown>) =>
    actions.push(await capture(page, act));

  await button("Arrange places").click();
  await record(() => button("Move down Walk-in cooler").click());
  await expectMessage(page, "New order saved.");
  await button("Rename Bar").click();
  await field("Place name").fill("Wine cellar");
  await record(() => button("Save").click());
  await expectMessage(page, "Now the name is “Wine cellar”.");
  await button("Remove place Wine cellar").click();
  await record(() =>
    page
      .getByRole("dialog")
      .getByRole("button", { name: "Remove place" })
      .click(),
  );
  await expectMessage(page, "Wine cellar left the list.");
  await record(undo);
  await expectMessage(page, "Wine cellar is back.");
  await button("Places").click();
  await button("New place").click();
  await field("Place name").fill("Freezer");
  await record(() => button("Create place").click());
  await asks("Freezer");
  await button(/^Banana/).click();
  await field("How many units").fill("3");
  await button("Done").click();
  await record(() => button("Places").click());
  await place("Freezer");
  await button(/^Banana/).click();
  await record(() => button("No longer here").click());
  await expectMessage(page, "Banana is no longer in Freezer.");
  await undo();
  await expectMessage(page, "Banana is back in Freezer.");
  await page.goto(address);
  await button("Finish count").click();
  // It sends the answers first, and then closes.
  actions.push(
    await capture(
      page,
      () => button("Finish anyway").click(),
      (body) => !body.includes("answers"),
    ),
  );
  await button("Change the day").click();
  await record(() => button(/^Yesterday/).click());
  await has("Now it is for the end of");
  await record(() => button("Cancel count").click());
  await expectMessage(page, "Count cancelled.");
  await record(undo);
  await expectMessage(page, "The count is back.");
  expect(actions).toHaveLength(13);

  const all = () =>
    query(`
      select id, count_date, finished_at, cancelled_at from public.stock_counts where company_id = '${C}'
      union all
      select id, null, removed_at, null from public.stock_count_lines where company_id = '${C}'
      union all
      select id, null, archived_at, null from public.stock_places where company_id = '${C}'
      order by 1`);
  const before = all();
  for (const role of ["manager", "chef"]) {
    query(`update public.memberships set role = '${role}' where company_id = '${C}'
      and user_id = (select id from auth.users where email = 'e2e-c-equipe@restaurante-x.test')`);
    for (const screen of [
      STOCK,
      `${STOCK}/canceladas`,
      `${STOCK}/contar`,
      address,
    ]) {
      await team.page.goto(screen);
      await expectMessage(team.page, WRONG_ROLE);
      await expect(team.page.getByText("Banana")).toHaveCount(0);
    }
    await team.page.goto(HOME);
    await asks("Home", team.page);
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
});

// --- value ------------------------------------------------------------------

// One count with one of each: complete, not counted, no invoice, no recipe, a
// purchase with no size, one in doubt, a guessed package and more than was
// bought.
function makeStock(): string {
  const count = row("2000");
  const item = (end: number) => row(String(1000 + end));
  cancelAll();
  query(`
    begin;
    -- Closing would write empty lines in every place.
    update public.stock_places set archived_at = now()
      where company_id = '${C}' and archived_at is null;
    update public.items set archived_at = now()
      where id in ('${item(7)}', '${item(8)}');
    update public.item_packages set quantity = null, quantity_status = 'missing'
      where id = '${row("1103")}';
    insert into public.item_packages (id, company_id, item_id, name, quantity, quantity_status)
      values ('${row("2105")}', '${C}', '${item(5)}', 'Tub', 500, 'simulated');
    insert into public.suppliers (id, company_id, name)
      values ('${row("2001")}', '${C}', 'Example Wholesale');
    insert into public.supplier_items (id, company_id, supplier_id, item_id, package_id, loose_unit)
    values
      ('${row("2201")}', '${C}', '${row("2001")}', '${item(1)}', null, 'un'),
      ('${row("2203")}', '${C}', '${row("2001")}', '${item(3)}', '${row("1103")}', null),
      ('${row("2204")}', '${C}', '${row("2001")}', '${item(4)}', '${row("1104")}', null),
      ('${row("2205")}', '${C}', '${row("2001")}', '${item(5)}', null, 'g'),
      ('${row("2209")}', '${C}', '${row("2001")}', '${item(9)}', null, 'g'),
      ('${row("2210")}', '${C}', '${row("2001")}', '${item(10)}', null, 'un');
    insert into public.purchases (id, company_id, supplier_id, invoice_date, total, state)
    values
      ('${row("2301")}', '${C}', '${row("2001")}', current_date - 10, 456, 'checked'),
      ('${row("2302")}', '${C}', '${row("2001")}', current_date - 9, 10, 'to_check');
    insert into public.purchase_lines
      (company_id, purchase_id, supplier_id, position, supplier_item_id, quantity, value, in_doubt)
    values
      ('${C}', '${row("2301")}', '${row("2001")}', 1, '${row("2203")}', 2, 36, false),
      ('${C}', '${row("2301")}', '${row("2001")}', 2, '${row("2204")}', 40, 160, false),
      ('${C}', '${row("2301")}', '${row("2001")}', 3, '${row("2205")}', 5000, 210, false),
      ('${C}', '${row("2301")}', '${row("2001")}', 4, '${row("2209")}', 1000, 50, false),
      ('${C}', '${row("2302")}', '${row("2001")}', 1, '${row("2201")}', 10, 10, true);
    insert into public.stock_counts (id, company_id, count_date)
      values ('${count}', '${C}', current_date - 5);
    insert into public.stock_count_lines (id, company_id, count_id, item_id)
      select ('e2e00000-0000-4000-8000-0000000024' || lpad(n::text, 2, '0'))::uuid, '${C}', '${count}',
        ('e2e00000-0000-4000-8000-0000000010' || lpad(n::text, 2, '0'))::uuid
      from unnest(array[1, 2, 3, 4, 5, 6, 9, 10]) as n;
    insert into public.stock_count_amounts (company_id, line_id, item_id, package_id, quantity)
    values
      ('${C}', '${row("2401")}', '${item(1)}', null, 5),
      ('${C}', '${row("2403")}', '${item(3)}', null, 2500),
      ('${C}', '${row("2404")}', '${item(4)}', '${row("1104")}', 10),
      ('${C}', '${row("2405")}', '${item(5)}', '${row("2105")}', 2),
      ('${C}', '${row("2406")}', '${item(6)}', null, 1000),
      ('${C}', '${row("2409")}', '${item(9)}', null, 2000),
      ('${C}', '${row("2410")}', '${item(10)}', null, 48);
    update public.stock_counts set finished_at = now() where id = '${count}';
    commit;`);
  expect(
    query(
      `select finished_at is not null from public.stock_counts where id = '${count}'`,
    ),
  ).toEqual(["t"]);
  return `${STOCK}/${count}`;
}

test("C-16. What a closed count is worth: 2 taps, what is missing, and answering it", async () => {
  const address = makeStock();
  const worth = (name: string) =>
    rows("Value by ingredient").filter({ hasText: name }).first();

  await page.goto(HOME);
  startCounting();
  await tap(tabBar(page).getByRole("link", { name: "Stock" }));
  await tap(rows("Stock counts").first().getByRole("link"));
  await has(
    "1 ingredient was not counted and 4 have no value yet. Without them, the stock adds up to R$ 182.00, part of it estimated.",
  );
  expect(count).toEqual({ taps: 2, fields: 0, next: 0 });
  await expect(page).toHaveURL(address);
  await expectNoSideScroll(page, "value");

  // On the computer the closed count is a page beside the list (issue 105):
  // the value, and a table of what each item is worth, at its average cost,
  // with its status; every column fits beside the list.
  await page.setViewportSize(COMPUTER);
  await has("Stock value");
  for (const name of ["Counted", "Value"])
    await expect(column(name)).toBeVisible();
  const status = (await column("Status").boundingBox())!;
  const room = (await page.getByRole("main").boundingBox())!;
  expect(room.width).toBeGreaterThan(600);
  expect(status.x + status.width).toBeLessThanOrEqual(room.x + room.width);
  await hasCounted("Milk", "10 L", "R$ 4.00/l", "R$ 40.00", "Real");
  // No invoice: no cost, no value, and the row says so.
  await expect(countedRow("Soda").getByText(/Falta|Missing/)).toHaveCount(2);
  await page.setViewportSize(PHONE);

  await button("See by ingredient").click();
  await asks("Value by ingredient");
  await expect(rows("Value by ingredient")).toHaveCount(8);
  await expect(rows("Value by ingredient").last()).toContainText("Milk");
  await expect(worth("Milk")).toContainText("10 L × R$ 4.00 per litre");
  await expect(worth("Milk")).toContainText("R$ 40.00");
  await expect(worth("Mushroom")).toContainText("Not counted.");
  await expect(worth("Soda")).toContainText("Missing: an invoice.");
  await expect(worth("White sauce")).toContainText("Missing: the recipe.");
  await expect(worth("Cheese")).toContainText(
    "Estimated: there is more than came in. Is an invoice missing?",
  );
  // A new size does not change what was counted with the guess.
  await expect(worth("Butter")).toContainText(
    "Estimated: the counted quantity is a guess. Tap to correct the count.",
  );
  await expect(worth("Butter")).not.toContainText("answer");
  await expectNoSideScroll(page, "value by item");

  // The doubt opens the invoice, at its question.
  await worth("Banana").getByRole("link").click();
  await expect(page).toHaveURL(
    `${HOME}/compras/lancar/${row("2001")}/${row("2302")}?passo=conferir`,
  );
  await page.goBack();

  // The size that is missing opens its question, and the value is one tap away:
  // a closed count keeps the costs it had.
  await worth("Flour").getByRole("link").click();
  await asks("How much comes in 1 bag?");
  await page.getByRole("textbox").fill("5");
  await button("Continue").click();
  await asks("Flour");
  await page.goto(`${address}?passo=valor`);
  await has("The cost of 1 ingredient changed after this count closed.");
  await has("What can be added up goes from R$ 182.00 to R$ 191.00.");
  await expect(worth("Flour")).toContainText(
    "The cost is known now: R$ 3.60 per kilo.",
  );
  await expectNoSideScroll(page, "value with a change");
  await button("Update the value").click();
  await expectMessage(
    page,
    "Value updated. What can be added up is R$ 191.00.",
  );
  await expect(worth("Flour")).toContainText("R$ 9.00");
  await expect(button("Update the value")).toHaveCount(0);

  // What is of the count is answered in it, and comes back to the list.
  await worth("Mushroom").getByRole("button").click();
  await asks("Mushroom: how much is there?");
  await button("None left").click();
  await asks("Value by ingredient");
  await expect(worth("Mushroom")).toContainText("None left");
  await worth("Butter").getByRole("button").click();
  await field("Closed tubs").fill("");
  await field("Open or loose").fill("1000");
  await button("Save").click();
  await asks("Why did it change?");
  await has("In the count: 2 tubs.");
  await button("I counted wrong").click();
  await asks("Value by ingredient");
  await expect(worth("Butter")).toContainText("1 kg × R$ 42.00 per kilo");
  await expect(worth("Butter")).not.toContainText(/Estimated/);

  // The rest answered, only the cheese is an estimate.
  query(`
    begin;
    update public.purchase_lines set in_doubt = false where purchase_id = '${row("2302")}';
    update public.purchases set state = 'checked' where id = '${row("2302")}';
    insert into public.purchases (id, company_id, supplier_id, invoice_date, total, state)
      values ('${row("2303")}', '${C}', '${row("2001")}', current_date - 8, 96, 'checked');
    insert into public.purchase_lines (company_id, purchase_id, supplier_id, position, supplier_item_id, quantity, value)
      values ('${C}', '${row("2303")}', '${row("2001")}', 1, '${row("2210")}', 48, 96);
    insert into public.stock_count_lines (id, company_id, count_id, item_id, replaces_id, reason)
      values ('${row("2416")}', '${C}', '${row("2000")}', '${row("1006")}', '${row("2406")}', 'counted_wrong');
    insert into public.stock_count_amounts (company_id, line_id, item_id, package_id, quantity)
      values ('${C}', '${row("2416")}', '${row("1006")}', null, 0);
    commit;`);
  await page.goto(address);
  await has("The cost of 2 ingredients changed after this count closed.");
  await button("Update the value").click();
  await expectMessage(page, "Value updated. The stock is worth R$ 292.00.");
  await has("When it closed, what could be added up was R$ 182.00.");
  // 5 + 9 + 40 + 42 + 100 of food, and 96 of beverage.
  // Not the one in the message.
  await expect(page.getByText("R$ 292.00", { exact: true })).toBeVisible();
  await has("Estimated: the value of 1 ingredient is not certain.");
  const groups = page
    .getByRole("list", { name: "Value by group" })
    .getByRole("listitem");
  await expect(groups).toHaveCount(2);
  await expect(groups.first()).toContainText("Food");
  await expect(groups.first()).toContainText("R$ 196.00");
  await expect(groups.last()).toContainText("R$ 96.00");

  // Cancelled, it has no value.
  await button("Cancel count").click();
  await expectMessage(page, "Count cancelled.");
  await page.goto(address);
  await has("This count is cancelled.");
  await expect(page.getByText("Stock value")).toHaveCount(0);
});

// Where the closed counts of C-17 are, from the older one.
const dayOfCount = (id: string) =>
  formatDay(
    query(`select count_date from public.stock_counts where id = '${id}'`)[0],
    query(`select (now() at time zone 'America/Sao_Paulo')::date`)[0],
  );
const idOf = (address: string) =>
  new URL(address, "http://x").pathname.split("/").at(-1)!;

// Milk of before the older count, that nobody had entered: 10 bottles at
// R$ 6.00, so a litre goes from R$ 4.00 to R$ 4.40.
const lateInvoice = () =>
  query(`
    begin;
    insert into public.purchases (id, company_id, supplier_id, invoice_date, total, state)
      values ('${row("2304")}', '${C}', '${row("2001")}', current_date - 7, 60, 'checked');
    insert into public.purchase_lines (company_id, purchase_id, supplier_id, position, supplier_item_id, quantity, value)
      values ('${C}', '${row("2304")}', '${row("2001")}', 1, '${row("2204")}', 10, 60);
    commit;`);

// One kilo of sauce takes 2 L of milk.
const RECIPE = row("2500");
const makeRecipe = () =>
  query(`
    begin;
    insert into public.recipes (id, company_id, item_id, yield_quantity, yield_status, base_unit)
      values ('${RECIPE}', '${C}', '${row("1006")}', 1000, 'informed', 'g');
    insert into public.recipe_lines (company_id, recipe_id, item_id, base_unit, position, quantity, quantity_status, before_cleaning)
      values ('${C}', '${RECIPE}', '${row("1004")}', 'ml', 1, 2000, 'informed', false);
    commit;`);

test("C-17. A late invoice: the count before says so first, and one tap updates it, with undo", async () => {
  const older = `${STOCK}/${row("2000")}`;
  await page.goto(older);
  await button("Bring back").click();
  await expectMessage(page, "The count is back.");
  const olderDay = dayOfCount(row("2000"));
  makeRecipe();

  await open(/^Today/);
  await asks("Count stock");
  const newer = new URL(page.url()).pathname;
  await button(/^Milk/).click();
  await field("Closed bottles").fill("5");
  await button("Next").click();
  await button("Back").click();
  await button(/^White sauce/).click();
  await field("Closed tubs").fill("1");
  await button("Next").click();
  await button("Back").click();
  await has("2 of 8 counted");
  lateInvoice();

  // Closing says it, and offers the update where it still helps.
  await button("Finish count").click();
  await button("Finish anyway").click();
  await asks(`The count of ${olderDay} changed`);
  // The milk. The sauce had run out, and still has its cost.
  await has(
    `changed after the count of ${olderDay} closed. This count starts from its costs.`,
  );
  await expectNoSideScroll(page, "the count before");
  await button(`Update the one of ${olderDay}`).click();
  await asks(`Count of ${olderDay} updated`);
  // 40 of milk is 44 now.
  await expectMessage(page, "Value updated. The stock is worth R$ 296.00.");
  await undo();
  await expectMessage(page, "Undone. The value is back as it was.");
  await asks(`The count of ${olderDay} changed`);
  await button("Finish without updating").click();
  await has("Count finished. It is partial");
  await has("Closed on");

  // Closed without it, the notice stays, with the way there.
  await has("This one starts from its costs.");
  await expectNoSideScroll(page, "notices");
  await link(`See the count of ${olderDay}`).click();
  await asks(`Count of ${olderDay}`);
  await has("The stock goes from R$ 292.00 to R$ 296.00.");

  // A later count started from this one, so it stays, on its day.
  const newerDay = dayOfCount(idOf(newer));
  const used = `There is a closed count after this one, of ${newerDay}. `;
  await button("Cancel count").click();
  await expectMessage(page, `${used}To correct an ingredient, tap it.`);
  await button("Close message").click();
  await button("Change the day").click();
  await button(/^Yesterday/).click();
  await expectMessage(page, `${used}To correct an ingredient, tap it.`);
  await page.goto(older);

  const updateCosts = await capture(page, () =>
    button("Update the value").click(),
  );
  await expectMessage(page, "Value updated. The stock is worth R$ 296.00.");
  await expect(button("Update the value")).toHaveCount(0);
  const undoCosts = await capture(page, undo);
  await expectMessage(page, "Undone. The value is back as it was.");
  await has("The stock goes from R$ 292.00 to R$ 296.00.");
  await button("Update the value").click();
  await expectMessage(page, "Value updated. The stock is worth R$ 296.00.");

  // The one after started from the old cost: now it has its own update.
  await page.goto(newer);
  await has("changed after this count closed.");
  await expect(page.getByText("This one starts from its costs.")).toHaveCount(
    0,
  );
  await button("Update the value").click();
  await has("Value updated.");
  await expect(button("Update the value")).toHaveCount(0);

  // Nobody else does it, and nothing is written.
  const all = () =>
    query(`select id, undone_at from public.stock_valuations
      where company_id = '${C}' order by id`);
  const before = all();
  for (const role of ["manager", "chef"]) {
    query(`update public.memberships set role = '${role}' where company_id = '${C}'
      and user_id = (select id from auth.users where email = 'e2e-c-equipe@restaurante-x.test')`);
    for (const action of [updateCosts, undoCosts])
      expect(
        (await replay(team.context.request, action, [])).text,
        role,
      ).toContain(WRONG_ROLE);
  }
  expect(all()).toEqual(before);
});

test("C-18. A recipe that changed after the count closed is used only when someone says so", async () => {
  query(
    `update public.recipes set yield_quantity = 2000 where id = '${RECIPE}'`,
  );
  await page.reload();
  await button("See by ingredient").click();
  const sauceRow = rows("Value by ingredient").filter({
    hasText: "White sauce",
  });
  // 2 L at R$ 4.40 in one kilo, and then in two.
  await expect(sauceRow).toContainText("2 kg × R$ 8.80 per kilo");
  await expect(sauceRow).toContainText(
    "The recipe changed after it closed. Today it would be R$ 4.40 per kilo. Tap to see.",
  );
  await expect(button("Update the value")).toHaveCount(0);
  await sauceRow.getByRole("button").click();
  await asks("White sauce");
  await has(
    "With the stored recipe, the cost is R$ 8.80 per kilo. Today it would be R$ 4.40 per kilo.",
  );
  await expectNoSideScroll(page, "recipe of today");
  await button("Keep it as it is").click();
  await sauceRow.getByRole("button").click();
  await button("Use the recipe of today").click();
  await asks("Value by ingredient");
  await has("Value updated.");
  await expect(sauceRow).toContainText("2 kg × R$ 4.40 per kilo");
  await expect(sauceRow).not.toContainText("The recipe changed");
  await undo();
  await expectMessage(page, "Undone. The value is back as it was.");
  await expect(sauceRow).toContainText("Today it would be R$ 4.40 per kilo.");
});

test("C-19. A count comes back only while no later one started without it", async () => {
  const newer = new URL(page.url()).pathname;
  const older = `${STOCK}/${row("2000")}`;
  const newerDay = dayOfCount(idOf(newer));
  for (const address of [newer, older]) {
    await page.goto(address);
    await button("Cancel count").click();
    await expectMessage(page, "Count cancelled.");
  }
  await page.goto(newer);
  await button("Bring back").click();
  await expectMessage(page, "The count is back.");
  await page.goto(older);
  await button("Bring back").click();
  await expectMessage(
    page,
    `There is a closed count after this one, of ${newerDay}. To bring this one back, cancel the other one first.`,
  );
});

// Three closed counts, 14 and then 7 days apart. Of milk, 42 L went out in the
// first period and 24 L in the second. In the second, cheese has 1 kg more than
// came in, banana was not counted, and 19 spices take the list past its 20.
function makePeriods(): string {
  const item = (end: number) => row(String(1000 + end));
  const [first, second, third] = [row("3001"), row("3002"), row("3003")];
  cancelAll();
  query(`
    begin;
    update public.purchases set cancelled_at = now()
      where company_id = '${C}' and cancelled_at is null;
    insert into public.items (id, company_id, name, kind, item_group, base_unit, unit_size_status, loss_percent, loss_status)
      select ('e2e00000-0000-4000-8000-0000000031' || lpad(n::text, 2, '0'))::uuid, '${C}',
        'Spice ' || lpad(n::text, 2, '0'), 'purchased', 'food', 'un', 'missing', 0, 'informed'
      from generate_series(1, 19) as n;
    insert into public.supplier_items (id, company_id, supplier_id, item_id, loose_unit)
      select ('e2e00000-0000-4000-8000-0000000032' || lpad(n::text, 2, '0'))::uuid, '${C}', '${row("2001")}',
        ('e2e00000-0000-4000-8000-0000000031' || lpad(n::text, 2, '0'))::uuid, 'un'
      from generate_series(1, 19) as n;
    insert into public.purchases (id, company_id, supplier_id, invoice_date, total, state)
    values
      ('${row("3301")}', '${C}', '${row("2001")}', current_date - 26, 109, 'checked'),
      ('${row("3302")}', '${C}', '${row("2001")}', current_date - 20, 410, 'checked'),
      ('${row("3303")}', '${C}', '${row("2001")}', current_date - 8, 149, 'checked');
    insert into public.purchase_lines
      (company_id, purchase_id, supplier_id, position, supplier_item_id, quantity, value)
    values
      ('${C}', '${row("3301")}', '${row("2001")}', 1, '${row("2204")}', 10, 40),
      ('${C}', '${row("3301")}', '${row("2001")}', 2, '${row("2209")}', 1000, 50),
      ('${C}', '${row("3302")}', '${row("2001")}', 1, '${row("2204")}', 40, 160),
      ('${C}', '${row("3302")}', '${row("2001")}', 2, '${row("2209")}', 5000, 250),
      ('${C}', '${row("3303")}', '${row("2001")}', 1, '${row("2204")}', 20, 80),
      ('${C}', '${row("3303")}', '${row("2001")}', 2, '${row("2209")}', 1000, 50);
    insert into public.purchase_lines
      (company_id, purchase_id, supplier_id, position, supplier_item_id, quantity, value)
      select '${C}', p.id::uuid, '${row("2001")}', n + 2,
        ('e2e00000-0000-4000-8000-0000000032' || lpad(n::text, 2, '0'))::uuid, 1, 1
      from generate_series(1, 19) as n,
        unnest(array['${row("3301")}', '${row("3303")}']) as p(id);
    create temp table counted (
      id uuid default gen_random_uuid(), count_id uuid, item_id uuid, package_id uuid, quantity numeric
    ) on commit drop;
    insert into counted (count_id, item_id, package_id, quantity)
    values
      ('${first}', '${item(4)}', '${row("1104")}', 10),
      ('${first}', '${item(9)}', null, 1000),
      ('${second}', '${item(1)}', null, 5),
      ('${second}', '${item(4)}', '${row("1104")}', 8),
      ('${second}', '${item(6)}', null, 1000),
      ('${second}', '${item(9)}', null, 2000),
      ('${third}', '${item(1)}', null, null),
      ('${third}', '${item(4)}', '${row("1104")}', 4),
      ('${third}', '${item(6)}', null, 500),
      ('${third}', '${item(9)}', null, 4000);
    insert into counted (count_id, item_id, quantity)
      select c.id::uuid, i.id, 1
      from public.items i, unnest(array['${first}', '${second}', '${third}']) as c(id)
      where i.company_id = '${C}' and i.name like 'Spice %';
    -- One at a time: only one is open, and each starts from the costs of the
    -- one before.
    do $$
    declare
      one record;
    begin
      for one in
        select * from (values
          ('${first}'::uuid, current_date - 24),
          ('${second}'::uuid, current_date - 10),
          ('${third}'::uuid, current_date - 3)
        ) as c(id, day) order by day
      loop
        insert into public.stock_counts (id, company_id, count_date) values (one.id, '${C}', one.day);
        insert into public.stock_count_lines (id, company_id, count_id, item_id)
          select l.id, '${C}', one.id, l.item_id from counted l where l.count_id = one.id;
        insert into public.stock_count_amounts (company_id, line_id, item_id, package_id, quantity)
          select '${C}', l.id, l.item_id, l.package_id, l.quantity
          from counted l where l.count_id = one.id and l.quantity is not null;
        update public.stock_counts set finished_at = now() where id = one.id;
      end loop;
    end $$;
    commit;`);
  return third;
}

test("C-20. What left the stock: what does not add up first, each number opens its place, and the file", async () => {
  const closed = makePeriods();
  const address = `${STOCK}/${closed}`;
  const [older, from, to] = [row("3001"), row("3002"), closed].map(dayOfCount);
  const used = (name: string) =>
    page.getByRole("listitem").filter({ hasText: name }).first();

  // The number of the card, and not one of the sum below it.
  const result = (text: string) =>
    expect(page.getByRole("paragraph").filter({ hasText: text })).toBeVisible();

  // The first one has nothing to start from.
  await page.goto(`${STOCK}/${row("3001")}`);
  await has("Stock value");
  await expect(button(/^What was used/)).toHaveCount(0);

  await page.goto(address);
  startCounting();
  await tap(button(`What was used since ${from}`));
  await asks("What was used from stock");
  expect(count).toEqual({ taps: 1, fields: 0, next: 0 });
  await has(`From ${from} to ${to} · 7 days`);
  await has(`Compared with ${older} to ${from} · 14 days`);
  await has(
    "1 ingredient has more in stock than possible. An invoice is missing, or a count is wrong.",
  );
  await expect(rows("Check")).toHaveCount(1);
  await expect(used("Cheese")).toContainText("1 kg more than it could have");
  await expect(rows("What was used")).toHaveCount(20);
  // The most expensive first, compared per day.
  await expect(rows("What was used").first()).toContainText("Milk");
  await expect(used("Milk")).toContainText("24 L");
  await expect(used("Milk")).toContainText("R$ 96.00");
  await expect(used("Milk")).toContainText("Per day: 3.43 L now, 3 L before.");
  await expect(used("White sauce")).toContainText("500 g less in stock");
  await has("1 ingredient more. Search by name.");
  await expectNoSideScroll(page, "usage");

  // The search looks at every one, also past the 20.
  await expect(used("Spice 19")).toHaveCount(0);
  await field("Search by name").fill("spice 19");
  await expect(rows("Found")).toHaveCount(1);
  await expect(used("Spice 19")).toContainText("1 unit");
  await field("Search by name").fill("xyz");
  await has("No ingredient with this name.");
  await field("Search by name").fill("");

  // Each number opens the place where it is corrected.
  await used("Cheese").getByRole("button").click();
  await asks("Cheese");
  await has("The numbers do not add up");
  await expect(rows("The numbers")).toHaveCount(3);
  await expect(rows("The numbers").nth(0)).toContainText("2 kg");
  await expect(rows("The numbers").nth(1)).toContainText("Purchases: 1 kg");
  await expectNoSideScroll(page, "usage of one item");
  await expect(rows("The numbers").nth(0).getByRole("link")).toHaveAttribute(
    "href",
    `${STOCK}/${row("3002")}?passo=item-${row("1009")}`,
  );
  await expect(rows("The numbers").nth(1).getByRole("link")).toHaveAttribute(
    "href",
    `${HOME}/compras/lancar`,
  );
  await rows("The numbers").nth(2).getByRole("button").click();
  await field("How many kilos").fill("1");
  await button("Save").click();
  await asks("Why did it change?");
  await button("I counted wrong").click();
  await asks("Cheese");
  await result("2 kg");
  await expect(page.getByText("The numbers do not add up")).toHaveCount(0);
  await button("Back").click();
  await asks("What was used from stock");
  await expect(rows("Check")).toHaveCount(0);
  await expect(used("Cheese")).toContainText("R$ 100.00");

  // What nobody counted is counted from here, and has no cost: no invoice.
  await has(/^5 ingredients with no number: they were not counted/);
  await button("See what is missing").click();
  await expect(used("Banana")).toContainText(`Not counted on ${to}.`);
  await used("Banana").getByRole("button").click();
  await rows("The numbers").nth(2).getByRole("button").click();
  await asks("Banana: how much is there?");
  await field("How many units").fill("3");
  await button("Save").click();
  await asks("Banana");
  await result("2 units");
  await expect(rows("The reason")).toContainText("Missing: an invoice.");
  await button("Back").click();

  // The file is made on the phone, with no internet.
  await page.context().setOffline(true);
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    button("Download for Excel").click(),
  ]);
  await page.context().setOffline(false);
  const days = query(
    `select count_date from public.stock_counts where id in ('${row("3002")}', '${closed}') order by count_date`,
  );
  expect(file.suggestedFilename()).toBe(
    `stock-used-${days[0]}-to-${days[1]}.csv`,
  );
  const lines = readFileSync(await file.path(), "utf8").split("\r\n");
  expect(lines[0]).toMatch(/^\uFEFFIngredient,Group,Unit,/);
  // Every one, and not only the 20: 27 items, the head and the last break.
  expect(lines).toHaveLength(29);
  expect(lines[1]).toMatch(/^Cheese,Food,kg,2,1,1,2,50,100,/);
  expect(lines[2]).toMatch(/^Milk,Food,L,8,20,4,24,4,96,Real,42,168,Real$/);

  // The period before is the first one: nothing to compare with.
  await page.goto(`${STOCK}/${row("3002")}`);
  await button(`What was used since ${older}`).click();
  await has("It is the first period. The next one can be compared.");
});
