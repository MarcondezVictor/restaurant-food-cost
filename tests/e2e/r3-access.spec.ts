// R3 access rules end to end (#14): home per role, wrong-role and
// not-member pages, and server actions replayed with and without permission.
// Self-contained: its own company (Restaurante Z) and e2e-z-... accounts, so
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
  newPhone,
  note,
  signIn,
} from "./phone.ts";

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

const WRONG_ROLE =
  "Essa tela é do dono e do administrador. Se precisar dela, fale com o dono.";
const NOT_MEMBER = "Esse link não é de uma empresa sua. Volte para o início.";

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

// --- replaying a server action ----------------------------------------------

type Captured = { url: string; headers: Record<string, string>; body: string };

// Records the POST a form sends to its server action.
async function capture(page: Page, submit: () => Promise<void>) {
  const request = page.waitForRequest(
    (r) => r.method() === "POST" && Boolean(r.headers()["next-action"]),
  );
  await submit();
  const sent = await request;
  const headers = await sent.allHeaders();
  // The replay carries the other person's cookies, never the original ones.
  delete headers.cookie;
  delete headers["content-length"];
  delete headers.host;
  return {
    url: sent.url(),
    headers,
    body: sent.postDataBuffer()!.toString("utf8"),
  } satisfies Captured;
}

// A value the action received, by name. Two encodings reach a server action:
// - a <form>: multipart fields, whose names React prefixes when the form is
//   bound to useActionState ("_1_email"), so the prefix is matched, not typed;
// - a direct call with an object ({ companyId, inviteId }): JSON keys.
type Field = { name: string; value: string };

function field(name: string, value: string): Field {
  return { name, value };
}

function escapeRegExp(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function swapField(body: string, from: Field, to: Field): string {
  const multipart = new RegExp(
    `(name="(?:_\\d+_)?)${escapeRegExp(from.name)}("\\r\\n\\r\\n)${escapeRegExp(from.value)}\\r\\n`,
  );
  if (multipart.test(body)) {
    return body.replace(multipart, (_all, before: string, after: string) => {
      return `${before}${to.name}${after}${to.value}\r\n`;
    });
  }
  const json = `"${from.name}":"${from.value}"`;
  expect(body, `the captured action has ${from.name}=${from.value}`).toContain(
    json,
  );
  return body.split(json).join(`"${to.name}":"${to.value}"`);
}

// Sends the same action again from another session, with some values
// swapped. Returns what the server answered.
async function replay(
  api: APIRequestContext,
  action: Captured,
  swaps: [from: Field, to: Field][],
) {
  let body = action.body;
  for (const [from, to] of swaps) body = swapField(body, from, to);
  const response = await api.post(action.url, {
    headers: action.headers,
    data: Buffer.from(body, "utf8"),
    maxRedirects: 0,
  });
  return {
    status: response.status(),
    text: await response.text(),
    // Set when the action redirected (no session: to the sign-in screen).
    redirect: response.headers()["x-action-redirect"] ?? "",
  };
}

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
  await page.getByLabel("E-mail da pessoa").fill(email);
  await page.getByRole("radio", { name: role }).check();
  await page.getByRole("button", { name: "Criar convite" }).click();
}

// --- steps ------------------------------------------------------------------

test("R3-01. Everyone signs in; fixture: Restaurante Z with one person per role", async () => {
  for (const person of Object.keys(PEOPLE) as Person[]) {
    await signIn(phones[person].page, PEOPLE[person]);
  }
  note(`psql: ${runFixture("e2e-roles.sql") || "DO"}`);
});

