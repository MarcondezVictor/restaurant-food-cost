// The answers of a count in the phone's storage: one draft per person, company
// and count. Browser only. Storage can be full or turned off; then it lasts
// only while the page is open, and nothing breaks.
import { NO_DRAFT, readDraft } from "./counting.ts";
import type { CountDraft } from "./types.ts";

export type Where = { userId: string; companyId: string; countId: string };

const keyOf = ({ userId, companyId, countId }: Where) =>
  `contagem-rascunho:1:${userId}:${companyId}:${countId}`;

export function loadCount(where: Where): CountDraft {
  try {
    const text = localStorage.getItem(keyOf(where));
    return (text && readDraft(JSON.parse(text))) || NO_DRAFT;
  } catch {
    return NO_DRAFT;
  }
}

export function keepCount(where: Where, draft: CountDraft): void {
  try {
    if (draft.answers.length > 0 || draft.goOn)
      localStorage.setItem(keyOf(where), JSON.stringify(draft));
    else localStorage.removeItem(keyOf(where));
  } catch {
    // See the note at the top.
  }
}
