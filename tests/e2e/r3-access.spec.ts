// R3 access rules end to end (#14): home per role, wrong-role and
// not-member pages, and server actions replayed with and without permission.
// Self-contained: its own company (Restaurant Z) and e2e-z-... accounts, so
// it also runs alone. Selectors by role, label and visible text.
import {
  expect,
  test,
  type APIRequestContext,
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
import { capture, field, replay, type Field } from "./replay.ts";

test.describe.configure({ mode: "serial" });

const Z = "e2e00000-0000-0000-0000-000000000003";
const NOBODYS = "e2e00000-0000-0000-0000-0000000000ff"; // no such company

const PEOPLE = {
  dono: "e2e-z-dono@restaurante-x.test",
  admin: "e2e-z-admin@restaurante-x.test",
  gerente: "e2e-z-gerente@restaurante-x.test",
  chef: "e2e-z-chef@restaurante-x.test",
  fora: "e2e-z-fora@restaurante-x.test",
} as const;
type Person = keyof typeof PEOPLE;

const WRONG_ROLE = "Only the owner and admins can open this. Ask the owner.";
const NOT_MEMBER = "This link is not for a company of yours.";

const phones = {} as Record<Person, { page: Page; api: APIRequestContext }>;
const contexts: { close(): Promise<void> }[] = [];

test.beforeAll(async ({ browser }) => {
  for (const person of Object.keys(PEOPLE) as Person[]) {
    const { context, page } = await newPhone(browser);
    contexts.push(context);
    phones[person] = { page, api: context.request };
  }
});

test.afterAll(async () => {
  for (const context of contexts) await context.close();
});

function inviteState(email: string): string {
  const rows = query(`
    select case when revoked_at is not null then 'revoked'
                when accepted_at is not null then 'accepted'
                else 'pending' end
    from public.invites where email = '${email}' order by created_at desc limit 1;`);
  return rows[0] ?? "none";
}

function pendingInviteId(email: string): string {
  const [id] = query(
    `select id from public.invites where email = '${email}' and revoked_at is null and accepted_at is null;`,
  );
  expect(id, `pending invite for ${email}`).toBeTruthy();
  return id;
}

async function invite(page: Page, email: string, role: string) {
  await page.getByLabel("Their email").fill(email);
  await page.getByRole("radio", { name: role }).check();
  await page.getByRole("button", { name: "Create invite" }).click();
}

// --- steps ------------------------------------------------------------------

test("R3-01. Everyone signs in; fixture: Restaurant Z with one person per role", async () => {
  for (const person of Object.keys(PEOPLE) as Person[]) {
    await signIn(phones[person].page, PEOPLE[person]);
  }
  note(`psql: ${runFixture("e2e-roles.sql") || "DO"}`);
});

test("R3-02. Home per role: owner and admin see the invite module, manager and chef do not", async () => {
  const expected: [Person, string, boolean][] = [
    ["dono", "owner", true],
    ["admin", "admin", true],
    ["gerente", "you are a manager", false],
    ["chef", "you are a chef", false],
  ];
  for (const [person, role, seesInvites] of expected) {
    const { page } = phones[person];
    await page.goto("/");
    await expect(page).toHaveURL(new RegExp(`/empresa/${Z}$`));
    if (seesInvites) {
      await expect(header(page).getByText(role)).toBeVisible();
      await expect(tabBar(page).getByRole("link")).toHaveText([
        "Home",
        "Purchases",
        "Stock",
        "Ingredients",
        "Team",
      ]);
    } else {
      await expect(page.getByText(role)).toBeVisible();
      await expect(tabBar(page)).toHaveCount(0);
      await expect(
        page.getByText("For now the app is only for owners and admins."),
      ).toBeVisible();
    }
    await expectNoSideScroll(page, `r3-home-${person}`);
  }

  // On the computer the chef has no side menu, so the company header and
  // "Sign out" stay; the owner has them in the side menu only.
  const visible = (page: Page, text: string) =>
    page.getByText(text, { exact: true }).filter({ visible: true });
  for (const [person, sideMenu] of [
    ["chef", false],
    ["dono", true],
  ] as const) {
    const { page } = phones[person];
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`/empresa/${Z}`);
    await expect(page.getByRole("navigation", { name: "Menu" })).toBeVisible({
      visible: sideMenu,
    });
    await expect(header(page)).toBeVisible({ visible: !sideMenu });
    await expect(visible(page, "Restaurant Z")).toHaveCount(1);
    await expect(page.getByRole("button", { name: "Sign out" })).toHaveCount(1);
    await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
    await expectNoSideScroll(page, `r3-home-${person}-computer`);
    await page.setViewportSize({ width: 390, height: 844 });
  }
});