test("R3-02. Home per role: owner and admin see the invite module, manager and chef do not", async () => {
  const expected: [Person, string, boolean][] = [
    ["dono", "você é dono", true],
    ["admin", "você é administrador", true],
    ["gerente", "você é gerente", false],
    ["chef", "você é chef", false],
  ];
  for (const [person, role, seesInvites] of expected) {
    const { page } = phones[person];
    await page.goto("/");
    await expect(page).toHaveURL(new RegExp(`/empresa/${Z}$`));
    await expect(page.getByText(role)).toBeVisible();
    const link = page.getByRole("link", { name: "Convidar pessoa" });
    if (seesInvites) {
      await expect(link).toBeVisible();
    } else {
      await expect(link).toHaveCount(0);
      await expect(
        page.getByText("Por enquanto o app é só do dono e do administrador."),
      ).toBeVisible();
    }
    await expectNoSideScroll(page, `r3-home-${person}`);
  }
});

test("R3-03. The admin may invite every role except owner", async () => {
  const { page } = phones.admin;
  await page.getByRole("link", { name: "Convidar pessoa" }).click();
  for (const role of ["administrador", "gerente", "chef"]) {
    await expect(page.getByRole("radio", { name: role })).toBeVisible();
  }
  await expect(page.getByRole("radio", { name: "dono" })).toHaveCount(0);
  note("radios: administrador, gerente, chef; no dono");
});

test("R3-04. Wrong role: manager and chef opening the invite screen by URL see no data", async () => {
  for (const person of ["gerente", "chef"] as const) {
    const { page } = phones[person];
    await page.goto(`/empresa/${Z}/convites`);
    await expect(
      page.getByRole("heading", { name: "Tela sem acesso" }),
    ).toBeVisible();
    await expect(page.getByText(WRONG_ROLE)).toBeVisible();
    await expect(page.getByLabel("E-mail da pessoa")).toHaveCount(0);
    await expect(page.getByText("Convites pendentes")).toHaveCount(0);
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
      page.getByRole("heading", { name: "Empresa não encontrada" }),
    ).toBeVisible();
    await expect(page.getByText(NOT_MEMBER)).toBeVisible();
    await expect(page.getByText("Restaurante Z")).toHaveCount(0);
    note(`${path}: 404, "Empresa não encontrada", no company data`);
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
    "Convite criado: e2e-z-convite@restaurante-x.test como chef. Agora mande o link de entrada para essa pessoa.",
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
      message: `Convite criado: ${email("dono")} como chef.`,
      written: true,
    },
    {
      who: "admin",
      api: phones.admin.api,
      swaps: [swapEmail("admin")],
      message: `Convite criado: ${email("admin")} como chef.`,
      written: true,
    },
    {
      who: "admin-as-owner",
      api: phones.admin.api,
      swaps: [
        swapEmail("admin-as-owner"),
        [field("role", "chef"), field("role", "owner")],
      ],
      message: "Só o dono convida outro dono. Escolha outro papel.",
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
    `Convite criado: ${target} como chef. Agora mande o link de entrada para essa pessoa.`,
  );
  await invite(page, ownerInvite, "dono");
  await expectMessage(
    page,
    `Convite criado: ${ownerInvite} como dono. Agora mande o link de entrada para essa pessoa.`,
  );

  // The owner revokes the invite from R3-06 through the screen; that request
  // is the one replayed.
  const first = pendingInviteId("e2e-z-convite@restaurante-x.test");
  const item = page
    .getByRole("listitem")
    .filter({ hasText: "e2e-z-convite@restaurante-x.test" });
  const action = await capture(page, () =>
    item.getByRole("button", { name: "Cancelar convite" }).click(),
  );
  await expectMessage(
    page,
    "Convite para e2e-z-convite@restaurante-x.test cancelado.",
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
        "Esse convite não pode mais ser cancelado: já foi aceito, já foi cancelado, ou é de dono e só o dono cancela.",
      after: "pending",
    },
    {
      who: "admin",
      api: phones.admin.api,
      email: target,
      id: targetId,
      message: `Convite para ${target} cancelado.`,
      after: "revoked",
    },
    {
      who: "dono on the owner invite",
      api: phones.dono.api,
      email: ownerInvite,
      id: ownerInviteId,
      message: `Convite para ${ownerInvite} cancelado.`,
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
