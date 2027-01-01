"use server";

// Server actions of the purchases module, in the AGENTS.md section 8 order:
// validate input, check session and role, write and confirm, revalidate,
// return a message in English. Arguments are unknown and validated from
// scratch.
import { revalidatePath } from "next/cache";
import { checkModule } from "@/lib/modules/guard";
import { createClient } from "@/lib/supabase/server";
import { isUuid } from "@/modules/core/rules";
import { getSupplier } from "@/modules/suppliers/queries";
import { reviewInvoice } from "./checks.ts";
import { currentBase, readDraft, toInvoice, whatIsWrong } from "./draft.ts";
import { getHistory, getInvoiceProducts, getPurchase } from "./queries.ts";
import { checkInvoiceDate, checkInvoiceNumber, dayOf } from "./rules.ts";
import { alreadyEntered, isNumberTaken, savedMessage } from "./text.ts";
import type { History, PurchaseResult, SaveResult } from "./types.ts";

const MODULE = "purchases.list";
const COMPANY_NOT_FOUND = "Company not found. Go back home and try again.";
const SUPPLIER_NOT_FOUND =
  "Supplier not found, or already archived. Go back to the list.";
const PURCHASE_NOT_FOUND = "Invoice not found. Go back to the list.";
const UNREADABLE =
  "Could not read this invoice. Refresh the page and try again.";
const TRY_AGAIN = "Could not save now. Try again.";
const NEW_QUESTION =
  "Something came up to check. The invoice is not saved yet: see above.";
const ALREADY_SAVED =
  "This invoice was already saved. The correction was not saved. Open the invoice to correct it.";
const CHANGED_BEFORE =
  "Someone changed this invoice before you. See how it is now. Your correction was not saved.";

const failed = (message: string) => ({ status: "error", message }) as const;

// The whole company: the last price shows up on the screen of an item too.
const revalidate = (companyId: string) =>
  revalidatePath(`/empresa/${companyId}`, "layout");

function readObject(input: unknown): Record<string, unknown> {
  return typeof input === "object" && input !== null
    ? (input as Record<string, unknown>)
    : {};
}

// What the checks compare with, for the date, number and total on the paper.
// Input: { companyId, supplierId, id, date, number, total }. Reads only.
export async function lookUp(
  input: unknown,
): Promise<{ status: "ok"; history: History } | ReturnType<typeof failed>> {
  const { companyId, supplierId, id, date, number, total } = readObject(input);
  if (!isUuid(companyId)) return failed(COMPANY_NOT_FOUND);
  if (!isUuid(supplierId)) return failed(SUPPLIER_NOT_FOUND);
  const day = checkInvoiceDate(date, dayOf(new Date()));
  if (!day.ok) return failed(day.message);
  const paper = checkInvoiceNumber(typeof number === "string" ? number : "");
  if (!paper.ok) return failed(paper.message);
  if (!isUuid(id)) return failed(UNREADABLE);
  if (typeof total !== "string" || !/^\d{1,7}\.\d{2}$/.test(total))
    return failed(UNREADABLE);

  const access = await checkModule(MODULE, companyId);
  if (!access.ok) return failed(access.result.message);

  const products = await getInvoiceProducts(companyId, supplierId);
  return {
    status: "ok",
    history: await getHistory(companyId, supplierId, products, {
      id,
      date: day.value,
      number: paper.value,
      total,
    }),
  };
}

