// Purchase invoices typed by hand (#64), end to end: the taps and the fields
// of a 5-line invoice, what does not add up, the questions, the draft on the
// phone, a lost answer, correcting and cancelling, the last price on the
// ingredient, and the roles that may not write. Self-contained: its own
// company (Restaurant N) and e2e-n- accounts. Selectors by role, label and
// visible text; no fixed waits.
import { randomUUID } from "node:crypto";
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
  newPhone,
  note,
  signIn,
  tabBar,
} from "./phone.ts";
import { capture, replay, type Captured } from "./replay.ts";

test.describe.configure({ mode: "serial" });

const N = "e2e00000-0000-0000-0000-000000000009";
const HOME = `/empresa/${N}`;
const PURCHASES = `${HOME}/compras`;
const row = (end: string) => `e2e00000-0000-4000-8000-000000000${end}`;
const ATACADO = `${PURCHASES}/lancar/${row("921")}/nova`;
const GRANJA = `${PURCHASES}/lancar/${row("922")}/nova`;
const item = (end: string) => `${HOME}/insumos/${row(end)}`;
const [EGGS, FLOUR, MUSHROOM, BANANA] = ["901", "902", "904", "906"].map(item);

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

const button = (name: string | RegExp) =>
  page.getByRole("button", { name, exact: true });
const link = (name: string | RegExp) =>
  page.getByRole("link", { name, exact: true });
const field = (label: string) => page.getByLabel(label, { exact: true });
const undo = () => button("Undo").click();
const invoices = () =>
  page
    .getByRole("list", { name: "Invoices", exact: true })
    .getByRole("listitem");
const lines = () => page.getByRole("table", { name: "Invoice lines" });
const has = (text: string) => expect(page.getByText(text)).toBeVisible();

const asks = (title: string) =>
  expect(
    page.getByRole("heading", { level: 1, name: title, exact: true }),
  ).toBeVisible();

async function paper(address: string, total: string, number?: string) {
  await page.goto(address);
  await asks("What does the invoice say?");
  await field("Invoice total").fill(total);
  if (number) await field("Invoice number (if any)").fill(number);
  await button("Continue").click();
}

// One product, from the list and back to it.
async function came(product: string, quantity: string, value: string) {
  await asks("What came?");
  await tap(button(new RegExp(`^${product}`)));
  await type(page.getByRole("textbox").first(), quantity);
  await next();
  await type(field("Line value"), value);
  await tap(button("Done"));
}

async function check() {
  await asks("What came?");
  await tap(button("Check"));
  await asks("Check the invoice");
}

// What this spec saved and did not cancel.
const stored = (where = "true") =>
  query(`
    select p.state, p.total, p.freight, count(l.id)
    from public.purchases p
    left join public.purchase_lines l on l.purchase_id = p.id and l.removed_at is null
    where p.company_id = '${N}' and p.cancelled_at is null
      and p.invoice_date = (now() at time zone 'America/Sao_Paulo')::date
      and ${where}
    group by p.id order by p.created_at`);

const FIVE = [
  ["Egg, box", "2", "576.00"],
  ["Flour, bag", "3", "90.00"],
  ["Milk, case", "2", "108.00"],
  ["Mushroom, loose", "1.5", "54.00"],
  ["Butter, loose", "5", "210.00"],
] as const;

// Another freight, on a saved invoice.
async function freight(value: string) {
  await link("Correct invoice").click();
  await check();
  await button(/^Freight, taxes/).click();
  await field("Freight").fill(value);
  await button("Done").click();
}

// --- the flow ---------------------------------------------------------------

