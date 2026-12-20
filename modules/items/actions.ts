"use server";

// Server actions of the items module, in the AGENTS.md section 8 order:
// validate input, check session and role, write and confirm, revalidate,
// return a message in Portuguese. Arguments are unknown and validated from
// scratch.
import { revalidatePath } from "next/cache";
import { checkModule } from "@/lib/modules/guard";
import { createClient } from "@/lib/supabase/server";
import { isUuid } from "@/modules/core/rules";
import {
  answerFor,
  currentColumns,
  isSamePackage,
  packageOf,
  readColumns,
  readTarget,
  renamedBy,
  sameColumns,
  toColumns,
  UNIT_LOCKED,
  unitChanged,
  usesOf,
  type Columns,
  type NewPackage,
  type Target,
} from "./changes.ts";
import { getActiveNames, getItem } from "./queries.ts";
import { itemSentences } from "./summary.ts";
import { cleanName, isSameName, namesLine } from "./text.ts";
import type {
  AddPackageResult,
  ChangePackagesResult,
  ChangeResult,
  ItemActionResult,
  SaveItemResult,
} from "./types.ts";
import {
  checkPackageName,
  nameInUse,
  readAnswers,
  readNumber,
  storeNumber,
  toNewItem,
  unitsInside,
} from "./wizard.ts";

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

