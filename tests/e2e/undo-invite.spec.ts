// Undo cancelling an invite (#28), end to end: one-tap cancel with a toast,
// "Desfazer" inserting a new invite, the toast ending after 8 s, a call that
// fails on the way, the invite form keeping what is typed while sending, and
// the restore action replayed with and without permission. Self-contained:
// its own company (Restaurante W) and e2e-w-... accounts. Selectors by role,
// label and visible text; no fixed waits (held and aborted requests, and the
// page clock, instead).
import {
  expect,
  test,
  type APIRequestContext,
  type BrowserContext,
  type Page,
} from "@playwright/test";
import { query, runFixture } from "./db.ts";
import { expectMessage, newPhone, note, signIn } from "./phone.ts";
import { capture, field, replay, withExtraKeys, type Field } from "./replay.ts";

test.describe.configure({ mode: "serial" });

const W = "e2e00000-0000-0000-0000-000000000004";
const INVITES = `/empresa/${W}/convites`;

const PEOPLE = {
  dono: "e2e-w-dono@restaurante-x.test",
  admin: "e2e-w-admin@restaurante-x.test",
  gerente: "e2e-w-gerente@restaurante-x.test",
  chef: "e2e-w-chef@restaurante-x.test",
  fora: "e2e-w-fora@restaurante-x.test",
  pessoa: "e2e-w-pessoa@restaurante-x.test",
} as const;
type Person = keyof typeof PEOPLE;

const mail = (name: string) => `e2e-w-${name}@restaurante-x.test`;

const WRONG_ROLE =
  "Essa tela é do dono e do administrador. Se precisar dela, fale com o dono.";
const NOT_MEMBER = "Esse link não é de uma empresa sua. Volte para o início.";
const RESTORED = "Convite de volta.";
const CANCEL_OFFLINE =
  "Não deu para cancelar agora. Confira a internet e tente de novo.";
const RESTORE_OFFLINE =
  "Não deu para desfazer agora. Confira a internet e veja se o convite voltou para a lista.";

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

const LABEL: Record<string, string> = {
  owner: "dono",
  admin: "administrador",
  manager: "gerente",
  chef: "chef",
};

// Every invite row for an e-mail, oldest first: "state|role".
function rows(email: string): string[] {
  return query(`
    select case when revoked_at is not null then 'revoked'
                when accepted_at is not null then 'accepted'
                else 'pending' end || '|' || role
    from public.invites where email = '${email}' order by created_at;`);
}

function lastCancelledId(email: string): string {
  const [id] = query(
    `select id from public.invites where email = '${email}' and revoked_at is not null order by created_at desc limit 1;`,
  );
  expect(id, `a cancelled invite for ${email}`).toBeTruthy();
  return id;
}

async function createInvite(page: Page, email: string, role = "chef") {
  await page.getByLabel("E-mail da pessoa").fill(email);
  await page.getByRole("radio", { name: LABEL[role] }).check();
  await page.getByRole("button", { name: "Criar convite" }).click();
  // The message alone is not enough: creating the same e-mail a second time
  // shows the same text that is already on screen. The field keeps the
  // e-mail until this submit's result arrives and clears it on success, so
  // an empty field means this invite is in the database.
  await expect(page.getByLabel("E-mail da pessoa")).toHaveValue("");
  await expectMessage(
    page,
    `Convite criado: ${email} como ${LABEL[role]}. Agora mande o link de entrada para essa pessoa.`,
  );
}

function cancelButton(page: Page, email: string) {
  return page
    .getByRole("listitem")
    .filter({ hasText: email })
    .getByRole("button", { name: "Cancelar convite" });
}

async function cancel(page: Page, email: string) {
  await cancelButton(page, email).click();
  await expectMessage(page, `Convite para ${email} cancelado.`);
}

// Requests to the invites screen; the handlers pick the server action calls
// (POST with a Next-Action header). One function, so unroute finds it.
const ON_INVITES = (url: URL) => url.pathname === INVITES;

// --- steps ------------------------------------------------------------------

test("U-01. Everyone signs in; fixture: Restaurante W with one person per role", async () => {
  for (const person of ["dono", "admin", "gerente", "chef", "fora"] as const) {
    await signIn(phones[person].page, PEOPLE[person]);
  }
  note(`psql: ${runFixture("e2e-undo.sql") || "DO"}`);
  await phones.dono.page.goto(INVITES);
});

