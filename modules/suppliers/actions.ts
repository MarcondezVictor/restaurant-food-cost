"use server";

// Server actions of the suppliers module, in the AGENTS.md section 8 order:
// validate input, check session and role, write and confirm, revalidate,
// return a message in English. Arguments are unknown and validated from
// scratch.
import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { checkModule } from "@/lib/modules/guard";
import { createClient } from "@/lib/supabase/server";
import { isUuid } from "@/modules/core/rules";
import { saveItem } from "@/modules/items/actions";
import { getItem } from "@/modules/items/queries";
import { isSameName } from "@/modules/items/text";
import { readAnswers } from "@/modules/items/wizard";
import { getProducts, getSupplier, getSuppliers } from "./queries.ts";
import {
  alreadyThere,
  checkInvoiceName,
  checkSupplierName,
  isSameWay,
  NO_INVOICE_NAME,
  wayOfNew,
  waysOf,
} from "./rules.ts";
import type {
  AddProductResult,
  NameResult,
  NewProductResult,
  SupplierResult,
  Way,
} from "./types.ts";

const MODULE = "suppliers.list";
const COMPANY_NOT_FOUND = "Company not found. Go back home and try again.";
const SUPPLIER_NOT_FOUND =
  "Supplier not found, or already archived. Go back to the list.";
const PRODUCT_NOT_FOUND =
  "Product not found, or already off the list. Go back to the supplier.";
const UNREADABLE =
  "Could not read this answer. Refresh the page and answer again.";
const TRY_AGAIN = "Could not save now. Try again.";
const UNIT_CHANGED =
  "The measure of this ingredient changed while you answered. The product was not added. Add it again.";
const changedBefore = (now: string) =>
  `Someone changed this name before you. It is now “${now}”. Yours was not saved.`;

const listPath = (companyId: string) =>
  `/empresa/${companyId}/compras/fornecedores`;
const failed = (message: string) => ({ status: "error", message }) as const;

// The whole company: the catalog shows up on the screen of an item too.
const revalidate = (companyId: string) =>
  revalidatePath(`/empresa/${companyId}`, "layout");

function readObject(input: unknown): Record<string, unknown> {
  return typeof input === "object" && input !== null
    ? (input as Record<string, unknown>)
    : {};
}

// The text fields of a form. A file or a missing field is an empty text.
function readForm(input: unknown): (field: string) => string {
  const form = input instanceof FormData ? input : new FormData();
  return (field) => {
    const value = form.get(field);
    return typeof value === "string" ? value : "";
  };
}

// ---------------------------------------------------------------------------
// Suppliers
// ---------------------------------------------------------------------------

// Says which supplier has this name: one in the list, or else in the archive.
async function repeated(
  companyId: string,
  name: string,
  except?: string,
): Promise<{
  message: string;
  link: { label: string; href: string };
} | null> {
  const find = async (archived: boolean) =>
    (await getSuppliers(companyId, archived)).find(
      (one) => one.id !== except && isSameName(one.name, name),
    );
  const active = await find(false);
  if (active)
    return {
      message: `You already have “${active.name}”.`,
      link: {
        label: "Open this supplier",
        href: `${listPath(companyId)}/${active.id}`,
      },
    };
  const archived = await find(true);
  return archived
    ? {
        message: `“${archived.name}” is archived. Bring it back instead of adding another.`,
        link: {
          label: "See archived",
          href: `${listPath(companyId)}/arquivados`,
        },
      }
    : null;
}

// Form fields: companyId, name.
export async function saveSupplier(
  _before: unknown,
  form: unknown,
): Promise<NameResult> {
  const field = readForm(form);
  const companyId = field("companyId");
  const typed = field("name");
  const fail = (message: string) => ({ ...failed(message), typed });
  if (!isUuid(companyId)) return fail(COMPANY_NOT_FOUND);
  const name = checkSupplierName(typed);
  if (!name.ok) return fail(name.message);

  const access = await checkModule(MODULE, companyId);
  if (!access.ok) return fail(access.result.message);

  const same = await repeated(companyId, name.value);
  if (same) return { ...fail(same.message), link: same.link };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("suppliers")
    .insert({ company_id: companyId, name: name.value })
    .select("id");
  if (error?.code === "23505") {
    const now = await repeated(companyId, name.value);
    if (now) return { ...fail(now.message), link: now.link };
  }
  if (error || data?.length !== 1) return fail(TRY_AGAIN);

  revalidate(companyId);
  return {
    status: "ok",
    message: `“${name.value}” added.`,
    id: data[0].id,
    name: name.value,
  };
}