test("N-01. Five lines, everything typed: 15 taps and 11 fields", async () => {
  await signIn(page, "e2e-n-dono@restaurante-x.test");
  await signIn(team.page, "e2e-n-equipe@restaurante-x.test");
  note(`psql: ${runFixture("e2e-purchases.sql") || "DO"}`);

  await page.goto(HOME);
  startCounting();
  await tap(link(/^Add invoice/));
  await asks("Whose invoice is it?");
  await tap(link("Example Wholesale"));
  await asks("What does the invoice say?");
  await expect(page.getByRole("radio", { name: "Today" })).toBeChecked();
  await type(field("Invoice total"), "1,038.00");
  await tap(button("Continue"));
  for (const [product, quantity, value] of FIVE)
    await came(product, quantity, value);
  await has("R$ 1,038.00 of R$ 1,038.00");
  await check();
  await expectMessage(
    page,
    "All good. The lines add up to R$ 1,038.00, the same as the invoice.",
  );
  await expectNoSideScroll(page, "check");
  await tap(button("Save invoice"));
  await expectMessage(page, "Invoice saved.");
  await asks("Purchases");
  note(`all typed: ${JSON.stringify(count)}`);
  expect(count).toEqual({ taps: 15, fields: 11, next: 5 });
  await expect(invoices().first()).toContainText("R$ 1,038.00");
  expect(stored()).toEqual(["checked|1038.00|0.00|5"]);

  await undo();
  await expectMessage(page, "Invoice cancelled. Its price no longer counts.");
  expect(stored()).toEqual([]);
});

test("N-02. The same quantities as last time: 20 taps and 6 fields", async () => {
  await page.goto(HOME);
  startCounting();
  await tap(link(/^Add invoice/));
  await tap(link("Example Wholesale"));
  await type(field("Invoice total"), "1,038.00");
  await tap(button("Continue"));
  for (const [product, , value] of FIVE) {
    await tap(button(new RegExp(`^${product}`)));
    await tap(button(/, like last time$/));
    await type(field("Line value"), value);
    await tap(button("Done"));
  }
  await check();
  await tap(button("Save invoice"));
  await expectMessage(page, "Invoice saved.");
  note(`as last time: ${JSON.stringify(count)}`);
  expect(count).toEqual({ taps: 20, fields: 6, next: 0 });

  // The price of each item, and from where.
  await page.goto(EGGS);
  await expectMessage(page, "R$ 0.80 per unit");
  await page.goto(MUSHROOM);
  await expectMessage(page, "R$ 36.00 per kilo");
  await expectMessage(page, "Not counting what is thrown away.");
  await page
    .getByRole("list", { name: "Where the price came from" })
    .getByRole("link", { name: /^Example Wholesale/ })
    .click();
  await asks("Example Wholesale");
  // The names of the columns and five lines, each with its status.
  await expect(lines().getByRole("row")).toHaveCount(6);
  await expect(lines().getByText("Real", { exact: true })).toHaveCount(5);
  await expectNoSideScroll(page, "invoice");
});