// The active item that has this name, written the way it is in the list.
async function nameOfOther(companyId: string, name: string): Promise<string> {
  const names = await getActiveNames(companyId);
  return cleanName(
    names.find((one) => isSameName(one.name, name))?.name ?? name,
  );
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
  const {
    id,
    name,
    kind,
    group,
    baseUnit,
    unitSize,
    loss,
    packages,
    countLevel,
  } = item.value;

  const access = await checkModule(MODULE, companyId);
  if (!access.ok) return failed(access.result.message);

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_item", {
    company_id: companyId,
    draft_id: id,
    item: {
      name,
      kind,
      item_group: group,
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
      return failed(nameInUse(await nameOfOther(companyId, name)));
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
    const name = item
      ? `“${await nameOfOther(companyId, item.name)}”`
      : "insumo com esse nome";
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

// ---------------------------------------------------------------------------
// One answer of a saved item
// ---------------------------------------------------------------------------

const ITEM_NOT_FOUND =
  "Insumo não encontrado, ou já arquivado. Volte para a lista.";
const CHANGE_FAILED = "Não deu para salvar agora. Tente de novo.";
const UNREADABLE =
  "Não deu para ler essa resposta. Atualize a tela e responda de novo.";

// Input: { companyId, itemId, target, seen, answer }. `seen` is what the
// person had on the screen: nothing is written over another value.
export async function changeAnswer(input: unknown): Promise<ChangeResult> {
  const sent = readObject(input);
  const { companyId, itemId } = sent;
  if (!isUuid(companyId)) return failed(COMPANY_NOT_FOUND);
  if (!isUuid(itemId)) return failed(ITEM_NOT_FOUND);
  const target = readTarget(sent.target);
  const seen = target && readColumns(target, sent.seen);
  if (!target || !seen) return failed(UNREADABLE);

  const access = await checkModule(MODULE, companyId);
  if (!access.ok) return failed(access.result.message);

  const item = await getItem(companyId, itemId);
  if (!item || item.archived) return failed(ITEM_NOT_FOUND);
  const wanted = toColumns(item, target, sent.answer);
  if (!wanted.ok) return failed(wanted.message);

  // A name that says the quantity changes with it, in the same update.
  const packageId = packageOf(target);
  const renamed =
    packageId && renamedBy(item, packageId, wanted.value.quantity);
  if (!packageId || !renamed)
    return writeAnswer(companyId, itemId, target, seen, wanted.value, "Salvo.");
  if ("kept" in renamed)
    return writeAnswer(
      companyId,
      itemId,
      target,
      seen,
      wanted.value,
      `Salvo. ${renamed.kept}`,
    );
  const { name } = item.packages.find(({ id }) => id === packageId)!;
  return writeAnswer(
    companyId,
    itemId,
    target,
    { ...seen, name },
    { ...wanted.value, name: renamed.name },
    `Salvo. O nome agora é “${renamed.name}”.`,
  );
}

// Input: { companyId, itemId, target, seen, back }, as changeAnswer returned.
export async function undoAnswer(input: unknown): Promise<ChangeResult> {
  const sent = readObject(input);
  const { companyId, itemId } = sent;
  if (!isUuid(companyId)) return failed(COMPANY_NOT_FOUND);
  if (!isUuid(itemId)) return failed(ITEM_NOT_FOUND);
  const target = readTarget(sent.target);
  const seen = target && readColumns(target, sent.seen);
  const back = target && readColumns(target, sent.back);
  if (!target || !seen || !back) return failed(UNREADABLE);

  const access = await checkModule(MODULE, companyId);
  if (!access.ok) return failed(access.result.message);

  const done = "Desfeito. A resposta de antes voltou.";
  return writeAnswer(companyId, itemId, target, seen, back, done);
}

// One update that only finds the row while it still has the values in `seen`.
async function writeAnswer(
  companyId: string,
  itemId: string,
  target: Target,
  seen: Columns,
  wanted: Columns,
  done: string,
): Promise<ChangeResult> {
  const packageId = packageOf(target);
  if (!sameColumns(seen, wanted)) {
    const supabase = await createClient();
    let query = supabase
      .from(packageId ? "item_packages" : "items")
      .update(wanted)
      .eq("company_id", companyId);
    query = packageId
      ? query.eq("id", packageId).eq("item_id", itemId)
      : query.eq("id", itemId).is("archived_at", null);
    for (const [column, value] of Object.entries(seen))
      query = value === null ? query.is(column, null) : query.eq(column, value);
    const { data, error } = await query.select("id");

    if (error?.code === "23505")
      return failed(
        packageId
          ? `Este insumo já tem “${wanted.name}”. Atualize a tela e confira.`
          : nameInUse(await nameOfOther(companyId, wanted.name ?? "")),
      );
    // 23503: a recipe keeps the unit of what goes in it, and of what it makes.
    if (
      error?.message.includes("base unit cannot change") ||
      (error?.code === "23503" && "base_unit" in wanted)
    )
      return failed(UNIT_LOCKED);
    // 23514: the recipe unit changed meanwhile, and the answer no longer fits.
    if (error && error.code !== "23514") return failed(CHANGE_FAILED);
    if (data?.length === 1) {
      revalidatePath(listPath(companyId), "layout");
      const undo = { target, seen: wanted, back: seen };
      return { status: "ok", message: done, undo };
    }
  }

  // Nothing was written. Either it is already like this (the same answer, or
  // a second try after the first one was lost), or someone changed it.
  const now = await getItem(companyId, itemId);
  if (!now || now.archived) return failed(ITEM_NOT_FOUND);
  revalidatePath(listPath(companyId), "layout");
  const current = currentColumns(now, target);
  if (current && sameColumns(current, wanted))
    return { status: "ok", message: done };
  return {
    status: "conflict",
    message: current
      ? `Alguém mudou essa resposta antes de você. Agora está “${answerFor(now, target)}”. A sua não foi salva.`
      : "Alguém mudou este insumo, e essa pergunta não vale mais. A sua resposta não foi salva.",
  };
}

// ---------------------------------------------------------------------------
// One more package
// ---------------------------------------------------------------------------

// Input: { companyId, itemId, baseUnit, name, insideId, quantity }. The
// number was said in `baseUnit`, the unit on the person's screen.
export async function addPackage(input: unknown): Promise<AddPackageResult> {
  const { companyId, itemId, baseUnit, name, insideId, quantity } =
    readObject(input);
  if (!isUuid(companyId)) return failed(COMPANY_NOT_FOUND);
  if (!isUuid(itemId)) return failed(ITEM_NOT_FOUND);
  if (baseUnit !== "g" && baseUnit !== "ml" && baseUnit !== "un")
    return failed(UNREADABLE);
  if (insideId !== null && !isUuid(insideId)) return failed(UNREADABLE);
  const typed = checkPackageName(typeof name === "string" ? name : "", []);
  if (!typed.ok) return failed(typed.message);
  const number = storeNumber(
    readNumber(quantity) ?? null,
    unitsInside(baseUnit, insideId !== null),
  );
  if (!number.ok) return failed(number.message);
  const wanted: NewPackage = {
    name: typed.value,
    insideId,
    quantity: number.value,
  };

  const access = await checkModule(MODULE, companyId);
  if (!access.ok) return failed(access.result.message);

  const item = await getItem(companyId, itemId);
  if (!item || item.archived) return failed(ITEM_NOT_FOUND);
  const conflict = (message: string) => {
    revalidatePath(listPath(companyId), "layout");
    return { status: "conflict", message } as const;
  };
  const saved = (packageId: string) => {
    revalidatePath(listPath(companyId), "layout");
    const message = `“${wanted.name}” entrou neste insumo.`;
    return { status: "ok", message, packageId } as const;
  };
  if (item.baseUnit !== baseUnit) return conflict(unitChanged(item.baseUnit));
  if (insideId !== null && !item.packages.some(({ id }) => id === insideId))
    return failed(UNREADABLE);

  const same = item.packages.find((one) => isSameName(one.name, wanted.name));
  if (same && isSamePackage(same, wanted)) return saved(same.id);
  const used = checkPackageName(
    wanted.name,
    item.packages.map((one) => one.name),
  );
  if (!used.ok) return failed(used.message);

  // Three steps, because the unit and the package are in two tables. The
  // package goes in without its number and locks the unit in the database;
  // then the unit is read again, and only then the number is written. If it
  // stops halfway, the number is missing, never wrong.
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("item_packages")
    .insert({
      company_id: companyId,
      item_id: itemId,
      name: wanted.name,
      of_package_id: insideId,
    })
    .select("id");
  if (error?.code === "23505")
    return failed(
      `Alguém acabou de cadastrar “${wanted.name}” neste insumo. Atualize a tela e confira.`,
    );
  if (error || data?.length !== 1) return failed(CHANGE_FAILED);
  const packageId: string = data[0].id;

  const locked = await supabase
    .from("items")
    .select("base_unit")
    .eq("id", itemId)
    .eq("company_id", companyId);
  const unit: typeof baseUnit | undefined = locked.data?.[0]?.base_unit;
  if (unit !== undefined && unit !== baseUnit) {
    await supabase
      .from("item_packages")
      .update({ archived_at: new Date().toISOString() })
      .eq("id", packageId)
      .eq("company_id", companyId)
      .select("id");
    return conflict(unitChanged(unit));
  }

  if (unit !== undefined) {
    if (wanted.quantity.value === null) return saved(packageId);
    const { data: filled } = await supabase
      .from("item_packages")
      .update({
        quantity: wanted.quantity.value,
        quantity_status: wanted.quantity.status,
      })
      .eq("id", packageId)
      .eq("company_id", companyId)
      .select("id");
    if (filled?.length === 1) return saved(packageId);
  }
  return conflict(
    `“${wanted.name}” entrou, mas o número não. Ele está marcado como Falta: toque nele e responda de novo.`,
  );
}

// ---------------------------------------------------------------------------
// Taking a package out, and bringing it back
// ---------------------------------------------------------------------------

// More than the longest chain of packages anyone has.
const MAX_PACKAGES = 20;

const quoted = (names: readonly string[]) =>
  namesLine(names.map((name) => `“${name}”`));

// Input of both: { companyId, itemId, packageIds }. Each one is the undo of
// the other; `packageIds` of the result is what it takes.
async function openPackages(input: unknown) {
  const { companyId, itemId, packageIds } = readObject(input);
  if (!isUuid(companyId)) return failed(COMPANY_NOT_FOUND);
  if (
    !isUuid(itemId) ||
    !Array.isArray(packageIds) ||
    packageIds.length === 0 ||
    packageIds.length > MAX_PACKAGES ||
    !packageIds.every(isUuid)
  )
    return failed(ITEM_NOT_FOUND);

  const access = await checkModule(MODULE, companyId);
  if (!access.ok) return failed(access.result.message);

  const item = await getItem(companyId, itemId);
  if (!item || item.archived) return failed(ITEM_NOT_FOUND);
  const ids: string[] = [...new Set(packageIds as string[])];
  return { status: "open", companyId, item, ids } as const;
}

// One update for all of them: either every package changes, or none.
async function setPackagesArchived(
  companyId: string,
  itemId: string,
  ids: readonly string[],
  archivedAt: string | null,
) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("item_packages")
    .update({ archived_at: archivedAt })
    .in("id", ids)
    .eq("item_id", itemId)
    .eq("company_id", companyId)
    .select("id, name");
  revalidatePath(listPath(companyId), "layout");
  // In the order they were asked.
  const names = ids.flatMap(
    (id) => data?.find((one) => one.id === id)?.name ?? [],
  );
  return { names, error };
}

export async function removePackages(
  input: unknown,
): Promise<ChangePackagesResult> {
  const opened = await openPackages(input);
  if (opened.status !== "open") return opened;
  const { companyId, item, ids } = opened;
  // The screen may be old: someone else may have started to use it.
  if (usesOf(item, ids)) {
    revalidatePath(listPath(companyId), "layout");
    return failed(
      "Essa embalagem está em uso neste insumo. Toque em tirar de novo para ver onde.",
    );
  }

  const now = new Date().toISOString();
  const { names, error } = await setPackagesArchived(
    companyId,
    item.id,
    ids,
    now,
  );
  if (error || names.length !== ids.length) return failed(CHANGE_FAILED);
  const left = names.length === 1 ? "saiu" : "saíram";
  return {
    status: "ok",
    message: `${quoted(names)} ${left} deste insumo.`,
    packageIds: ids,
  };
}

export async function restorePackages(
  input: unknown,
): Promise<ChangePackagesResult> {
  const opened = await openPackages(input);
  if (opened.status !== "open") return opened;
  const { companyId, item } = opened;
  // What is inside comes back too: a box of trays needs the tray.
  const ids = [
    ...new Set(
      opened.ids.flatMap((id) => [
        id,
        ...(item.removed.find((one) => one.id === id)?.insideIds ?? []),
      ]),
    ),
  ];
  const { names, error } = await setPackagesArchived(
    companyId,
    item.id,
    ids,
    null,
  );
  if (error?.code === "23505") {
    const back = item.removed.filter(({ id }) => ids.includes(id));
    const taken = item.packages.find(
      (one) =>
        !one.archived && back.some(({ name }) => isSameName(name, one.name)),
    );
    return failed(
      `Este insumo já tem outra embalagem com o nome ${taken ? `“${taken.name}”` : "dessa"}. Tire essa antes de trazer esta de volta.`,
    );
  }
  if (error || names.length !== ids.length) return failed(CHANGE_FAILED);
  const back = names.length === 1 ? "voltou" : "voltaram";
  return {
    status: "ok",
    message: `${quoted(names)} ${back}.`,
    packageIds: ids,
  };
}
