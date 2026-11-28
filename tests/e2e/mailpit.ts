// Reads sign-in codes from the local Mailpit of the Supabase CLI. No real
// e-mail is ever sent: Supabase Auth delivers to Mailpit, and the E2E only
// uses e2e-...@restaurante-x.test addresses.

export const MAILPIT_URL =
  process.env.E2E_MAILPIT_URL ?? "http://127.0.0.1:54324";

type MailpitSearch = {
  messages: { ID: string; Subject: string; Created: string; Snippet: string }[];
};

function assertE2eAddress(email: string) {
  if (!/^e2e-[^@]+@restaurante-x\.test$/.test(email)) {
    throw new Error(
      `E2E only uses e2e-...@restaurante-x.test addresses, not "${email}".`,
    );
  }
}

function search(email: string) {
  return `${MAILPIT_URL}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`;
}

// Deletes every message to this address, so the next code read is new.
export async function clearInbox(email: string): Promise<void> {
  assertE2eAddress(email);
  const response = await fetch(search(email), { method: "DELETE" });
  if (!response.ok) {
    throw new Error(`Mailpit refused to clear ${email}: ${response.status}`);
  }
}

// Waits for the sign-in e-mail and returns its 6-digit code.
export async function waitForCode(
  email: string,
  timeoutMs = 15_000,
): Promise<{ code: string; subject: string }> {
  assertE2eAddress(email);
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const response = await fetch(search(email));
    if (response.ok) {
      const { messages } = (await response.json()) as MailpitSearch;
      const latest = messages[0];
      const code = latest?.Snippet.match(/\b(\d{6})\b/)?.[1];
      if (latest && code) return { code, subject: latest.Subject };
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`No sign-in code for ${email} within ${timeoutMs} ms.`);
}