test("N-03. It does not add up: what is missing is not an ingredient, and freight", async () => {
  await paper(ATACADO, "650", "555");
  await button("Check").click();
  await expectMessage(
    page,
    "Add at least one product that came on the invoice.",
  );
  await came("Egg, box", "2", "576");
  await check();
  await expectMessage(page, "R$ 74.00 short.");
  await expectMessage(page, "Was a product left out? Or the freight?");
  await expect(button("Save to check")).toBeVisible();
  await button("Back").click();

  await button("Something else came").click();
  await button(/^Not an ingredient/).click();
  await field("Description").fill("Pix 11 91234-5678");
  await field("Value").fill("54");
  await button("Done").click();
  await expectMessage(
    page,
    "This looks like a phone, CPF or CNPJ number. Type only what was bought.",
  );
  await field("Description").fill("Detergent");
  await page.keyboard.press("Enter");
  await check();
  await expectMessage(page, "R$ 20.00 short.");
  await button(/^Freight, taxes/).click();
  await field("Freight").fill("20");
  await button("Done").click();
  await expectMessage(
    page,
    "All good. The lines add up to R$ 650.00, the same as the invoice.",
  );
  await button("Save invoice").click();
  await expectMessage(page, "Invoice saved.");

  // Each line has its part of the freight, and so has the price: 576.00 and
  // 594.29 for 720 eggs each.
  await invoices().filter({ hasText: "R$ 650.00" }).getByRole("link").click();
  const eggs = lines().getByRole("row", { name: /^Egg, box/ });
  await expect(eggs).toContainText("R$ 576.00");
  await expect(eggs).toContainText("With freight: R$ 594.29");
  await expect(eggs).toContainText("R$ 0.83/un");
  // Not an ingredient: it has its part, and no cost per kilo or unit.
  const soap = lines().getByRole("row", { name: /^Detergent/ });
  await expect(soap).toContainText("With freight: R$ 55.71");
  await expect(soap).toContainText("Missing");
  await expectMessage(
    page,
    "The freight was shared among the lines, by the value of each.",
  );
  await expectNoSideScroll(page, "invoice with freight");
  const address = page.url();
  await page.goto(EGGS);
  await expectMessage(page, "R$ 0.81 per unit");
  await expectMessage(page, "The average of the 2 invoices of the day.");
  await expectMessage(page, "With its share of the freight.");
  await page.goto(FLOUR);
  await expectMessage(page, "R$ 6.00 per kilo");
  await expect(page.getByText(/With its share/)).toHaveCount(0);

  // A freight typed wrong reaches no price, and says so.
  await page.goto(address);
  await freight("2000");
  await button("Save to check").click();
  await expectMessage(page, "Invoice corrected. Still to check.");
  await page.goto(address);
  await expectMessage(
    page,
    "The invoice does not add up, so the freight is not in the prices yet. Check the invoice.",
  );
  await expect(page.getByText(/^With freight/)).toHaveCount(0);
  await expect(lines().getByRole("row", { name: /^Egg, box/ })).toContainText(
    "Estimated",
  );
  await page.goto(EGGS);
  await expectMessage(page, "R$ 0.80 per unit");
  await expectMessage(
    page,
    "The invoice does not add up, so the freight is not in this price yet.",
  );
  await page.goto(address);
  await freight("20");
  await button("Save invoice").click();
  await expectMessage(page, "Invoice corrected.");
  await page.goto(EGGS);
  await expectMessage(page, "R$ 0.81 per unit");
});

test("N-04. The same number is not entered twice", async () => {
  await paper(ATACADO, "576", "000.555");
  await has("This invoice was already added on");
  await link("Open that invoice").click();
  await asks("Example Wholesale");
  await has("Invoice 555");
});

test("N-05. The server decides: a repeated number, the id of a line, and a date to come", async () => {
  await paper(ATACADO, "30", "556");
  await came("Flour, bag", "1", "30");
  await check();
  const save = await capture(page, () => button("Save invoice").click());
  await expectMessage(page, "Invoice saved.");
  const saved = JSON.parse(save.body)[0].draft;
  const before = stored();
  const send = async (change: object, lineId: string = randomUUID()) => {
    const [input] = JSON.parse(save.body);
    const draft = {
      ...saved,
      id: randomUUID(),
      number: null,
      repeatConfirmed: true,
      ...change,
      lines: [{ ...saved.lines[0], id: lineId }],
    };
    const body = JSON.stringify([{ ...input, draft }]);
    return (await replay(page.context().request, save, [], body)).text;
  };

  expect(await send({ number: "555" })).toContain(
    "This invoice was already added",
  );
  // A line that is already in another invoice is not a repeated number.
  const taken = await send({ number: "557" }, saved.lines[0].id);
  expect(taken).toContain('"status":"error"');
  expect(taken).not.toContain("was already added");
  expect(await send({ date: "2099-01-01" })).toContain("has not come yet");
  expect(await send({ total: "NaN" })).toContain("Could not read");
  expect(stored()).toEqual(before);
  // With nothing wrong it does save, so the refusals are about the change.
  expect(await send({ number: "558" })).toContain("Invoice saved");
  query(`update public.purchases set cancelled_at = now()
    where company_id = '${N}' and number = '558'`);
});

