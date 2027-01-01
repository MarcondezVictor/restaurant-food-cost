"use client";

// The wizard of a new item, opened from a recipe. "Looks right" saves the item
// and goes on to how much of it goes in.
import { useRouter } from "next/navigation";
import { saveItem } from "@/modules/items/actions";
import { ItemWizard } from "@/modules/items/components/ItemWizard";
import type { SaveItemResult } from "@/modules/items/types";
import type { Answers } from "@/modules/items/wizard";

export function NewIngredient({
  companyId,
  userId,
  names,
  item,
  recipePath,
  isPiece,
}: {
  companyId: string;
  userId: string;
  names: { id: string; name: string }[];
  // The preparation.
  item: { id: string; name: string };
  recipePath: string;
  // It is the piece that is cut into portions.
  isPiece: boolean;
}) {
  const router = useRouter();
  const next = `${recipePath}?passo=${isPiece ? "peca" : "quanto"}-`;

  async function save(answers: Answers): Promise<SaveItemResult> {
    const result = await saveItem({ companyId, answers });
    if (result.status === "ok") router.replace(next + answers.id);
    return result;
  }

  return (
    <ItemWizard
      companyId={companyId}
      userId={userId}
      names={names}
      origin={{
        label: item.name,
        href: `${recipePath}?passo=${isPiece ? "pecas" : "ingredientes"}`,
        draft: item.id,
        next,
        save,
      }}
    />
  );
}
