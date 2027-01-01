"use client";

import { useToast } from "@/components/ui/Toast";
import {
  archiveItem,
  removePackages,
  restoreItem,
  restorePackages,
} from "../actions.ts";
import type { ItemActionResult } from "../types.ts";

type IdsOf = { companyId: string; itemId: string };
type Call<T> = () => Promise<T | { status: "error"; message: string }>;

const OFFLINE =
  "No answer from the internet. Refresh the page and check the list before trying again.";

// Runs an action and says how it went. `undoOf` shows up only after a success.
function useRun() {
  const toast = useToast();
  return async function run<T extends { status: "ok"; message: string }>(
    call: Call<T>,
    undoOf?: (done: T) => void,
  ): Promise<boolean> {
    // If the call fails on the way, the server may or may not have it.
    const result = await call().catch(
      () => ({ status: "error", message: OFFLINE }) as const,
    );
    if (result.status === "error") {
      toast({ tone: "danger", message: result.message });
      return false;
    }
    toast({
      message: result.message,
      undo: undoOf && (() => undoOf(result)),
    });
    return true;
  };
}

// Archives or brings back an item, in one tap. Each one is the undo of the
// other (AGENTS.md 9.4).
export function useArchive(companyId: string) {
  const run = useRun();
  const change = (
    action: (input: unknown) => Promise<ItemActionResult>,
    itemId: string,
    undo?: () => void,
  ) => run(() => action({ companyId, itemId }), undo);

  return {
    archive: (itemId: string) =>
      change(archiveItem, itemId, () => void change(restoreItem, itemId)),
    restore: (itemId: string) =>
      change(restoreItem, itemId, () => void change(archiveItem, itemId)),
  };
}

// The same for a package of an item.
export function usePackageArchive(ids: IdsOf) {
  const run = useRun();
  const remove = (packageIds: string[]) =>
    removePackages({ ...ids, packageIds });
  const restore = (packageIds: string[]) =>
    restorePackages({ ...ids, packageIds });

  return {
    remove: (packageId: string) =>
      run(
        () => remove([packageId]),
        ({ packageIds }) => void run(() => restore(packageIds)),
      ),
    restore: (packageId: string) =>
      run(
        () => restore([packageId]),
        ({ packageIds }) => void run(() => remove(packageIds)),
      ),
  };
}