test("N-05b. Money is missing and a price went up: the question is about what was forgotten", async () => {
  await paper(ATACADO, "500");
  await came("Egg, box", "1", "400");
  await check();
  await expectMessage(page, "R$ 100.00 short.");
  await expectMessage(page, "Was a product left out? Or the freight?");
  await expect(button("See this line")).toHaveCount(0);
  await expectMessage(page, "The price of “Egg” went up 39%.");
  await has("It was R$ 288.00 per box on");
  await expect(button("Looks right Egg, box")).toBeVisible();
  await page.goto(ATACADO);
  await button("Start again").click();
  await asks("What does the invoice say?");
});

test("N-06. A price that jumped: asked, asked again after a change, and kept for checking", async () => {
  await paper(ATACADO, "126", "600");
  await came("Flour, bag", "3", "126");
  await check();
  await expectMessage(page, "The price of “Flour” went up 40%.");
  await expect(button("Save to check")).toBeVisible();
  await button("Looks right Flour, bag").click();
  await expectMessage(
    page,
    "All good. The lines add up to R$ 126.00, the same as the invoice.",
  );

  // The word of the person was about 126.00.
  const line = () => button(/^Flour, bag/).click();
  await line();
  await field("Line value").fill("130");
  await button("Done").click();
  await expectMessage(page, "R$ 4.00 over.");
  await has("The price of “Flour” went up 44%. It was R$ 30.00 per bag on");
  await has("now it is R$ 43.33. Check this line.");
  await line();
  await field("Line value").fill("126");
  await button("Done").click();
  await expectMessage(page, "The price of “Flour” went up 40%.");
  await button("Save to check").click();
  await expectMessage(page, "Invoice saved to check.");
  await expect(invoices().filter({ hasText: "To check" })).toHaveCount(1);

  // The price in doubt does not count yet.
  await page.goto(FLOUR);
  await expectMessage(page, "R$ 6.00 per kilo");
  await has("It does not count in this price yet.");

  await page.goto(HOME);
  await link(/^Check 1 invoice/).click();
  await asks("Invoices to check");
  await invoices().getByRole("link").click();
  await has("In doubt");
  await link("Check").click();
  await button("Looks right Flour, bag").click();
  await button("Save invoice").click();
  await expectMessage(page, "Invoice corrected.");
  await asks("Example Wholesale");
  await expect(page.getByText("To check")).toHaveCount(0);

  await undo();
  await expectMessage(page, "Undone. The invoice is back as it was.");
  await expect(page.getByText(/^To check · /)).toBeVisible();
  await link("Check").click();
  await button("Looks right Flour, bag").click();
  await button("Save invoice").click();
  await expectMessage(page, "Invoice corrected.");
  await page.goto(FLOUR);
  // The flour of the day: R$ 90 + 30 + 126 for 3 + 1 + 3 bags of 5 kg.
  await expectMessage(page, "R$ 7.03 per kilo");
});

test("N-07. Closed halfway it goes on from there, and a strange quantity is asked", async () => {
  await paper(GRANJA, "5,600");
  await came("Egg, box", "20", "5600");
  await asks("What came?");
  await page.goto(PURCHASES);
  await page
    .getByRole("list", { name: "Started invoices" })
    .getByRole("link", { name: /^Example Farm.*Invoice started, 1 line$/ })
    .click();
  await expectMessage(
    page,
    "Going on with the invoice of R$ 5,600.00, 1 line.",
  );
  await button("Start again").click();
  await expectMessage(page, "New invoice.");
  await asks("What does the invoice say?");
  await undo();
  await has("R$ 5,600.00 of R$ 5,600.00");

  await check();
  await expectMessage(page, "More “Egg” than usual.");
  await expectMessage(page, "Usually 1 box, and here 20 boxes.");
  await button("Looks right Egg, box").click();
  await has("All good.");
  // Another quantity, another question.
  await button(/^Egg, box/).click();
  await field("How many boxes").fill("19");
  await button("Done").click();
  await expectMessage(page, "Usually 1 box, and here 19 boxes.");
  await button("Correct Egg, box").click();
  await button("Did not come").click();
  await expectMessage(page, "“Egg, box” removed from the invoice.");
  await undo();
  await expect(button(/^Egg, box.*19 boxes/)).toBeVisible();
});