test("U-02. Typing the next invite while the previous one is still sending keeps what was typed", async () => {
  const { page } = phones.dono;
  const first = mail("primeiro");
  const next = mail("segundo");

  // Hold the first create call until the next invite is typed.
  let release!: () => void;
  const released = new Promise<void>((resolve) => (release = resolve));
  let markHeld!: () => void;
  const held = new Promise<void>((resolve) => (markHeld = resolve));
  let holding = true;
  await page.route(ON_INVITES, async (route) => {
    const request = route.request();
    if (
      holding &&
      request.method() === "POST" &&
      request.headers()["next-action"]
    ) {
      holding = false;
      markHeld();
      await released;
    }
    await route.continue();
  });

  await page.getByLabel("E-mail da pessoa").fill(first);
  await page.getByRole("radio", { name: "chef" }).check();
  await page.getByRole("button", { name: "Criar convite" }).click();
  await held;

  await page.getByLabel("E-mail da pessoa").fill(next);
  await page.getByRole("radio", { name: "gerente" }).check();
  const firstMessage = `Convite criado: ${first} como chef. Agora mande o link de entrada para essa pessoa.`;
  await expect(page.getByText(firstMessage, { exact: true })).toHaveCount(0);
  note(`typed ${next} as gerente before the first message appeared`);

  release();
  await expectMessage(page, firstMessage);
  await page.unroute(ON_INVITES);
  await expect(page.getByLabel("E-mail da pessoa")).toHaveValue(next);
  await expect(page.getByRole("radio", { name: "gerente" })).toBeChecked();
  note(`after the result: the field still holds ${next}, gerente still picked`);
  expect(rows(first)).toEqual(["pending|chef"]);

  await page.getByRole("button", { name: "Criar convite" }).click();
  await expectMessage(
    page,
    `Convite criado: ${next} como gerente. Agora mande o link de entrada para essa pessoa.`,
  );
  await expect(page.getByLabel("E-mail da pessoa")).toHaveValue("");
});

test("U-03. Cancel is one tap with no confirmation; Desfazer brings back a new pending invite", async () => {
  const { page } = phones.dono;
  const email = mail("desfazer");
  await createInvite(page, email);

  await cancel(page, email);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(cancelButton(page, email)).toHaveCount(0);
  expect(rows(email)).toEqual(["revoked|chef"]);
  const cancelledId = lastCancelledId(email);
  note("one tap, no dialog; the invite left the list; database: revoked");

  await page.getByRole("button", { name: "Desfazer" }).click();
  await expectMessage(page, RESTORED);
  await expect(cancelButton(page, email)).toBeVisible();
  expect(rows(email)).toEqual(["revoked|chef", "pending|chef"]);
  expect(lastCancelledId(email)).toBe(cancelledId);
  note(
    "database: the cancelled row kept revoked_at; the restored invite is a new row",
  );
});

test("U-04. After the toast closes (8 s) there is no undo", async () => {
  // A page with the clock under the test's control: no real 8 s wait.
  const page = await phones.dono.context.newPage();
  await page.clock.install();
  await page.goto(INVITES);
  const email = mail("oito-segundos");
  await createInvite(page, email);
  await cancel(page, email);
  await expect(page.getByRole("button", { name: "Desfazer" })).toBeVisible();

  await page.clock.runFor(8_000);
  await expect(page.getByRole("button", { name: "Desfazer" })).toHaveCount(0);
  await expect(
    page.getByText(`Convite para ${email} cancelado.`, { exact: true }),
  ).toHaveCount(0);
  expect(rows(email)).toEqual(["revoked|chef"]);
  note("8 s later on the page clock: toast gone, no Desfazer, still cancelled");
  await page.close();
});

test("U-05. Cancelling while the call fails on the way: red toast, nothing changes", async () => {
  const { page } = phones.dono;
  await page.reload();
  const email = mail("sem-internet");
  await createInvite(page, email);

  await page.route(ON_INVITES, (route) =>
    route.request().method() === "POST" &&
    route.request().headers()["next-action"]
      ? route.abort("internetdisconnected")
      : route.continue(),
  );
  await cancelButton(page, email).click();
  await expectMessage(page, CANCEL_OFFLINE);
  await page.unroute(ON_INVITES);
  await expect(cancelButton(page, email)).toBeVisible();
  expect(rows(email)).toEqual(["pending|chef"]);
  note("database: still pending");
});