test("R3-03. The admin may invite every role except owner", async () => {
  const { page } = phones.admin;
  await tabBar(page).getByRole("link", { name: "Team" }).click();
  for (const role of ["admin", "manager", "chef"]) {
    await expect(page.getByRole("radio", { name: role })).toBeVisible();
  }
  await expect(page.getByRole("radio", { name: "owner" })).toHaveCount(0);
  note("radios: admin, manager, chef; no owner");
});

test("R3-04. Wrong role: manager and chef opening the invite screen by URL see no data", async () => {
  for (const person of ["gerente", "chef"] as const) {
    const { page } = phones[person];
    await page.goto(`/empresa/${Z}/convites`);
    await expect(
      page.getByRole("heading", { name: "No access" }),
    ).toBeVisible();
    await expect(page.getByText(WRONG_ROLE)).toBeVisible();
    await expect(page.getByLabel("Their email")).toHaveCount(0);
    await expect(page.getByText("Open invites")).toHaveCount(0);
    await expectNoSideScroll(page, `r3-wrong-role-${person}`);
  }
});

test("R3-05. Not a member: the same page for a company of others, one that does not exist and a broken link", async () => {
  const { page } = phones.fora;
  for (const path of [
    `/empresa/${Z}`,
    `/empresa/${Z}/convites`,
    `/empresa/${NOBODYS}`,
    "/empresa/isso-nao-e-um-id",
  ]) {
    const response = await page.goto(path);
    expect(response?.status(), path).toBe(404);
    await expect(
      page.getByRole("heading", { name: "Company not found" }),
    ).toBeVisible();
    await expect(page.getByText(NOT_MEMBER)).toBeVisible();
    await expect(page.getByText("Restaurant Z")).toHaveCount(0);
    note(`${path}: 404, "Company not found", no company data`);
  }
  await expectNoSideScroll(page, "r3-not-member");
});

test("R3-06. Replaying the create-invite action: only owner and admin write", async ({
  request: signedOut,
}) => {
  const { page } = phones.dono;
  await page.goto(`/empresa/${Z}/convites`);
  const action = await capture(page, () =>
    invite(page, "e2e-z-convite@restaurante-x.test", "chef"),
  );
  await expectMessage(
    page,
    "Invite created: e2e-z-convite@restaurante-x.test as chef. Now send them the sign-in link.",
  );

  const email = (who: string) => `e2e-z-replay-${who}@restaurante-x.test`;
  const swapEmail = (who: string): [Field, Field] => [
    field("email", "e2e-z-convite@restaurante-x.test"),
    field("email", email(who)),
  ];

  const cases: {
    who: string;
    api: APIRequestContext;
    swaps: [Field, Field][];
    message: string | null;
    written: boolean;
  }[] = [
    {
      who: "dono",
      api: phones.dono.api,
      swaps: [swapEmail("dono")],
      message: `Invite created: ${email("dono")} as chef.`,
      written: true,
    },
    {
      who: "admin",
      api: phones.admin.api,
      swaps: [swapEmail("admin")],
      message: `Invite created: ${email("admin")} as chef.`,
      written: true,
    },
    {
      who: "admin-as-owner",
      api: phones.admin.api,
      swaps: [
        swapEmail("admin-as-owner"),
        [field("role", "chef"), field("role", "owner")],
      ],
      message: "Only an owner invites an owner. Pick another role.",
      written: false,
    },
    {
      who: "gerente",
      api: phones.gerente.api,
      swaps: [swapEmail("gerente")],
      message: WRONG_ROLE,
      written: false,
    },
    {
      who: "chef",
      api: phones.chef.api,
      swaps: [swapEmail("chef")],
      message: WRONG_ROLE,
      written: false,
    },
    {
      who: "fora",
      api: phones.fora.api,
      swaps: [swapEmail("fora")],
      message: NOT_MEMBER,
      written: false,
    },
    {
      who: "signed-out",
      api: signedOut,
      swaps: [swapEmail("signed-out")],
      message: null,
      written: false,
    },
  ];

  for (const c of cases) {
    const answer = await replay(c.api, action, c.swaps);
    if (c.message) expect(answer.text, c.who).toContain(c.message);
    else expect(answer.redirect, c.who).toMatch(/^\/entrar/);
    const state = inviteState(email(c.who));
    expect(state, c.who).toBe(c.written ? "pending" : "none");
    note(
      `${c.who}: HTTP ${answer.status}, ${c.message ? `"${c.message}"` : `no session, redirect to ${answer.redirect}`}, invite in database: ${state}`,
    );
  }
});