test("N-08. Not in the list yet: an ingredient that exists, a new one, and one with no weight", async () => {
  // The draft of the test before: another paper.
  await page.goto(GRANJA);
  await button("Start again").click();
  await paper(GRANJA, "100");
  await button("Something else came").click();
  await button(/^An ingredient already added/).click();
  await asks("Which ingredient?");
  await button("Mushroom").click();
  await button("Loose, by the kilo").click();
  await asks("Mushroom: how much came?");
  await field("How much it weighed").fill("1");
  await field("Line value").fill("36");
  await button("Done").click();

  await button("Something else came").click();
  await button(/^A new ingredient/).click();
  await asks("What ingredient is it?");
  await field("Name").fill("Arugula");
  await button("Continue").click();
  await button(/^Food/).click();
  await button("By weight (g or kg)").click();
  await button(/^Loose/).click();
  await button("No, all of it is used").click();
  await button("Looks right").click();
  await asks("Arugula: how much came?");
  await field("How much it weighed").fill("500");
  await page.getByText("g", { exact: true }).click();
  await field("Line value").fill("14");
  await has("Read as R$ 28.00 per kilo.");
  await button("Done").click();
  await came("Banana", "10", "50");
  await check();
  await expectMessage(page, "Missing the weight of 1 unit.");
  await has(
    "All good. The lines add up to R$ 100.00, the same as the invoice.",
  );
  await button("Save invoice").click();
  await expectMessage(page, "Invoice saved.");

  // No weight, no price; with the answer the price shows up.
  await page.goto(BANANA);
  await has("but no price. Missing the weight of 1 unit.");
  await link("Answer").click();
  await field("Weight or volume of 1 unit").fill("100");
  await button("Continue").click();
  await expectMessage(page, "R$ 0.50 per unit");
});

test("N-09. No internet, and an answer lost on the way: nothing is lost or repeated", async () => {
  await paper(GRANJA, "280", "900");
  await came("Egg, box", "1", "280");
  await check();
  await expect(button("Save invoice")).toBeEnabled();
  await page.route("**/*", (route) =>
    route.request().method() === "POST" ? route.abort() : route.fallback(),
  );
  await button("Save invoice").click();
  await expectMessage(
    page,
    "No internet. The invoice is kept on this phone. Tap save again when it is back.",
  );
  expect(stored("number = '900'")).toEqual([]);

  // It gets there, and the phone never knows.
  await page.unroute("**/*");
  let lost = false;
  await page.route("**/*", async (route) => {
    if (lost || route.request().method() !== "POST") return route.fallback();
    lost = true;
    await route.fetch();
    await route.abort();
  });
  await button("Save invoice").click();
  await expect
    .poll(() => stored("number = '900'"))
    .toEqual(["checked|280.00|0.00|1"]);
  await expect(button("Save invoice")).toBeEnabled();
  await page.unroute("**/*");
  await button("Save invoice").click();
  await expectMessage(page, "Invoice saved.");
  expect(stored("number = '900'")).toEqual(["checked|280.00|0.00|1"]);
});