test("U-06. Undoing while the call fails on the way: red toast, nothing comes back", async () => {
  const { page } = phones.dono;
  const email = mail("sem-internet");
  await cancel(page, email);

  await page.route(ON_INVITES, (route) =>
    route.request().method() === "POST" &&
    route.request().headers()["next-action"]
      ? route.abort("internetdisconnected")
      : route.continue(),
  );
  await page.getByRole("button", { name: "Desfazer" }).click();
  await expectMessage(page, RESTORE_OFFLINE);
  await page.unroute(ON_INVITES);
  expect(rows(email)).toEqual(["revoked|chef"]);
  note("database: only the cancelled row, no new invite");
});

test("U-07. Replaying the undo: ids only from the client, and only owner and admin bring an invite back", async ({
  request: signedOut,
}) => {
  const { page } = phones.dono;
  await page.reload();

  // The owner's own undo, through the screen, is the request replayed.
  const a = mail("a");
  await createInvite(page, a);
  await cancel(page, a);
  const idA = lastCancelledId(a);
  const action = await capture(page, () =>
    page.getByRole("button", { name: "Desfazer" }).click(),
  );
  await expectMessage(page, RESTORED);
  note(`owner's undo through the screen: ${rows(a).join(", ")}`);

  const on = (id: string): [Field, Field] => [
    field("inviteId", idA),
    field("inviteId", id),
  ];
  const expectAnswer = (
    who: string,
    text: string,
    expected: string | null,
    redirect: string,
  ) => {
    if (expected) expect(text, who).toContain(expected);
    else expect(redirect, who).toMatch(/^\/entrar/);
  };

  // 1. Extra values in the body are ignored: the new invite copies the
  //    cancelled row, never the client.
  const b = mail("b");
  const intruder = mail("intruso");
  await createInvite(page, b);
  await cancel(page, b);
  const tampered = withExtraKeys(action.body, field("inviteId", idA), {
    email: intruder,
    role: "owner",
  });
  const answerB = await replay(
    phones.dono.api,
    action,
    [on(lastCancelledId(b))],
    tampered,
  );
  expectAnswer("owner, tampered", answerB.text, RESTORED, answerB.redirect);
  expect(rows(b)).toEqual(["revoked|chef", "pending|chef"]);
  expect(rows(intruder)).toEqual([]);
  note(
    `owner replay with email "${intruder}" and role "owner" added: ${b} back as chef; ${intruder}: no invite`,
  );

  // 2. Who may not bring an invite back.
  const c = mail("c");
  await createInvite(page, c);
  await cancel(page, c);
  const idC = lastCancelledId(c);
  for (const [who, api, expected] of [
    ["gerente", phones.gerente.api, WRONG_ROLE],
    ["chef", phones.chef.api, WRONG_ROLE],
    ["fora", phones.fora.api, NOT_MEMBER],
    ["signed-out", signedOut, null],
  ] as const) {
    const answer = await replay(api, action, [on(idC)]);
    expectAnswer(who, answer.text, expected, answer.redirect);
    expect(rows(c), who).toEqual(["revoked|chef"]);
    note(
      `${who}: ${expected ? `"${expected}"` : `redirect to ${answer.redirect}`}; ${c}: ${rows(c).join(", ")}`,
    );
  }
  const byAdmin = await replay(phones.admin.api, action, [on(idC)]);
  expectAnswer("admin", byAdmin.text, RESTORED, byAdmin.redirect);
  expect(rows(c)).toEqual(["revoked|chef", "pending|chef"]);
  note(`admin: "${RESTORED}"; ${c}: ${rows(c).join(", ")}`);

  // 3. An admin cannot bring back an owner invite; the owner can.
  const d = mail("d");
  await createInvite(page, d, "owner");
  await cancel(page, d);
  const idD = lastCancelledId(d);
  const adminOnOwner = await replay(phones.admin.api, action, [on(idD)]);
  expectAnswer(
    "admin on an owner invite",
    adminOnOwner.text,
    "Só o dono pode trazer de volta um convite de dono.",
    adminOnOwner.redirect,
  );
  expect(rows(d)).toEqual(["revoked|owner"]);
  const ownerOnOwner = await replay(phones.dono.api, action, [on(idD)]);
  expectAnswer(
    "owner on an owner invite",
    ownerOnOwner.text,
    RESTORED,
    ownerOnOwner.redirect,
  );
  expect(rows(d)).toEqual(["revoked|owner", "pending|owner"]);
  note(
    `admin on an owner invite: refused; owner: back (${rows(d).join(", ")})`,
  );

  // 4. The e-mail already has a new pending invite.
  const e = mail("e");
  await createInvite(page, e);
  await cancel(page, e);
  const idE = lastCancelledId(e);
  await createInvite(page, e);
  const pending = await replay(phones.dono.api, action, [on(idE)]);
  expectAnswer(
    "pending already",
    pending.text,
    "Esse e-mail já tem um convite pendente. Não precisa desfazer.",
    pending.redirect,
  );
  expect(rows(e)).toEqual(["revoked|chef", "pending|chef"]);
  note(`${e} already pending: refused; ${rows(e).join(", ")}`);

  // 5. The person already joined the company.
  await createInvite(page, PEOPLE.pessoa);
  await cancel(page, PEOPLE.pessoa);
  const idP = lastCancelledId(PEOPLE.pessoa);
  await createInvite(page, PEOPLE.pessoa);
  await signIn(phones.pessoa.page, PEOPLE.pessoa);
  await expect(phones.pessoa.page.getByText("você é chef")).toBeVisible();
  const member = await replay(phones.dono.api, action, [on(idP)]);
  expectAnswer(
    "already a member",
    member.text,
    "Essa pessoa já entrou na empresa.",
    member.redirect,
  );
  expect(rows(PEOPLE.pessoa)).toEqual(["revoked|chef", "accepted|chef"]);
  note(`${PEOPLE.pessoa} joined: refused; ${rows(PEOPLE.pessoa).join(", ")}`);
});

