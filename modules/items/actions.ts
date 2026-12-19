"use server";

// Server actions of the items module, in the AGENTS.md section 8 order:
// validate input, check session and role, write and confirm, revalidate,
// return a message in Portuguese. Arguments are unknown and validated from
// scratch.
import { revalidatePath } from "next/cache";
import { checkModule } from "@/lib/modules/guard";
import { createClient } from "@/lib/supabase/server";
import { isUuid } from "@/modules/core/rules";
import { getActiveNames, getItem } from "./queries.ts";
import { itemSentences } from "./summary.ts";
import { cleanName, isSameName } from "./text.ts";
import type { ItemActionResult, SaveItemResult } from "./types.ts";
import { nameInUse, readAnswers, toNewItem } from "./wizard.ts";

const MODULE = "items.list";
const COMPANY_NOT_FOUND =
  "Empresa não encontrada. Volte à tela inicial e tente de novo.";
const TRY_AGAIN =
  "Não deu para salvar agora. Suas respostas continuam neste celular. Tente de novo.";

const listPath = (companyId: string) => `/empresa/${companyId}/insumos`;
const failed = (message: string) => ({ status: "error", message }) as const;

function readObject(input: unknown): Record<string, unknown> {
  return typeof input === "object" && input !== null
    ? (input as Record<string, unknown>)
    : {};
}

// Saves what the wizard asked. Input: { companyId, answers }.
export async function saveItem(input: unknown): Promise<SaveItemResult> {
  const { companyId, answers: sent } = readObject(input);
  if (!isUuid(companyId)) return failed(COMPANY_NOT_FOUND);
  const answers = readAnswers(sent);
  if (!answers) {
    return {
      status: "unusable",
      message: "Não deu para ler essas respostas. Comece o cadastro de novo.",
    };
  }
  const item = toNewItem(answers);
  if (!item.ok) return failed(item.message);
  const { id, name, kind, baseUnit, unitSize, loss, packages, countLevel } =
    item.value;

  const access = await checkModule(MODULE, companyId);
  if (!access.ok) return failed(access.result.message);

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_item", {
    company_id: companyId,
    draft_id: id,
    item: {
      name,
      kind,
      base_unit: baseUnit,
      unit_size: unitSize?.value ?? null,
      unit_size_unit: unitSize?.unit ?? null,
      unit_size_status: unitSize?.status ?? null,
      loss_percent: loss.value,
      loss_status: loss.status,
    },
    packages: packages.map((one) => ({
      name: one.name,
      quantity: one.quantity.value,
      quantity_status: one.quantity.status,
    })),
    count_level: countLevel,
  });

  if (error) {
    if (error.message.includes("items_active_name_key")) {
      const names = await getActiveNames(companyId);
      const same = names.find((one) => isSameName(one.name, name));
      return failed(nameInUse(cleanName(same?.name ?? name)));
    }
    return failed(TRY_AGAIN);
  }

  if (data === "different") {
    const saved = await getItem(companyId, id);
    return {
      status: "already-saved",
      message: `“${saved?.name ?? name}” já tinha sido salvo com as respostas de antes. A correção não entrou.`,
      saved: saved ? itemSentences(saved) : [],
    };
  }
  if (data === "taken") {
    return {
      status: "unusable",
      message: "Não deu para salvar este cadastro. Comece de novo.",
    };
  }
  if (data !== "created" && data !== "same") return failed(TRY_AGAIN);

  revalidatePath(listPath(companyId), "layout");
  return { status: "ok", message: `“${name}” cadastrado.` };
}

// Input of both: { companyId, itemId }.
export async function archiveItem(input: unknown): Promise<ItemActionResult> {
  return setArchived(input, new Date().toISOString());
}

export async function restoreItem(input: unknown): Promise<ItemActionResult> {
  return setArchived(input, null);
}

async function setArchived(
  input: unknown,
  archivedAt: string | null,
): Promise<ItemActionResult> {
  const { companyId, itemId } = readObject(input);
  if (!isUuid(companyId)) return failed(COMPANY_NOT_FOUND);
  if (!isUuid(itemId)) {
    return failed("Insumo não encontrado. Atualize a tela e tente de novo.");
  }

  const access = await checkModule(MODULE, companyId);
  if (!access.ok) return failed(access.result.message);

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("items")
    .update({ archived_at: archivedAt })
    .eq("id", itemId)
    .eq("company_id", companyId)
    .select("name");

  if (error?.code === "23505") {
    const item = await getItem(companyId, itemId);
    const name = item ? `“${item.name}”` : "insumo com esse nome";
    return failed(
      `Já existe outro ${name} na lista. Arquive esse outro antes de trazer este de volta.`,
    );
  }
  if (error) {
    return failed(
      "Não deu para salvar agora. Confira a internet e tente de novo.",
    );
  }
  if (!data || data.length !== 1) {
    return failed("Insumo não encontrado. Atualize a tela e tente de novo.");
  }

  revalidatePath(listPath(companyId), "layout");
  const { name } = data[0];
  return {
    status: "ok",
    message: archivedAt ? `“${name}” arquivado.` : `“${name}” voltou.`,
  };
}
