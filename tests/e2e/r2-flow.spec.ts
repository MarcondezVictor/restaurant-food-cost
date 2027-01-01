// The R2 flow from the PR #12 run, versioned (#14): sign-in by e-mail code,
// invites, roles, the no-access screen and the session refresh in proxy.ts.
// Synthetic accounts only (e2e-...@restaurante-x.test). Selectors by role,
// label and visible text, never by CSS class. Steps run in order and share
// the people's phones.
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { query, runFixture } from "./db.ts";
import {
  askForCode,
  EMAIL,
  expectMessage,
  expectNoSideScroll,
  newPhone,
  note,
  header,
  signIn,
  tabBar,
  typeCode,
  X,
  Y,
} from "./phone.ts";

test.describe.configure({ mode: "serial" });

type Phone = { context: BrowserContext; page: Page };
let dono: Phone;
let outro: Phone;
let gerente: Phone;
let cozinha: Phone;

test.beforeAll(async ({ browser }) => {
  dono = await newPhone(browser);
  outro = await newPhone(browser);
  gerente = await newPhone(browser);
  cozinha = await newPhone(browser);
});

test.afterAll(async () => {
  for (const phone of [dono, outro, gerente, cozinha]) {
    await phone?.context.close();
  }
});

async function openInvites(page: Page) {
  await page.goto(`/empresa/${X}`);
  await tabBar(page).getByRole("link", { name: "Team" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Invite someone" }),
  ).toBeVisible();
}

async function invite(page: Page, email: string, role: string) {
  await page.getByLabel("Their email").fill(email);
  await page.getByRole("radio", { name: role }).check();
  await page.getByRole("button", { name: "Create invite" }).click();
}

// On the invites screen, the only list is the pending invites.
function pendingList(page: Page) {
  return page.getByRole("listitem");
}

test("01. Signed out: / sends to the sign-in screen", async () => {
  const { page } = dono;
  await page.goto("/");
  await expect(page).toHaveURL(/\/entrar$/);
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await expectNoSideScroll(page, "01-entrar");
});

let ownerCode = "";

test("02. A wrong code shows a message in Portuguese", async () => {
  const { page } = dono;
  ownerCode = await askForCode(page, EMAIL.dono);
  const wrong = ownerCode === "000000" ? "111111" : "000000";
  await typeCode(page, wrong);
  await expectMessage(
    page,
    "Wrong or expired code. Use the code in the latest email or tap “Send another code”.",
  );
  await expectNoSideScroll(page, "02-codigo-errado");
});

test("03. Asking for another code right away hits the Auth limit", async () => {
  const { page } = dono;
  await page.getByRole("button", { name: "Send another code" }).click();
  await expectMessage(
    page,
    "Too many codes in a short time. Wait 1 minute and ask again.",
  );
});

test("04. The right code signs in; no company yet, no-access screen", async () => {
  const { page } = dono;
  await typeCode(page, ownerCode);
  await expect(
    page.getByRole("heading", { name: "No access yet" }),
  ).toBeVisible();
  await expect(page.getByText("Ask the owner for an invite.")).toBeVisible();
  await expectNoSideScroll(page, "03-sem-acesso");
});

test("05. Fixture: Restaurant X (e2e-dono) and Y (e2e-outro)", async () => {
  await signIn(outro.page, EMAIL.outro);
  note(`psql: ${runFixture("e2e-companies.sql") || "DO"}`);
  note(`rerun: ${runFixture("e2e-companies.sql") || "DO"}`);
});

test("06. Owner home: company and role, tab bar with Home, Purchases, Stock, Ingredients and Team", async () => {
  const { page } = dono;
  await page.goto("/");
  await expect(page).toHaveURL(new RegExp(`/empresa/${X}$`));
  await expect(
    page.getByRole("heading", { level: 1, name: "Home" }),
  ).toBeVisible();
  await expect(header(page).getByText("Restaurant X")).toBeVisible();
  await expect(tabBar(page).getByRole("link")).toHaveText([
    "Home",
    "Purchases",
    "Stock",
    "Ingredients",
    "Team",
  ]);
  await expect(
    tabBar(page).getByRole("link", { name: "Home" }),
  ).toHaveAttribute("aria-current", "page");
  note(
    "header: Restaurant X; tabs: Home (current), Purchases, Stock, Ingredients, Team",
  );
  await expect(header(page).getByText("owner")).toBeVisible();
  await expectNoSideScroll(page, "04-home-dono");
});

test("07. Owner invites the manager", async () => {
  const { page } = dono;
  await openInvites(page);
  await invite(page, EMAIL.gerente, "manager");
  await expectMessage(
    page,
    `Invite created: ${EMAIL.gerente} as manager. Now send them the sign-in link.`,
  );
  await expect(pendingList(page).getByText(EMAIL.gerente)).toBeVisible();
  await expect(page.getByLabel("Their email")).toHaveValue("");
  await expectNoSideScroll(page, "05-convite-criado");
});

test("08. A second pending invite for the same e-mail is refused; the form keeps what was typed", async () => {
  const { page } = dono;
  await invite(page, EMAIL.gerente, "chef");
  await expectMessage(
    page,
    "This email already has an open invite. Cancel it in the list below to send a new one.",
  );
  await expect(page.getByLabel("Their email")).toHaveValue(EMAIL.gerente);
  await expect(page.getByRole("radio", { name: "chef" })).toBeChecked();
  await expectNoSideScroll(page, "06-convite-repetido");
});

test("09. Inviting someone who is already a member is refused with the current role", async () => {
  const { page } = dono;
  await invite(page, EMAIL.dono, "chef");
  await expectMessage(
    page,
    "This email is already on the team as owner. An invite does not change the role.",
  );
  await expectNoSideScroll(page, "07-ja-e-membro");
});

test("10. Owner creates a chef invite and cancels it (one tap, toast with undo)", async () => {
  const { page } = dono;
  await invite(page, EMAIL.chef, "chef");
  const item = pendingList(page).filter({ hasText: EMAIL.chef });
  await expect(item).toBeVisible();
  await item.getByRole("button", { name: "Cancel invite" }).click();
  await expectMessage(page, `Invite for ${EMAIL.chef} cancelled.`);
  await expectNoSideScroll(page, "08-convite-cancelado");
  await expect(pendingList(page).filter({ hasText: EMAIL.chef })).toHaveCount(
    0,
  );
  const [revoked] = query(
    `select revoked_at is not null from public.invites where email = '${EMAIL.chef}';`,
  );
  expect(revoked).toBe("t");
  note("revoked_at is set in the database");
});

test("11. Manager signs in with the code: invite accepted, home shows the role", async () => {
  const { page } = gerente;
  await signIn(page, EMAIL.gerente);
  await expect(page).toHaveURL(new RegExp(`/empresa/${X}$`));
  await expect(page.getByText("you are a manager")).toBeVisible();
  // One tab only (Início) is no bar at all.
  await expect(tabBar(page)).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Team" })).toHaveCount(0);
  await expect(
    page.getByText("For now the app is only for owners and admins."),
  ).toBeVisible();
  await expectNoSideScroll(page, "09-home-gerente");
});

test("12. Manager opening the invite screen by URL sees no data", async () => {
  const { page } = gerente;
  await page.goto(`/empresa/${X}/convites`);
  await expect(page.getByRole("heading", { name: "No access" })).toBeVisible();
  await expect(
    page.getByText("Only the owner and admins can open this. Ask the owner."),
  ).toBeVisible();
  await expect(page.getByLabel("Their email")).toHaveCount(0);
  await expect(page.getByText(EMAIL.chef)).toHaveCount(0);
  await expectNoSideScroll(page, "10-gerente-sem-convite");
});

test("13. Owner: the accepted invite left the list; inviting the manager again names the role", async () => {
  const { page } = dono;
  await page.reload();
  await expect(
    pendingList(page).filter({ hasText: EMAIL.gerente }),
  ).toHaveCount(0);
  await invite(page, EMAIL.gerente, "chef");
  await expectMessage(
    page,
    "This email is already on the team as manager. An invite does not change the role.",
  );
});

test("14. The no-access screen picks up an invite created after sign-in, by refreshing", async () => {
  const { page } = cozinha;
  await signIn(page, EMAIL.cozinha);
  await expect(
    page.getByRole("heading", { name: "No access yet" }),
  ).toBeVisible();
  await expect(
    page.getByText("Once the invite exists, refresh this page.", {
      exact: false,
    }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  await expectNoSideScroll(page, "12-sem-acesso-antes-do-convite");

  await invite(dono.page, EMAIL.cozinha, "chef");
  await expectMessage(
    dono.page,
    `Invite created: ${EMAIL.cozinha} as chef. Now send them the sign-in link.`,
  );

  await page.reload();
  await expect(page).toHaveURL(new RegExp(`/empresa/${X}$`));
  await expect(page.getByText("you are a chef")).toBeVisible();
  note("after refresh the cook is chef of Restaurant X, no sign-out needed");
});

test("15. Database state", async () => {
  const members = query(`
    select u.email || ' | ' || c.name || ' | ' || m.role
    from public.memberships m
    join auth.users u on u.id = m.user_id
    join public.companies c on c.id = m.company_id
    where c.id in ('${X}', '${Y}')
    order by u.email, c.name;`);
  const invites = query(`
    select email || ' | ' || role || ' | ' ||
      case when revoked_at is not null then 'revoked'
           when accepted_at is not null then 'accepted'
           else 'pending' end
    from public.invites
    where company_id in ('${X}', '${Y}')
    order by email;`);
  for (const row of [...members, ...invites]) note(row);
  expect(members).toEqual([
    `${EMAIL.cozinha} | Restaurant X | chef`,
    `${EMAIL.dono} | Restaurant X | owner`,
    `${EMAIL.gerente} | Restaurant X | manager`,
    `${EMAIL.outro} | Restaurant Y | owner`,
  ]);
  expect(invites).toEqual([
    `${EMAIL.chef} | chef | revoked`,
    `${EMAIL.cozinha} | chef | accepted`,
    `${EMAIL.gerente} | manager | accepted`,
  ]);
});

test("16. An owner in two companies sees the list", async () => {
  query(`
    insert into public.memberships (company_id, user_id, role)
    select '${Y}', id, 'owner' from auth.users where email = '${EMAIL.dono}'
    on conflict (company_id, user_id) do nothing;`);
  const { page } = dono;
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Pick a company" }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: /Restaurant X/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Restaurant Y/ })).toBeVisible();
  await expectNoSideScroll(page, "11-lista-empresas");
});

// --- session refresh ---------------------------------------------------------

type Session = {
  access_token: string;
  refresh_token: string;
  expires_at: number;
};

const PREFIX = "base64-";

async function readSession(context: BrowserContext) {
  const parts = (await context.cookies())
    .filter((c) => /^sb-.+-auth-token(\.\d+)?$/.test(c.name))
    .sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }));
  const raw = parts.map((c) => c.value).join("");
  const json = raw.startsWith(PREFIX)
    ? Buffer.from(raw.slice(PREFIX.length), "base64url").toString("utf8")
    : decodeURIComponent(raw);
  return { parts, session: JSON.parse(json) as Session };
}