test("R3-07. Replaying the revoke action: only owner and admin revoke, and only the owner revokes an owner invite", async ({
  request: signedOut,
}) => {
  const { page } = phones.dono;
  await page.goto(`/empresa/${Z}/convites`);
  const target = "e2e-z-alvo@restaurante-x.test";
  const ownerInvite = "e2e-z-alvo-dono@restaurante-x.test";
  await invite(page, target, "chef");
  // The form remounts after each result: wait for it before typing again.
  await expectMessage(
    page,
    `Invite created: ${target} as chef. Now send them the sign-in link.`,
  );
  await invite(page, ownerInvite, "owner");
  await expectMessage(
    page,
    `Invite created: ${ownerInvite} as owner. Now send them the sign-in link.`,
  );

  // The owner revokes the invite from R3-06 through the screen; that request
  // is the one replayed.
  const first = pendingInviteId("e2e-z-convite@restaurante-x.test");
  const item = page
    .getByRole("listitem")
    .filter({ hasText: "e2e-z-convite@restaurante-x.test" });
  const action = await capture(page, () =>
    item.getByRole("button", { name: "Cancel invite" }).click(),
  );
  await expectMessage(
    page,
    "Invite for e2e-z-convite@restaurante-x.test cancelled.",
  );

  const targetId = pendingInviteId(target);
  const ownerInviteId = pendingInviteId(ownerInvite);
  const swapTo = (id: string): [Field, Field] => [
    field("inviteId", first),
    field("inviteId", id),
  ];

  const cases: {
    who: string;
    api: APIRequestContext;
    email: string;
    id: string;
    message: string | null;
    after: string;
  }[] = [
    {
      who: "gerente",
      api: phones.gerente.api,
      email: target,
      id: targetId,
      message: WRONG_ROLE,
      after: "pending",
    },
    {
      who: "chef",
      api: phones.chef.api,
      email: target,
      id: targetId,
      message: WRONG_ROLE,
      after: "pending",
    },
    {
      who: "fora",
      api: phones.fora.api,
      email: target,
      id: targetId,
      message: NOT_MEMBER,
      after: "pending",
    },
    {
      who: "signed-out",
      api: signedOut,
      email: target,
      id: targetId,
      message: null,
      after: "pending",
    },
    {
      who: "admin on an owner invite",
      api: phones.admin.api,
      email: ownerInvite,
      id: ownerInviteId,
      message:
        "This invite can no longer be cancelled: it was accepted, already cancelled, or it is for an owner and only an owner cancels it.",
      after: "pending",
    },
    {
      who: "admin",
      api: phones.admin.api,
      email: target,
      id: targetId,
      message: `Invite for ${target} cancelled.`,
      after: "revoked",
    },
    {
      who: "dono on the owner invite",
      api: phones.dono.api,
      email: ownerInvite,
      id: ownerInviteId,
      message: `Invite for ${ownerInvite} cancelled.`,
      after: "revoked",
    },
  ];

  for (const c of cases) {
    const answer = await replay(c.api, action, [swapTo(c.id)]);
    if (c.message) expect(answer.text, c.who).toContain(c.message);
    else expect(answer.redirect, c.who).toMatch(/^\/entrar/);
    const state = inviteState(c.email);
    expect(state, c.who).toBe(c.after);
    note(
      `${c.who}: HTTP ${answer.status}, ${c.message ? `"${c.message}"` : `no session, redirect to ${answer.redirect}`}, invite in database: ${state}`,
    );
  }
});