// Form fields: companyId, id, seen, name. `seen` is the name that was on the
// screen: nothing is written over another one.
export async function renameSupplier(
  _before: unknown,
  form: unknown,
): Promise<NameResult> {
  const field = readForm(form);
  const companyId = field("companyId");
  const id = field("id");
  const typed = field("name");
  const fail = (message: string) => ({ ...failed(message), typed });
  if (!isUuid(companyId)) return fail(COMPANY_NOT_FOUND);
  if (!isUuid(id)) return fail(SUPPLIER_NOT_FOUND);
  const name = checkSupplierName(typed);
  if (!name.ok) return fail(name.message);

  const access = await checkModule(MODULE, companyId);
  if (!access.ok) return fail(access.result.message);

  // Here a name in the archive is free: only the active ones are unique.
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("suppliers")
    .update({ name: name.value })
    .eq("id", id)
    .eq("company_id", companyId)
    .eq("name", field("seen"))
    .is("archived_at", null)
    .select("id");
  if (error?.code === "23505") {
    const same = await repeated(companyId, name.value, id);
    if (same) return { ...fail(same.message), link: same.link };
  }
  if (error) return fail(TRY_AGAIN);

  revalidate(companyId);
  if (data?.length !== 1) {
    const now = await getSupplier(companyId, id);
    if (!now || now.archived) return fail(SUPPLIER_NOT_FOUND);
    if (now.name !== name.value) return fail(changedBefore(now.name));
  }
  return { status: "ok", message: "Saved.", id, name: name.value };
}

// Input of both: { companyId, supplierId }.
export async function archiveSupplier(input: unknown): Promise<SupplierResult> {
  return setSupplierArchived(input, new Date().toISOString());
}

export async function restoreSupplier(input: unknown): Promise<SupplierResult> {
  return setSupplierArchived(input, null);
}

async function setSupplierArchived(
  input: unknown,
  archivedAt: string | null,
): Promise<SupplierResult> {
  const { companyId, supplierId } = readObject(input);
  if (!isUuid(companyId)) return failed(COMPANY_NOT_FOUND);
  if (!isUuid(supplierId)) return failed(SUPPLIER_NOT_FOUND);

  const access = await checkModule(MODULE, companyId);
  if (!access.ok) return failed(access.result.message);

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("suppliers")
    .update({ archived_at: archivedAt })
    .eq("id", supplierId)
    .eq("company_id", companyId)
    .select("name");
  if (error?.code === "23505") {
    const supplier = await getSupplier(companyId, supplierId);
    const name = supplier ? `“${supplier.name}”` : "supplier with this name";
    return failed(
      `There is already another ${name} in the list. Archive that one before bringing this one back.`,
    );
  }
  if (error) return failed(TRY_AGAIN);
  if (data?.length !== 1) return failed(SUPPLIER_NOT_FOUND);

  revalidate(companyId);
  const { name } = data[0];
  return {
    status: "ok",
    message: archivedAt ? `“${name}” archived.` : `“${name}” is back.`,
  };
}

// ---------------------------------------------------------------------------
// What a supplier sells
// ---------------------------------------------------------------------------

function readWay(packageId: unknown, looseUnit: unknown): Way | null {
  if (isUuid(packageId) && looseUnit === null) return { packageId, looseUnit };
  if (
    packageId === null &&
    (looseUnit === "g" || looseUnit === "ml" || looseUnit === "un")
  )
    return { packageId, looseUnit };
  return null;
}

