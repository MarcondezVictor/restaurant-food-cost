"use client";

import { useToast } from "@/components/ui/Toast";
import { archiveItem, restoreItem } from "../actions.ts";
import type { ItemActionResult } from "../types.ts";

const OFFLINE =
  "Sem resposta da internet. Atualize a tela e confira a lista antes de tentar de novo.";

// Archives or brings back an item, in one tap. Each one is the undo of the
// other (AGENTS.md 9.4).
export function useArchive(companyId: string) {
  const toast = useToast();

  // `undo` shows up only after a success.
  async function run(
    action: (input: unknown) => Promise<ItemActionResult>,
    itemId: string,
    undo?: () => void,
  ) {
    let result: ItemActionResult;
    try {
      result = await action({ companyId, itemId });
    } catch {
      // The call failed on the way: the server may or may not have it.
      toast({ tone: "danger", message: OFFLINE });
      return;
    }
    toast(
      result.status === "ok"
        ? { message: result.message, undo }
        : { tone: "danger", message: result.message },
    );
  }

  return {
    archive: (itemId: string) =>
      run(archiveItem, itemId, () => void run(restoreItem, itemId)),
    restore: (itemId: string) =>
      run(restoreItem, itemId, () => void run(archiveItem, itemId)),
  };
}
