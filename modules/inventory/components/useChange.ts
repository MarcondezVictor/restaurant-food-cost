"use client";

import { useToast } from "@/components/ui/Toast";
import {
  cancelCount,
  restoreCount,
  undoCosts,
  updateCosts,
} from "../actions.ts";
import type { InventoryResult, UpdateCostsResult } from "../types.ts";

export const OFFLINE =
  "Sem internet. Nada mudou. Tente de novo quando ela voltar.";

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

// Stores the costs of today in a closed count. `onStored` says if they are
// there, after the update and after its undo.
export function useCosts(companyId: string) {
  const toast = useToast();
  const change = useChange();
  return async (
    { countId, itemId = null }: { countId: string; itemId?: string | null },
    onStored?: (isStored: boolean) => void,
  ) => {
    const result = await updateCosts({ companyId, countId, itemId }).catch(
      (): UpdateCostsResult => ({ status: "error", message: OFFLINE }),
    );
    if (result.status !== "ok")
      return toast({ tone: "danger", message: result.message });
    const { id, message } = result;
    const undo = async () => {
      if (await change(() => undoCosts({ companyId, id }))) onStored?.(false);
    };
    toast({ message, undo: id === null ? undefined : () => void undo() });
    onStored?.(true);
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