test("N-10. Correcting, two people at once, cancelling and bringing back", async () => {
  await page.goto(PURCHASES);
  await invoices()
    .getByRole("link", { name: /^Example Farm.*280.00/ })
    .first()
    .click();
  await has("Invoice 900");
  const address = page.url();
  await link("Correct invoice").click();
  await asks("What came?");
  await button(/^Egg, box/).click();
  await button("This line had a discount").click();
  await field("Line discount").fill("10");
  await has("Comes to R$ 270.00.");
  await button("Done").click();
  await button(/^Date, total and number/).click();
  await field("Invoice total").fill("270");
  await button("Continue").click();
  await check();
  await has("The lines add up to R$ 270.00, the same as the invoice.");

  // Someone else changes it first.
  query(`update public.purchases set repeat_confirmed = true
    where company_id = '${N}' and number = '900'`);
  await button("Save invoice").click();
  await expectMessage(
    page,
    "Someone changed this invoice before you. See how it is now. Your correction was not saved.",
  );
  await link("Open the invoice").click();
  await has("Invoice 900");
  expect(stored("number = '900'")).toEqual(["checked|280.00|0.00|1"]);

  await button("Cancel invoice").click();
  await expectMessage(page, "Invoice cancelled. Its price no longer counts.");
  await asks("Purchases");
  await undo();
  await expectMessage(page, "The invoice is back.");
  await page.goto(address);
  await button("Cancel invoice").click();
  await expectMessage(page, "Invoice cancelled. Its price no longer counts.");

  // Its number was used again meanwhile.
  await paper(GRANJA, "280", "900");
  await came("Egg, box", "1", "280");
  await check();
  await button("Save invoice").click();
  await expectMessage(page, "Invoice saved.");
  await link("See cancelled").click();
  await asks("Cancelled invoices");
  await page.goto(address);
  await button("Bring back").click();
  await expectMessage(
    page,
    "There is already another invoice 900 from this supplier. Cancel that one before bringing this one back.",
  );
  query(`update public.purchases set number = '901'
    where company_id = '${N}' and number = '900' and cancelled_at is null`);
  await button("Bring back").click();
  await expectMessage(page, "The invoice is back.");
  await expect(link("Correct invoice")).toBeVisible();
});

test("N-11. A package corrected later changes a saved line only when someone says so", async () => {
  query(
    `update public.item_packages set quantity = 10 where id = '${row("912")}'`,
  );
  await page.goto(EGGS);
  await expectMessage(
    page,
    "The package changed after this purchase. Open the invoice to see.",
  );
  await page.goto(PURCHASES);
  await invoices()
    .getByRole("link", { name: /^Example Wholesale.*650.00/ })
    .click();
  await has(
    "It was saved as 720 units. With the package of today it would be 600 units.",
  );
  await button("Use 600 units in this line").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Use 600 units" }).click();
  await expectMessage(page, "Line updated.");
  await expect(page.getByText(/With the package of today/)).toHaveCount(0);
});

test("N-11b. The list shows 30 invoices at a time", async () => {
  query(`insert into public.purchases (company_id, supplier_id, invoice_date, total)
    select '${N}', '${row("922")}', date '2025-01-01' + n, 100 + n
    from generate_series(1, 30) as n`);
  await page.goto(PURCHASES);
  await expect(invoices()).toHaveCount(30);
  await link("See older").click();
  await expect(invoices().last()).toContainText("2 Jan 2025 · R$ 101.00");
  await expect(link("See older")).toHaveCount(0);
  await link("See newer").click();
  await expect(invoices()).toHaveCount(30);
});

