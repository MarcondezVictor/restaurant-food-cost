// The wizard's draft, in the phone's storage: one per person and company.
// Browser only. Storage can be full or turned off; then the answers last
// only while the page is open, and nothing breaks.
import { emptyAnswers, readAnswers, readLoss, type Answers } from "./wizard.ts";

const keyOf = (userId: string, companyId: string) =>
  `insumo-rascunho:1:${userId}:${companyId}`;

// crypto.randomUUID exists only on https and localhost; a phone testing the
// app on the local network has neither.
function newId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0"));
  return [4, 6, 8, 10, 16]
    .map((end, i, ends) => hex.slice(i === 0 ? 0 : ends[i - 1], end).join(""))
    .join("-");
}

export function newDraft(): Answers {
  return emptyAnswers(newId());
}

// null when there is none, or when an older version of the app wrote it.
export function loadDraft(userId: string, companyId: string): Answers | null {
  try {
    const text = localStorage.getItem(keyOf(userId, companyId));
    return text === null ? null : readAnswers(JSON.parse(text));
  } catch {
    return null;
  }
}

// null erases it.
export function saveDraft(
  userId: string,
  companyId: string,
  answers: Answers | null,
): void {
  try {
    const key = keyOf(userId, companyId);
    if (answers) localStorage.setItem(key, JSON.stringify(answers));
    else localStorage.removeItem(key);
  } catch {
    // See the note at the top.
  }
}

// The two weights of a saved item's loss, kept while the person cleans the
// product between one and the other.
export type Weights = { before: string | null; after: string | null };

const weighingKey = (userId: string, itemId: string) =>
  `insumo-pesagem:1:${userId}:${itemId}`;

export function loadWeights(userId: string, itemId: string): Weights | null {
  try {
    const text = localStorage.getItem(weighingKey(userId, itemId));
    const loss = text === null ? null : readLoss(JSON.parse(text));
    return loss?.how === "weigh"
      ? { before: loss.before, after: loss.after }
      : null;
  } catch {
    return null;
  }
}

// null erases them.
export function saveWeights(
  userId: string,
  itemId: string,
  weights: Weights | null,
): void {
  try {
    const key = weighingKey(userId, itemId);
    if (weights)
      localStorage.setItem(key, JSON.stringify({ how: "weigh", ...weights }));
    else localStorage.removeItem(key);
  } catch {
    // See the note at the top.
  }
}
