// The draft of an invoice in the phone's storage: one per person, company and
// supplier, and another one for each invoice being corrected. Browser only.
// Storage can be full or turned off; then it lasts only while the page is open,
// and nothing breaks.
import { readDraft } from "./draft.ts";
import type { Draft } from "./types.ts";

// `place`: the id of the supplier, or of the invoice being corrected.
export type Place = { userId: string; companyId: string; place: string };

const keyOf = ({ userId, companyId, place }: Place) =>
  `nota-rascunho:1:${userId}:${companyId}:${place}`;

export function loadInvoice(where: Place): Draft | null {
  try {
    const text = localStorage.getItem(keyOf(where));
    return text === null ? null : readDraft(JSON.parse(text));
  } catch {
    return null;
  }
}

// null erases it.
export function keepInvoice(where: Place, draft: Draft | null): void {
  try {
    if (draft) localStorage.setItem(keyOf(where), JSON.stringify(draft));
    else localStorage.removeItem(keyOf(where));
  } catch {
    // See the note at the top.
  }
}