test("N-12. Manager and chef have no screen, and their requests write nothing", async ({
  baseURL,
}) => {
  // Each action as the owner's phone sends it.
  await page.goto(ATACADO);
  await field("Invoice total").fill("36");
  const lookUp = await capture(page, () => button("Continue").click());
  await came("Mushroom", "1", "36");
  await check();
  await expect(button("Save invoice")).toBeEnabled();
  const save = await capture(page, () => button("Save invoice").click());
  await expectMessage(page, "Invoice saved.");
  const cancel = await capture(page, undo);
  await expectMessage(page, "Invoice cancelled. Its price no longer counts.");
  const restore = await capture(page, undo);
  await expectMessage(page, "The invoice is back.");
  query(
    `update public.item_packages set quantity = 12 where id = '${row("912")}'`,
  );
  await invoices()
    .getByRole("link", { name: /^Example Wholesale.*650.00/ })
    .click();
  await button("Use 720 units in this line").click();
  const recalculate = await capture(page, () =>
    page
      .getByRole("dialog")
      .getByRole("button", { name: "Use 720 units" })
      .click(),
  );
  await expectMessage(page, "Line updated.");
  const invoice = new URL(page.url()).pathname;
  const actions: Captured[] = [lookUp, save, cancel, restore, recalculate];

  const all = () =>
    query(`select id, version, cancelled_at from public.purchases
      where company_id = '${N}' order by id`);
  const before = all();
  const screens = [
    PURCHASES,
    `${PURCHASES}/canceladas`,
    `${PURCHASES}/lancar`,
    ATACADO,
    `${ATACADO}/colocar`,
    `${ATACADO}/insumo-novo`,
    invoice,
  ];
  for (const role of ["manager", "chef"]) {
    query(`update public.memberships set role = '${role}' where company_id = '${N}'
      and user_id = (select id from auth.users where email = 'e2e-n-equipe@restaurante-x.test')`);
    for (const screen of screens) {
      await team.page.goto(screen);
      await expectMessage(team.page, WRONG_ROLE);
      await expect(team.page.getByText("Example Wholesale")).toHaveCount(0);
    }
    await team.page.goto(HOME);
    await asksOn(team.page, "Home");
    await expect(team.page.getByText("Add invoice")).toHaveCount(0);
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

  await page.goto(HOME);
  await tabBar(page).getByRole("link", { name: "Purchases" }).click();
  await asks("Purchases");
});

const asksOn = (other: Page, title: string) =>
  expect(
    other.getByRole("heading", { level: 1, name: title, exact: true }),
  ).toBeVisible();

// The day the goods arrived (#113): the day of São Paulo, as YYYY-MM-DD.
const dayThere = (offset = 0) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(
    new Date(Date.now() + offset * 86_400_000),
  );
const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
const shortDay = (day: string) =>
  `${Number(day.slice(8))} ${MONTHS[Number(day.slice(5, 7)) - 1]}`;
const arrivalOf = () =>
  query(`select coalesce(arrival_date::text, 'empty') from public.purchases
    where company_id = '${N}' and total = 281 and cancelled_at is null`);

test("N-13. Arrived on another day: one tap more, said in the list, and the same day is empty again", async () => {
  const today = dayThere();
  await page.goto(GRANJA);
  await asks("What does the invoice say?");
  await page.getByRole("radio", { name: "Yesterday" }).check();
  await has("Arrived on the invoice date.");
  await button("Arrived on another day").click();
  await field("Day the goods arrived").fill(dayThere(1));
  await field("Invoice total").fill("281");
  await button("Continue").click();
  await has("This day has not come yet. Check when the goods arrived.");
  await field("Day the goods arrived").fill(today);
  await button("Continue").click();
  await came("Egg, box", "1", "281");
  await expect(button(/^Date, total and number/)).toContainText(
    `arrived ${shortDay(today)}`,
  );
  await check();
  await button("Save invoice").click();
  await expectMessage(page, "Invoice saved.");
  expect(arrivalOf()).toEqual([today]);

  await asks("Purchases");
  const saved = invoices().getByRole("link", {
    name: new RegExp(`^Example Farm.*arrived ${shortDay(today)}`),
  });
  await saved.click();
  await has(`Arrived ${shortDay(today)} ${today.slice(0, 4)}`);
  const address = page.url();

  await link("Correct invoice").click();
  await asks("What came?");
  await button(/^Date, total and number/).click();
  await expect(field("Day the goods arrived")).toHaveValue(today);
  await button("Arrived on the invoice date").click();
  await button("Continue").click();
  await check();
  await button("Save invoice").click();
  await expectMessage(page, "Invoice corrected.");
  expect(arrivalOf()).toEqual(["empty"]);

  await page.goto(address);
  await button("Cancel invoice").click();
  await expectMessage(page, "Invoice cancelled. Its price no longer counts.");
});