test("U-08. Before hydration (app scripts not loaded) the invite form still posts to the server action; nothing goes in the URL", async ({
  browser,
}) => {
  const use = test.info().project.use;
  // The owner's session on a page that never hydrates: the HTML and its
  // inline streaming scripts arrive, the app scripts do not (a slow 3G
  // connection still downloading them). JavaScript stays on, as on a phone.
  const context = await browser.newContext({
    baseURL: use.baseURL,
    viewport: use.viewport,
    isMobile: use.isMobile,
    hasTouch: use.hasTouch,
    locale: use.locale,
    storageState: await phones.dono.context.storageState(),
  });
  const page = await context.newPage();
  await page.route("**/_next/static/chunks/**/*.js", (route) => route.abort());
  const email = mail("sem-js");
  await page.goto(INVITES);
  await page.getByLabel("E-mail da pessoa").fill(email);
  await page.getByRole("radio", { name: "gerente" }).check();
  // Not hydrated: the browser itself posts the form (a document navigation),
  // where a hydrated page would send a fetch.
  const nativePost = page.waitForRequest(
    (request) => request.isNavigationRequest() && request.method() === "POST",
  );
  await page.getByRole("button", { name: "Criar convite" }).click();
  await nativePost;
  note("the form was posted by the browser (native POST), not by React");
  await expectMessage(
    page,
    `Convite criado: ${email} como gerente. Agora mande o link de entrada para essa pessoa.`,
  );
  const url = page.url();
  expect(url).not.toContain("email=");
  expect(url).not.toContain(email);
  expect(url).not.toContain(encodeURIComponent(email));
  expect(rows(email)).toEqual(["pending|manager"]);
  note(
    `not hydrated: invite created (pending|manager); final URL ${new URL(url).pathname}${new URL(url).search}`,
  );
  await context.close();
});

test("U-09. With JavaScript, the submit button shows it is sending and a double tap sends one request", async () => {
  const { page } = phones.dono;
  await page.goto(INVITES);
  const email = mail("toque-duplo");

  let calls = 0;
  let release!: () => void;
  const released = new Promise<void>((resolve) => (release = resolve));
  let markHeld!: () => void;
  const held = new Promise<void>((resolve) => (markHeld = resolve));
  await page.route(ON_INVITES, async (route) => {
    const request = route.request();
    if (request.method() === "POST" && request.headers()["next-action"]) {
      calls += 1;
      markHeld();
      await released;
    }
    await route.continue();
  });

  await page.getByLabel("E-mail da pessoa").fill(email);
  await page.getByRole("radio", { name: "chef" }).check();
  // Two clicks in the same tick, before React can re-render.
  await page
    .getByRole("button", { name: "Criar convite" })
    .evaluate((button: HTMLButtonElement) => {
      button.click();
      button.click();
    });
  await held;
  await expect(
    page.getByRole("button", { name: "Criando convite…" }),
  ).toBeVisible();
  note('while sending, the button reads "Criando convite…"');

  release();
  await expectMessage(
    page,
    `Convite criado: ${email} como chef. Agora mande o link de entrada para essa pessoa.`,
  );
  await page.unroute(ON_INVITES);
  expect(calls).toBe(1);
  expect(rows(email)).toEqual(["pending|chef"]);
  note("two clicks in the same tick: 1 request, 1 invite");
});
