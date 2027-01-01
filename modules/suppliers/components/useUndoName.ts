"use client";

import type { NameResult } from "../types.ts";
import { useChange } from "./useChange.ts";

// Puts the name of before back, with the same form the person sent. `saved`
// is the name to replace: if someone changed it meanwhile, theirs stays.
export function useUndoName(
  action: (before: unknown, form: unknown) => Promise<NameResult>,
) {
  const change = useChange();
  return (fields: Record<string, string>, saved: string) => {
    const form = new FormData();
    for (const [field, value] of Object.entries(fields)) form.set(field, value);
    form.set("name", fields.seen);
    form.set("seen", saved);
    void change(async () => {
      const result = await action(null, form);
      return result.status === "error"
        ? { status: "error", message: result.message }
        : { status: "ok", message: "Undone. The name from before is back." };
    });
  };
}
