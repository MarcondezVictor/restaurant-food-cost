"use server";

// Server actions of the recipes module, in the AGENTS.md section 8 order:
// validate input, check session and role, write and confirm, revalidate,
// return a message in Portuguese. Arguments are unknown and validated from
// scratch.
import { revalidatePath } from "next/cache";
import { checkModule } from "@/lib/modules/guard";
import { createClient } from "@/lib/supabase/server";
import { isUuid } from "@/modules/core/rules";
import { getLinkedItems } from "@/modules/items/queries";
import {
  applyChange,
  CONFLICT,
  contentOf,
  readChange,
  readContent,
  toRows,
  wayInside,
} from "./changes.ts";
import { getRecipe, getRecipesInside } from "./queries.ts";
import { loopPhrase } from "./text.ts";
import type { RecipeContent, RecipeResult, SavedRecipe } from "./types.ts";

// The recipe lives on the screen of the item, for the same people.
const MODULE = "items.list";
const COMPANY_NOT_FOUND =
  "Empresa não encontrada. Volte à tela inicial e tente de novo.";
const ITEM_NOT_FOUND =
  "Insumo não encontrado, ou já arquivado. Volte para a lista.";
const UNREADABLE =
  "Não deu para ler essa resposta. Atualize a tela e responda de novo.";
const FAILED = "Não deu para salvar agora. Tente de novo.";

const failed = (message: string) => ({ status: "error", message }) as const;

function readObject(input: unknown): Record<string, unknown> {
  return typeof input === "object" && input !== null
    ? (input as Record<string, unknown>)
    : {};
}

// null: there was no recipe. undefined: not a version.
const readVersion = (value: unknown): number | null | undefined =>
  value === null || (Number.isSafeInteger(value) && Number(value) > 0)
    ? (value as number | null)
    : undefined;

// Input: { companyId, itemId, seen, change }. `seen` is the version that was
// on the screen: nothing is written over another one.
export async function changeRecipe(input: unknown): Promise<RecipeResult> {
  const { companyId, itemId, seen: sent, change: typed } = readObject(input);
  if (!isUuid(companyId)) return failed(COMPANY_NOT_FOUND);
  if (!isUuid(itemId)) return failed(ITEM_NOT_FOUND);
  const seen = readVersion(sent);
  const change = readChange(typed);
  if (seen === undefined || !change) return failed(UNREADABLE);

  const access = await checkModule(MODULE, companyId);
  if (!access.ok) return failed(access.result.message);

  const addedId = change.kind === "yield" ? null : change.itemId;
  const [recipe, items] = await Promise.all([
    getRecipe(companyId, itemId),
    getLinkedItems(companyId, addedId ? [itemId, addedId] : [itemId]),
  ]);
  const made = items.find(({ id }) => id === itemId);
  if (!made || made.archived || made.kind !== "prepared")
    return failed(ITEM_NOT_FOUND);
  const before = contentOf(recipe);
  const added = items.find(({ id }) => id === addedId);
  const wanted = applyChange(before, change, made, added);
  if (!wanted.ok)
    return wanted.message === CONFLICT
      ? conflict(companyId)
      : failed(wanted.message);

  const isNew =
    change.kind === "line" &&
    !before.lines.some((one) => one.itemId === addedId);
  const saved = await save(companyId, itemId, seen, wanted.value);
  if (saved.status !== "ok") return saved;
  return {
    status: "ok",
    version: saved.version ?? recipe?.version ?? 1,
    message:
      change.kind === "out"
        ? `“${added?.name ?? "Ingrediente"}” saiu da receita.`
        : isNew
          ? `“${added!.name}” entrou na receita.`
          : "Salvo.",
    // Written over the version that was read here, so `before` is what was
    // there. Nothing was written: there is nothing to undo.
    ...(saved.version !== null && {
      undo: { seen: saved.version, back: before },
    }),
  };
}

// Input: { companyId, itemId, seen, back }, as changeRecipe returned.
export async function undoRecipe(input: unknown): Promise<RecipeResult> {
  const { companyId, itemId, seen: sent, back: typed } = readObject(input);
  if (!isUuid(companyId)) return failed(COMPANY_NOT_FOUND);
  if (!isUuid(itemId)) return failed(ITEM_NOT_FOUND);
  const seen = readVersion(sent);
  const back = readContent(typed);
  if (!seen || !back) return failed(UNREADABLE);

  const access = await checkModule(MODULE, companyId);
  if (!access.ok) return failed(access.result.message);

  const saved = await save(companyId, itemId, seen, back);
  return saved.status === "ok"
    ? {
        status: "ok",
        version: saved.version ?? seen,
        message: "Desfeito. A receita de antes voltou.",
      }
    : saved;
}

function conflict(companyId: string) {
  revalidatePath(`/empresa/${companyId}/insumos`, "layout");
  return { status: "conflict", message: CONFLICT } as const;
}

// `version`: the one it has now, or null when it was already like this.
async function save(
  companyId: string,
  itemId: string,
  seen: number | null,
  wanted: RecipeContent,
): Promise<
  | { status: "ok"; version: number | null }
  | { status: "conflict" | "error"; message: string }
> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("save_recipe", {
    company_id: companyId,
    item_id: itemId,
    seen_version: seen,
    ...toRows(wanted),
  });

  if (error?.message.includes("cannot go into itself"))
    return failed(await loopIn(companyId, itemId, wanted));
  // 23503: a unit changed, or something is not there any more.
  if (error?.code === "23503") return conflict(companyId);
  if (error) return failed(FAILED);
  const saved = data as SavedRecipe | null;
  if (saved === "conflict") return conflict(companyId);
  if (saved !== "created" && saved !== "corrected" && saved !== "same")
    return failed(FAILED);

  revalidatePath(`/empresa/${companyId}/insumos`, "layout");
  return {
    status: "ok",
    version: saved === "same" ? null : (seen ?? 0) + 1,
  };
}

// Which preparation already has this one inside.
async function loopIn(
  companyId: string,
  itemId: string,
  { lines }: RecipeContent,
): Promise<string> {
  const inside = lines.map((one) => one.itemId);
  const recipes = await getRecipesInside(companyId, inside);
  const way = inside
    .map((id) => wayInside(id, itemId, recipes))
    .find((one) => one !== null);
  // Someone changed the other recipe meanwhile.
  if (!way) return FAILED;
  const items = await getLinkedItems(companyId, way);
  return loopPhrase(
    way.map(
      (id) => items.find((one) => one.id === id)?.name ?? "Outro preparo",
    ),
  );
}