test("17. Session refresh in proxy.ts: a token marked expired in the cookie is renewed", async () => {
  const { context, page } = dono;
  const before = await readSession(context);
  note(
    `cookie ${before.parts[0].name.replace(/\.\d+$/, "")} in ${before.parts.length} part(s), expires_at ${new Date(before.session.expires_at * 1000).toISOString()}`,
  );

  // Mark the access token as expired in the cookie, keeping its chunks.
  const expired = {
    ...before.session,
    expires_at: Math.floor(Date.now() / 1000) - 60,
  };
  const encoded =
    PREFIX + Buffer.from(JSON.stringify(expired), "utf8").toString("base64url");
  const size = Math.ceil(encoded.length / before.parts.length);
  await context.addCookies(
    before.parts.map((cookie, i) => ({
      ...cookie,
      value: encoded.slice(i * size, (i + 1) * size),
    })),
  );

  const response = await page.goto(`/empresa/${X}`);
  expect(response).not.toBeNull();
  const setCookies = (await response!.headersArray()).filter(
    (h) =>
      h.name.toLowerCase() === "set-cookie" && /sb-.+-auth-token/.test(h.value),
  );
  expect(setCookies.length).toBeGreaterThan(0);
  note(`response sets ${setCookies.length} auth cookie(s)`);

  const after = await readSession(context);
  expect(after.session.access_token).not.toBe(before.session.access_token);
  note("access token was renewed");
  expect(after.session.refresh_token).not.toBe(before.session.refresh_token);
  note("refresh token was rotated");
  expect(after.session.expires_at * 1000).toBeGreaterThan(Date.now());
  note(
    `new expires_at ${new Date(after.session.expires_at * 1000).toISOString()} is in the future`,
  );
  const cacheControl = (await response!.headerValue("cache-control")) ?? "";
  expect(cacheControl).toContain("no-store");
  note(`cache-control: ${cacheControl}`);
  await expect(header(page).getByText("Restaurant X")).toBeVisible();
  note("still signed in after the refresh");
});

test("18. Sign out", async () => {
  const { page } = dono;
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/entrar$/);
  await page.goto(`/empresa/${X}`);
  await expect(page).toHaveURL(/\/entrar$/);
  note("after sign-out, the company page sends to /entrar");
});
