// Replaying a server action from another session (#14, #28): record the POST
// a screen sends, then send it again with other cookies and some values
// swapped, to prove the server, not the screen, decides who may write.
import { expect, type APIRequestContext, type Page } from "@playwright/test";

export type Captured = {
  url: string;
  headers: Record<string, string>;
  body: string;
};

// Records the POST the screen sends to a server action while `act` runs. When
// it sends more than one, `matches` says which one by its body.
export async function capture(
  page: Page,
  act: () => Promise<unknown>,
  matches: (body: string) => boolean = () => true,
): Promise<Captured> {
  const request = page.waitForRequest(
    (r) =>
      r.method() === "POST" &&
      Boolean(r.headers()["next-action"]) &&
      matches(r.postData() ?? ""),
  );
  await act();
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
  };
}

// A value the action received, by name. Two encodings reach a server action:
// - a <form>: multipart fields, whose names React prefixes when the form is
//   bound to useActionState ("_1_email"), so the prefix is matched, not typed;
// - a direct call with an object ({ companyId, inviteId }): JSON keys.
export type Field = { name: string; value: string };

export function field(name: string, value: string): Field {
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

// Adds keys to the object of a direct call, right after `after`. Used to
// prove that extra values sent by a client are ignored.
export function withExtraKeys(
  body: string,
  after: Field,
  extra: Record<string, string>,
): string {
  const json = `"${after.name}":"${after.value}"`;
  expect(
    body,
    `the captured action has ${after.name}=${after.value}`,
  ).toContain(json);
  const added = Object.entries(extra)
    .map(([key, value]) => `,"${key}":"${value}"`)
    .join("");
  return body.split(json).join(json + added);
}

export type Answer = { status: number; text: string; redirect: string };

// Sends the action again from another session (`api` carries its cookies),
// with some values swapped, or with a body built by the caller.
export async function replay(
  api: APIRequestContext,
  action: Captured,
  swaps: [from: Field, to: Field][],
  body = action.body,
): Promise<Answer> {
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
