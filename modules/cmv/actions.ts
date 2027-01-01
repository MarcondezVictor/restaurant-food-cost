"use server";

// Server actions of the food cost, in the AGENTS.md section 8 order: validate
// input, check session and role, write and confirm, revalidate, return a
// message in English. Arguments are unknown and validated from scratch.
import { revalidatePath } from "next/cache";
import { checkModule } from "@/lib/modules/guard";
import { createClient } from "@/lib/supabase/server";
import { isUuid } from "@/modules/core/rules";
import { getLinkedItems } from "@/modules/items/queries";
import { dayOf } from "@/modules/purchases/rules";
import { readOutflow } from "./entry.ts";
import { getPeriod } from "./queries.ts";
import { readSalesInput } from "./rules.ts";
import {
  daysChangedMessage,
  enteredMessage,
  SALES_SAVED,
  SALES_UNDONE,
  takenOutMessage,
} from "./text.ts";
import type { CmvResult, SalesResult } from "./types.ts";

const MODULE = "cmv.period";
const COMPANY_NOT_FOUND = "Company not found. Go back home and try again.";
const COUNT_NOT_FOUND = "Stock count not found. Go back to the list.";
const ENTRY_NOT_FOUND =
  "This entry is no longer on the list. Refresh the page and check.";
const ITEM_NOT_FOUND =
  "This ingredient is no longer on the list. Go back and choose again.";
const NO_PERIOD =
  "The count changed, and this period no longer exists. Refresh the page and check.";
const TRY_AGAIN = "Could not save now. Try again.";
const SALES_NOT_FOUND =
  "These sales were already undone. Refresh the page and check.";

const failed = (message: string) => ({ status: "error", message }) as const;
const done = (message: string) => ({ status: "ok", message }) as const;

const revalidate = (companyId: string) =>
  revalidatePath(`/empresa/${companyId}`, "layout");

const readObject = (input: unknown): Record<string, unknown> =>
  typeof input === "object" && input !== null
    ? (input as Record<string, unknown>)
    : {};

// ---------------------------------------------------------------------------
// What left the stock and was not sold
// ---------------------------------------------------------------------------

// Input: { companyId } and what readOutflow() reads. The id comes from the
// phone, so sending it twice enters it once.
export async function enterOutflow(input: unknown): Promise<CmvResult> {
  const { companyId, ...sent } = readObject(input);
  if (!isUuid(companyId)) return failed(COMPANY_NOT_FOUND);
  const read = readOutflow(sent, dayOf(new Date()));
  if (!read.ok) return failed(read.message);

  const access = await checkModule(MODULE, companyId);
  if (!access.ok) return failed(access.result.message);

  const one = read.value;
  let name: string | null = null;
  if ("itemId" in one) {
    const [item] = await getLinkedItems(companyId, one.itemId);
    if (!item) return failed(ITEM_NOT_FOUND);
    name = item.name;
    // 2 kg typed on a phone must not become 2 L. The database has the last word.
    if (item.baseUnit !== one.unit)
      return failed(
        `The unit of “${name}” changed. Refresh the page and type it again.`,
      );
    if (item.group === null)
      return failed(
        `Missing: whether “${name}” is food or beverage. Answer it in Ingredients and add it again.`,
      );
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("stock_outflows")
    .insert({
      id: one.id,
      company_id: companyId,
      kind: one.kind,
      outflow_date: one.date,
      ...("itemId" in one
        ? {
            item_id: one.itemId,
            base_unit: one.unit,
            quantity: one.quantity,
          }
        : { item_group: one.group, value: one.value }),
    })
    .select("id");
  if (error?.code === "23505") {
    revalidate(companyId);
    return done("This was already added.");
  }
  if (error?.message.includes("only food or beverage leaves the food cost"))
    return failed(
      `“${name}” is “Something else”, so it is not in the food cost.`,
    );
  if (error?.message.includes("the ingredient is already of the group"))
    return failed(
      `“${name}” is already ${one.kind === "to_bar" ? "beverage, so it is already the bar's" : "food, so it is already the kitchen's"}. Go back and choose another.`,
    );
  if (error || data?.length !== 1) return failed(TRY_AGAIN);

  revalidate(companyId);
  return done(enteredMessage(one, name));
}

// Input of both: { companyId, id }. Each one is the undo of the other.
export async function takeOutOutflow(input: unknown): Promise<CmvResult> {
  return setRemoved(input, new Date().toISOString());
}

export async function putBackOutflow(input: unknown): Promise<CmvResult> {
  return setRemoved(input, null);
}

async function setRemoved(
  input: unknown,
  removedAt: string | null,
): Promise<CmvResult> {
  const { companyId, id } = readObject(input);
  if (!isUuid(companyId)) return failed(COMPANY_NOT_FOUND);
  if (!isUuid(id)) return failed(ENTRY_NOT_FOUND);

  const access = await checkModule(MODULE, companyId);
  if (!access.ok) return failed(access.result.message);

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("stock_outflows")
    .update({ removed_at: removedAt })
    .eq("id", id)
    .eq("company_id", companyId)
    .select("outflow_date")
    .returns<{ outflow_date: string }[]>();
  if (error) return failed(TRY_AGAIN);
  if (data.length !== 1) return failed(ENTRY_NOT_FOUND);

  revalidate(companyId);
  return done(
    removedAt === null
      ? "The entry is back."
      : takenOutMessage(await isAnswered(companyId, data[0].outflow_date)),
  );
}

// A person already said that everything of the period of this day was entered.
// Without this answer the entry goes out the same.
async function isAnswered(companyId: string, day: string): Promise<boolean> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("stock_outflow_confirmations")
    .select("count_id, opening_date, closing_date")
    .eq("company_id", companyId)
    .is("undone_at", null)
    .lt("opening_date", day)
    .gte("closing_date", day)
    .limit(1)
    .returns<
      { count_id: string; opening_date: string; closing_date: string }[]
    >();
  if (error) console.error(error);
  const one = data?.at(0);
  if (!one) return false;
  // The count may have been cancelled, or be of another day now.
  const period = await getPeriod(companyId, one.count_id).catch(() => null);
  return (
    period?.opening === one.opening_date && period.closing === one.closing_date
  );
}