// Saves a new invoice, or a correction (the draft has the version that was on
// the screen). Input: { companyId, supplierId, draft, expects }. `expects`:
// "checked" when the phone found nothing to ask. If the server does, nothing is
// saved and the question goes back.
export async function savePurchase(input: unknown): Promise<SaveResult> {
  const { companyId, supplierId, draft: sent, expects } = readObject(input);
  if (!isUuid(companyId)) return failed(COMPANY_NOT_FOUND);
  if (!isUuid(supplierId)) return failed(SUPPLIER_NOT_FOUND);
  const draft = readDraft(sent);
  if (!draft) return failed(UNREADABLE);

  const access = await checkModule(MODULE, companyId);
  if (!access.ok) return failed(access.result.message);

  const [supplier, products] = await Promise.all([
    getSupplier(companyId, supplierId),
    getInvoiceProducts(companyId, supplierId),
  ]);
  if (!supplier || (supplier.archived && draft.version === null))
    return failed(SUPPLIER_NOT_FOUND);
  const today = dayOf(new Date());
  const wrong = whatIsWrong(
    draft,
    products.map(({ id }) => id),
    today,
  );
  if (wrong) return failed(wrong);

  const history = await getHistory(companyId, supplierId, products, {
    id: draft.id,
    date: draft.date!,
    number: draft.number,
    total: draft.total,
  });
  const taken = (other: { id: string; date: string; total: string }) => ({
    ...failed(alreadyEntered({ ...other, number: draft.number }, today)),
    id: other.id,
  });
  if (history.sameNumber) return taken(history.sameNumber);
  const review = reviewInvoice(toInvoice(draft, products), history);
  if (expects === "checked" && review.state !== "checked")
    return { status: "review", message: NEW_QUESTION, history };

  const supabase = await createClient();
  const { data: result, error } = await supabase.rpc("save_purchase", {
    company_id: companyId,
    draft_id: draft.id,
    seen_version: draft.version,
    purchase: {
      supplier_id: supplierId,
      invoice_date: draft.date,
      arrival_date: draft.arrival,
      number: draft.number,
      total: draft.total,
      freight: draft.freight,
      charges: draft.charges,
      discount: draft.discount,
      state: review.state,
      repeat_confirmed: draft.repeatConfirmed,
    },
    lines: draft.lines.map((line) => ({
      id: line.id,
      supplier_item_id: line.productId,
      description: line.description,
      quantity: line.quantity,
      value: line.value,
      discount: line.discount,
      price_confirmed: line.priceConfirmed,
      quantity_confirmed: line.quantityConfirmed,
      in_doubt: review.inDoubt.includes(line.id),
    })),
  });
  // Someone entered the same number in between.
  if (isNumberTaken(error)) {
    const now = await getHistory(companyId, supplierId, [], {
      id: draft.id,
      date: draft.date!,
      number: draft.number,
      total: draft.total,
    });
    if (now.sameNumber) return taken(now.sameNumber);
  }
  if (error) return failed(TRY_AGAIN);

  revalidate(companyId);
  if (result === "different")
    return { status: "stale", message: ALREADY_SAVED, id: draft.id };
  if (result === "conflict")
    return { status: "stale", message: CHANGED_BEFORE, id: draft.id };
  const saved = await getPurchase(companyId, draft.id);
  if (result === "taken" || !saved) return failed(PURCHASE_NOT_FOUND);
  return {
    status: "ok",
    message: savedMessage(review.state, draft.version === null),
    id: draft.id,
    version: saved.draft.version,
  };
}

// Input of both: { companyId, purchaseId }.
export async function cancelPurchase(input: unknown): Promise<PurchaseResult> {
  return setCancelled(input, new Date().toISOString());
}

export async function restorePurchase(input: unknown): Promise<PurchaseResult> {
  return setCancelled(input, null);
}

async function setCancelled(
  input: unknown,
  cancelledAt: string | null,
): Promise<PurchaseResult> {
  const { companyId, purchaseId } = readObject(input);
  if (!isUuid(companyId)) return failed(COMPANY_NOT_FOUND);
  if (!isUuid(purchaseId)) return failed(PURCHASE_NOT_FOUND);

  const access = await checkModule(MODULE, companyId);
  if (!access.ok) return failed(access.result.message);

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("purchases")
    .update({ cancelled_at: cancelledAt })
    .eq("id", purchaseId)
    .eq("company_id", companyId)
    .select("id");
  if (isNumberTaken(error)) {
    const number = (await getPurchase(companyId, purchaseId))?.draft.number;
    return failed(
      `There is already another invoice ${number} from this supplier. Cancel that one before bringing this one back.`,
    );
  }
  if (error) return failed(TRY_AGAIN);
  if (data?.length !== 1) return failed(PURCHASE_NOT_FOUND);

  revalidate(companyId);
  return {
    status: "ok",
    message: cancelledAt
      ? "Invoice cancelled. Its price no longer counts."
      : "The invoice is back.",
  };
}

// Calculates one line again, with the package of now. Input: { companyId,
// purchaseId, lineId, base }. `base` is the new quantity that was on the
// screen.
export async function recalculateLine(input: unknown): Promise<PurchaseResult> {
  const { companyId, purchaseId, lineId, base } = readObject(input);
  if (!isUuid(companyId)) return failed(COMPANY_NOT_FOUND);
  if (!isUuid(purchaseId) || !isUuid(lineId)) return failed(PURCHASE_NOT_FOUND);

  const access = await checkModule(MODULE, companyId);
  if (!access.ok) return failed(access.result.message);

  const purchase = await getPurchase(companyId, purchaseId);
  const line = purchase?.lines.find(({ id }) => id === lineId);
  if (!purchase || purchase.cancelled || !line)
    return failed(PURCHASE_NOT_FOUND);
  const products = await getInvoiceProducts(companyId, purchase.supplierId);
  const product = products.find(({ id }) => id === line.productId);
  if (!product || currentBase(line, product) !== base) {
    revalidate(companyId);
    return failed(
      "The package changed again, or this line was already updated. See how it is now.",
    );
  }

  // Writing the quantity, even the same one, makes the database calculate it.
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("purchase_lines")
    .update({ quantity: line.quantity })
    .eq("id", lineId)
    .eq("purchase_id", purchaseId)
    .eq("company_id", companyId)
    .eq("quantity", line.quantity!)
    .is("removed_at", null)
    .select("id");
  if (error || data?.length !== 1) return failed(TRY_AGAIN);

  revalidate(companyId);
  return { status: "ok", message: "Line updated." };
}