// Input: { companyId, supplierId, itemId, packageId, looseUnit, baseUnit }.
// `baseUnit` is the recipe unit that was on the person's screen.
export async function addProduct(input: unknown): Promise<AddProductResult> {
  const { companyId, supplierId, itemId, packageId, looseUnit, baseUnit } =
    readObject(input);
  if (!isUuid(companyId)) return failed(COMPANY_NOT_FOUND);
  if (!isUuid(supplierId)) return failed(SUPPLIER_NOT_FOUND);
  const way = readWay(packageId, looseUnit);
  if (!isUuid(itemId) || !way) return failed(UNREADABLE);
  if (baseUnit !== "g" && baseUnit !== "ml" && baseUnit !== "un")
    return failed(UNREADABLE);

  const access = await checkModule(MODULE, companyId);
  if (!access.ok) return failed(access.result.message);

  const [supplier, item, products] = await Promise.all([
    getSupplier(companyId, supplierId),
    getItem(companyId, itemId),
    getProducts(companyId, supplierId),
  ]);
  if (!supplier || supplier.archived) return failed(SUPPLIER_NOT_FOUND);
  // The screen is behind: it gets the new answers along with the message.
  const behind = (message: string) => {
    revalidate(companyId);
    return failed(message);
  };
  if (!item || item.archived || item.kind !== "purchased")
    return behind(
      "This ingredient is no longer a bought one: it changed while you answered. Pick another.",
    );
  if (item.baseUnit !== baseUnit) return behind(UNIT_CHANGED);
  const option = waysOf(item, products).find((one) => isSameWay(one.way, way));
  if (!option) return behind(UNREADABLE);
  const there = alreadyThere(item.name, way, option.label);
  if (option.sold) return behind(there);

  // What was taken out comes back as the same row, with its invoice name.
  const old = products.find(
    (one) => one.itemId === itemId && isSameWay(one.way, way),
  );
  const supabase = await createClient();
  const table = supabase.from("supplier_items");
  const { data, error } = old
    ? await table
        .update({ archived_at: null })
        .eq("id", old.id)
        .eq("company_id", companyId)
        .select("id")
    : await table
        .insert({
          company_id: companyId,
          supplier_id: supplierId,
          item_id: itemId,
          package_id: way.packageId,
          loose_unit: way.looseUnit,
        })
        .select("id");
  if (error?.code === "23505") return behind(there);
  if (error?.message.includes("does not fit the base unit"))
    return behind(UNIT_CHANGED);
  if (error || data?.length !== 1) return failed(TRY_AGAIN);
  const productId: string = data[0].id;

  // From here on the database keeps the recipe unit. If it changed just
  // before, the person answered about another one: the product goes out.
  const now = await getItem(companyId, itemId);
  revalidate(companyId);
  if (now && now.baseUnit !== baseUnit) {
    await supabase
      .from("supplier_items")
      .update({ archived_at: new Date().toISOString() })
      .eq("id", productId)
      .eq("company_id", companyId)
      .select("id");
    return failed(UNIT_CHANGED);
  }
  return {
    status: "ok",
    message: `“${item.name}” added to the list of “${supplier.name}”.`,
    productId,
  };
}

