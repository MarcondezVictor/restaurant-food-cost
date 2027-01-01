"use client";

import { useToast } from "@/components/ui/Toast";
import {
  archiveSupplier,
  removeProduct,
  restoreProduct,
  restoreSupplier,
} from "../actions.ts";
import type { SupplierResult } from "../types.ts";

export const OFFLINE =
  "No answer from the internet. Refresh the page and check the list before trying again.";

// Runs a change made in one tap and says how it went. `undo` shows up only
// after a success (AGENTS.md 9.4).
export function useChange() {
  const toast = useToast();
  return async (
    call: () => Promise<SupplierResult>,
    undo?: () => void,
  ): Promise<boolean> => {
    // A call that fails on the way: the server may or may not have it.
    const result = await call().catch((): SupplierResult => ({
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
export function useArchiveSupplier(companyId: string) {
  const change = useChange();
  const archive = (supplierId: string) =>
    change(
      () => archiveSupplier({ companyId, supplierId }),
      () => void restore(supplierId),
    );
  const restore = (supplierId: string): Promise<boolean> =>
    change(
      () => restoreSupplier({ companyId, supplierId }),
      () => void archive(supplierId),
    );
  return { archive, restore };
}

export function useRemoveProduct(companyId: string, supplierId: string) {
  const change = useChange();
  const remove = (productId: string) =>
    change(
      () => removeProduct({ companyId, supplierId, productId }),
      () => void restore(productId),
    );
  const restore = (productId: string): Promise<boolean> =>
    change(
      () => restoreProduct({ companyId, supplierId, productId }),
      () => void remove(productId),
    );
  return { remove, restore };
}
