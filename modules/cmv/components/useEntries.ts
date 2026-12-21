"use client";

// Taking an entry out, and the answer of the period. Each one has its undo.
import { useChange } from "@/modules/inventory/components/useChange";
import {
  askPeriodAgain,
  confirmPeriod,
  putBackOutflow,
  takeOutOutflow,
} from "../actions.ts";

export function useEntries(companyId: string) {
  const change = useChange();
  const takeOut = (id: string): Promise<boolean> =>
    change(
      () => takeOutOutflow({ companyId, id }),
      () => void change(() => putBackOutflow({ companyId, id })),
    );
  const confirm = (countId: string): Promise<boolean> =>
    change(
      () => confirmPeriod({ companyId, countId }),
      () => void askAgain(countId),
    );
  const askAgain = (countId: string): Promise<boolean> =>
    change(
      () => askPeriodAgain({ companyId, countId }),
      () => void confirm(countId),
    );
  return { takeOut, confirm, askAgain };
}