// ---------------------------------------------------------------------------
// "That is all", or "There was nothing"
// ---------------------------------------------------------------------------

// Input of both: { companyId, countId }. Each one is the undo of the other.
export async function confirmPeriod(input: unknown): Promise<CmvResult> {
  const { companyId, countId } = readObject(input);
  if (!isUuid(companyId)) return failed(COMPANY_NOT_FOUND);
  if (!isUuid(countId)) return failed(COUNT_NOT_FOUND);

  const access = await checkModule(MODULE, companyId);
  if (!access.ok) return failed(access.result.message);

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("stock_outflow_confirmations")
    .insert({ company_id: companyId, count_id: countId })
    .select("id");
  if (error?.message.includes("only a period between two closed counts")) {
    revalidate(companyId);
    return failed(NO_PERIOD);
  }
  // Someone answered on another phone at the same time.
  if (error?.code !== "23505" && (error || data?.length !== 1))
    return failed(TRY_AGAIN);

  revalidate(companyId);
  return done("Period answered.");
}

export async function askPeriodAgain(input: unknown): Promise<CmvResult> {
  const { companyId, countId } = readObject(input);
  if (!isUuid(companyId)) return failed(COMPANY_NOT_FOUND);
  if (!isUuid(countId)) return failed(COUNT_NOT_FOUND);

  const access = await checkModule(MODULE, companyId);
  if (!access.ok) return failed(access.result.message);

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("stock_outflow_confirmations")
    .update({ undone_at: new Date().toISOString() })
    .eq("company_id", companyId)
    .eq("count_id", countId)
    .is("undone_at", null)
    .select("id");
  if (error) return failed(TRY_AGAIN);

  revalidate(companyId);
  return data.length === 1
    ? done("The question is back.")
    : failed("This answer was already undone. See how it is now.");
}

// ---------------------------------------------------------------------------
// The sales of a period (issue 113)
// ---------------------------------------------------------------------------

// Input: { companyId, countId, total, food, opening, closing }, with food null
// when only the total was typed, and the two days the screen asked about. A correction is a new row, and the undo takes it out: the
// sales before it count again.
export async function saveSales(input: unknown): Promise<SalesResult> {
  const { companyId, countId, ...sent } = readObject(input);
  if (!isUuid(companyId)) return failed(COMPANY_NOT_FOUND);
  if (!isUuid(countId)) return failed(COUNT_NOT_FOUND);
  const read = readSalesInput(sent);
  if (!read.ok) return failed(read.message);

  const access = await checkModule(MODULE, companyId);
  if (!access.ok) return failed(access.result.message);

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("food_cost_sales")
    .insert({
      company_id: companyId,
      count_id: countId,
      total: read.value.total,
      food: read.value.food,
      opening_date: read.value.opening,
      closing_date: read.value.closing,
    })
    .select("id")
    .returns<{ id: string }[]>();
  if (error?.message.includes("only a period between two closed counts")) {
    revalidate(companyId);
    return failed(NO_PERIOD);
  }
  // A count closed, cancelled, brought back or moved while they were typed.
  if (error?.message.includes("the period has other days now")) {
    revalidate(companyId);
    const period = await getPeriod(companyId, countId).catch(() => null);
    return failed(
      period ? daysChangedMessage(period, dayOf(new Date())) : NO_PERIOD,
    );
  }
  if (error || data?.length !== 1) return failed(TRY_AGAIN);

  revalidate(companyId);
  return { status: "ok", id: data[0].id, message: SALES_SAVED };
}

// Input: { companyId, id }.
export async function undoSales(input: unknown): Promise<CmvResult> {
  const { companyId, id } = readObject(input);
  if (!isUuid(companyId)) return failed(COMPANY_NOT_FOUND);
  if (!isUuid(id)) return failed(SALES_NOT_FOUND);

  const access = await checkModule(MODULE, companyId);
  if (!access.ok) return failed(access.result.message);

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("food_cost_sales")
    .update({ undone_at: new Date().toISOString() })
    .eq("id", id)
    .eq("company_id", companyId)
    .is("undone_at", null)
    .select("id");
  if (error) return failed(TRY_AGAIN);

  revalidate(companyId);
  return data.length === 1 ? done(SALES_UNDONE) : failed(SALES_NOT_FOUND);
}
