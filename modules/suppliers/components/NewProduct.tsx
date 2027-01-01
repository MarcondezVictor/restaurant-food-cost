"use client";

// The wizard of a new item, opened from a supplier. "Looks right" saves the
// item, puts it in the list and goes back to the supplier.
import { useRouter } from "next/navigation";
import { useToast } from "@/components/ui/Toast";
import { ItemWizard } from "@/modules/items/components/ItemWizard";
import type { SaveItemResult } from "@/modules/items/types";
import type { Answers } from "@/modules/items/wizard";
import { saveNewProduct } from "../actions.ts";
import type { Supplier } from "../types.ts";
import { useRemoveProduct } from "./useChange.ts";

export function NewProduct({
  companyId,
  userId,
  names,
  supplier,
  supplierPath,
  opens,
}: {
  companyId: string;
  userId: string;
  names: { id: string; name: string }[];
  supplier: Supplier;
  supplierPath: string;
  // As in AddProduct.
  opens?: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const { remove } = useRemoveProduct(companyId, supplier.id);
  const add = `${supplierPath}/colocar`;
  const next = `${add}?insumo=`;

  async function save(answers: Answers): Promise<SaveItemResult> {
    const result = await saveNewProduct({
      companyId,
      supplierId: supplier.id,
      answers,
    });
    const { message } = result;
    if (result.status === "added") {
      // The item stays: the person confirmed it. Only the list is undone.
      toast({ message, undo: () => void remove(result.productId) });
      router.replace(opens ? opens + result.productId : supplierPath);
      return { status: "ok", message };
    }
    if (result.status === "ask") {
      if (result.reason) toast({ tone: "danger", message: result.reason });
      router.replace(next + answers.id);
      return { status: "ok", message };
    }
    return result;
  }

  return (
    <ItemWizard
      companyId={companyId}
      userId={userId}
      names={names}
      origin={{
        label: supplier.name,
        href: add,
        draft: supplier.id,
        next,
        save,
      }}
    />
  );
}
