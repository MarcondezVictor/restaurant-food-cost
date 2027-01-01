"use client";

import { useToast } from "@/components/ui/Toast";
import { cancelPurchase, restorePurchase } from "../actions.ts";
import type { PurchaseResult } from "../types.ts";

const OFFLINE =
  "No answer from the internet. Refresh the page and check the invoice before trying again.";

// Runs a change made in one tap and says how it went, with the undo only after
// a success.
export function useChange() {
  const toast = useToast();
  return async (
    call: () => Promise<PurchaseResult>,
    undo?: () => void,
  ): Promise<boolean> => {
    const result = await call().catch((): PurchaseResult => ({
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
export function useCancelPurchase(companyId: string) {
  const change = useChange();
  const cancel = (purchaseId: string) =>
    change(
      () => cancelPurchase({ companyId, purchaseId }),
      () => void restore(purchaseId),
    );
  const restore = (purchaseId: string): Promise<boolean> =>
    change(
      () => restorePurchase({ companyId, purchaseId }),
      () => void cancel(purchaseId),
    );
  return { cancel, restore };
}
