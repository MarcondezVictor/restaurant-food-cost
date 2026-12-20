"use client";

import { useToast } from "@/components/ui/Toast";
import { cancelCount, restoreCount } from "../actions.ts";
import type { InventoryResult } from "../types.ts";

const OFFLINE = "Sem internet. Nada mudou. Tente de novo quando ela voltar.";

// Runs a change made in one tap and says how it went, with the undo only after
// a success.
export function useChange() {
  const toast = useToast();
  return async (
    call: () => Promise<InventoryResult>,
    undo?: () => void,
  ): Promise<boolean> => {
    const result = await call().catch((): InventoryResult => ({
      status: "error",
      message: OFFLINE,
    }));
    const ok = result.status === "ok";
    toast(
      ok
        ? { message: result.message, undo }
        : { tone: "danger", message: result.message },
    );
    return ok;
  };
}

// Each one is the undo of the other.
export function useCancelCount(companyId: string) {
  const change = useChange();
  const cancel = (countId: string) =>
    change(
      () => cancelCount({ companyId, countId }),
      () => void restore(countId),
    );
  const restore = (countId: string): Promise<boolean> =>
    change(
      () => restoreCount({ companyId, countId }),
      () => void cancel(countId),
    );
  return { cancel, restore };
}