// Saves a new item and puts it in the list of the supplier, in the package the
// person has just described. Input: { companyId, supplierId, answers }.
//
// Both steps find what an earlier try did, so sending it again after a lost
// answer makes one item and one product.
export async function saveNewProduct(
  input: unknown,
): Promise<NewProductResult> {
  const { companyId, supplierId, answers: sent } = readObject(input);
  if (!isUuid(companyId)) return failed(COMPANY_NOT_FOUND);
  if (!isUuid(supplierId)) return failed(SUPPLIER_NOT_FOUND);

  // Checks the answers, the session and the role.
  const saved = await saveItem({ companyId, answers: sent });
  if (saved.status !== "ok") return saved;

  // The item is in. Whatever goes wrong from here on is a question to answer,
  // not an item to register again.
  const { message } = saved;
  const ask = (why?: string): NewProductResult => ({
    status: "ask",
    message,
    reason:
      why && `The ingredient was saved, but not added to the list. ${why}`,
  });
  try {
    const answers = readAnswers(sent)!;
    const [item, products] = await Promise.all([
      getItem(companyId, answers.id),
      getProducts(companyId, supplierId),
    ]);
    const way = item && wayOfNew(answers, item);
    if (!item) return ask(TRY_AGAIN);
    if (!way) return ask();

    const there = products.find(
      (one) =>
        one.itemId === item.id && !one.archived && isSameWay(one.way, way),
    );
    if (there)
      return {
        status: "added",
        message: `“${item.name}” added to the list.`,
        productId: there.id,
      };

    const added = await addProduct({
      companyId,
      supplierId,
      itemId: item.id,
      ...way,
      baseUnit: answers.baseUnit,
    });
    return added.status === "ok"
      ? { ...added, status: "added" }
      : ask(added.message);
  } catch (error) {
    unstable_rethrow(error);
    return ask(TRY_AGAIN);
  }
}

// Input of both: { companyId, supplierId, productId }.
export async function removeProduct(input: unknown): Promise<SupplierResult> {
  return setProductArchived(input, new Date().toISOString());
}

export async function restoreProduct(input: unknown): Promise<SupplierResult> {
  return setProductArchived(input, null);
}

async function setProductArchived(
  input: unknown,
  archivedAt: string | null,
): Promise<SupplierResult> {
  const { companyId, supplierId, productId } = readObject(input);
  if (!isUuid(companyId)) return failed(COMPANY_NOT_FOUND);
  if (!isUuid(supplierId) || !isUuid(productId))
    return failed(PRODUCT_NOT_FOUND);

  const access = await checkModule(MODULE, companyId);
  if (!access.ok) return failed(access.result.message);

  const products = await getProducts(companyId, supplierId);
  const product = products.find(({ id }) => id === productId);
  if (!product) return failed(PRODUCT_NOT_FOUND);

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("supplier_items")
    .update({ archived_at: archivedAt })
    .eq("id", productId)
    .eq("company_id", companyId)
    .select("id");
  if (error || data?.length !== 1) return failed(TRY_AGAIN);

  revalidate(companyId);
  return {
    status: "ok",
    message: archivedAt
      ? `“${product.itemName}” removed from the list.`
      : `“${product.itemName}” is back in the list.`,
  };
}

// Form fields: companyId, id, seen, name. An empty name: nobody knows it yet.
export async function nameOnInvoice(
  _before: unknown,
  form: unknown,
): Promise<NameResult> {
  const field = readForm(form);
  const companyId = field("companyId");
  const id = field("id");
  const seen = field("seen");
  const typed = field("name");
  const fail = (message: string) => ({ ...failed(message), typed });
  if (!isUuid(companyId)) return fail(COMPANY_NOT_FOUND);
  if (!isUuid(id)) return fail(PRODUCT_NOT_FOUND);
  const name = checkInvoiceName(typed);
  if (!name.ok) return fail(name.message);

  const access = await checkModule(MODULE, companyId);
  if (!access.ok) return fail(access.result.message);

  const supabase = await createClient();
  const update = supabase
    .from("supplier_items")
    .update({ invoice_name: name.value })
    .eq("id", id)
    .eq("company_id", companyId)
    .is("archived_at", null);
  const { data, error } = await (
    seen === ""
      ? update.is("invoice_name", null)
      : update.eq("invoice_name", seen)
  ).select("id");
  if (error) return fail(TRY_AGAIN);

  revalidate(companyId);
  if (data?.length !== 1) {
    const { data: now } = await supabase
      .from("supplier_items")
      .select("invoice_name")
      .eq("id", id)
      .eq("company_id", companyId)
      .is("archived_at", null);
    if (now?.length !== 1) return fail(PRODUCT_NOT_FOUND);
    if (now[0].invoice_name !== name.value)
      return fail(changedBefore(now[0].invoice_name ?? NO_INVOICE_NAME));
  }
  return { status: "ok", message: "Saved.", id, name: name.value ?? "" };
}
