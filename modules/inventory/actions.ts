"use server";

// Server actions of the inventory module, in the AGENTS.md section 8 order:
// validate input, check session and role, write and confirm, revalidate,
// return a message in English. Arguments are unknown and validated from
// scratch.
import { revalidatePath } from "next/cache";
import { checkModule } from "@/lib/modules/guard";
import { createClient } from "@/lib/supabase/server";
import { isUuid } from "@/modules/core/rules";
import { getLinkedItems } from "@/modules/items/queries";
import { isSameName } from "@/modules/items/text";
import { dayBefore, dayOf } from "@/modules/purchases/rules";
import { formatDay } from "@/modules/purchases/text";
import { answerOf, isSameSpot, readDraftAnswers } from "./counting.ts";
import {
  countNotCounted,
  getCount,
  getCountOfDay,
  getLines,
  getOpenCount,
  getPendingBefore,
  getPlaceItems,
  getPlaces,
  getStockTotal,
} from "./queries.ts";
import { FINISHED, outdatedPackages } from "./rules.ts";
import { checkPlaceName, finishedMessage } from "./text.ts";
import type {
  CorrectionResult,
  CountAnswer,
  CountConflict,
  FinishResult,
  InventoryResult,
  SaveCountResult,
  StartResult,
  UpdateCostsResult,
} from "./types.ts";
import { updatedMessage } from "./value.ts";

const MODULE = "inventory.counts";
const COMPANY_NOT_FOUND = "Company not found. Go back home and try again.";
const COUNT_NOT_FOUND = "Stock count not found. Go back to the list.";
const PLACE_NOT_FOUND =
  "This place is no longer on the list. Refresh the page and check.";
const CANCELLED =
  "This count was cancelled. What you counted is kept on this phone.";
const COUNT_CANCELLED = "This count was cancelled. Bring it back to update it.";
const UNREADABLE =
  "Could not read what you counted. Refresh the page and try again.";
const TRY_AGAIN = "Could not save now. Try again.";

const failed = (message: string) => ({ status: "error", message }) as const;
const done = (message: string) => ({ status: "ok", message }) as const;

// The whole company: an open count shows up on the home too.
const revalidate = (companyId: string) =>
  revalidatePath(`/empresa/${companyId}`, "layout");

function readObject(input: unknown): Record<string, unknown> {
  return typeof input === "object" && input !== null
    ? (input as Record<string, unknown>)
    : {};
}

const today = () => dayOf(new Date());
const dayTaken = (date: string) =>
  `There is already a count for the end of ${formatDay(date, today())}.`;
const breaks = (
  error: { message: string; code?: string } | null,
  rule: string,
) => Boolean(error?.message.includes(rule));

// A later count started from this one, so it stays. The database says its day.
const usedBy = (
  error: { message: string; details?: string } | null,
  what: string,
) =>
  error && breaks(error, "a later count started from this one")
    ? `There is a closed count after this one, of ${formatDay(error.details!, today())}. ${what}`
    : null;
const CORRECT_INSTEAD = "To correct an ingredient, tap it.";

// ---------------------------------------------------------------------------
// The count
// ---------------------------------------------------------------------------

// Opens a count, or enters the one that is open already. Input: { companyId,
// id, date }: the id comes from the phone, so sending it twice opens one.
export async function startCount(input: unknown): Promise<StartResult> {
  const { companyId, id, date } = readObject(input);
  if (!isUuid(companyId)) return failed(COMPANY_NOT_FOUND);
  if (!isUuid(id)) return failed(UNREADABLE);
  const day = today();
  if (typeof date !== "string" || (date !== day && date !== dayBefore(day)))
    return failed("The day changed. Refresh the page and choose again.");

  const access = await checkModule(MODULE, companyId);
  if (!access.ok) return failed(access.result.message);

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("stock_counts")
    .insert({ id, company_id: companyId, count_date: date })
    .select("id");
  if (error?.code === "23505") {
    const open = await getOpenCount(companyId);
    if (open)
      return {
        status: "ok",
        id: open.id,
        message:
          open.id === id
            ? null
            : `There was already an open count, for the end of ${formatDay(open.date, day)}. You are in it now.`,
      };
    const other = await getCountOfDay(companyId, date);
    if (other) return { ...failed(dayTaken(date)), id: other };
  }
  if (error || data?.length !== 1) return failed(TRY_AGAIN);

  revalidate(companyId);
  return { status: "ok", id, message: null };
}

type Reply = {
  result: "saved" | "cancelled" | "taken";
  finished: boolean;
  conflicts: {
    item_id: string;
    why: CountConflict["why"];
    stored: Record<string, number> | null;
    places?: { place_id: string; answer: Record<string, number> | null }[];
  }[];
};

const toAnswer = (stored: Record<string, number> | null): CountAnswer | null =>
  stored &&
  Object.fromEntries(
    Object.entries(stored).map(([key, value]) => [key, String(value)]),
  );

// Saves what was counted, one place at a time, and returns the whole count.
// Input: { companyId, countId, answers }, with the answers in the order they
// were given. Nothing to save only brings what the others counted.
export async function saveCount(input: unknown): Promise<SaveCountResult> {
  const { companyId, countId, answers: sent } = readObject(input);
  if (!isUuid(companyId)) return failed(COMPANY_NOT_FOUND);
  if (!isUuid(countId)) return failed(COUNT_NOT_FOUND);
  const answers = readDraftAnswers(sent);
  if (!answers) return failed(UNREADABLE);

  const access = await checkModule(MODULE, companyId);
  if (!access.ok) return failed(access.result.message);

  const supabase = await createClient();
  const conflicts: CountConflict[] = [];
  for (const placeId of new Set(answers.map((one) => one.placeId))) {
    const { data: reply, error } = await supabase.rpc("save_count_lines", {
      company_id: companyId,
      count_id: countId,
      place_id: placeId,
      answers: answers
        .filter((one) => one.placeId === placeId)
        .map(({ itemId, unit, answer, seen, fix }) => ({
          item_id: itemId,
          unit,
          answer,
          seen,
          reason: fix?.reason ?? null,
          note: fix?.note ?? null,
        })),
    });
    const data = reply as Reply | null;
    // What was saved before stays, and sending it again changes nothing.
    if (error || !data) return failed(TRY_AGAIN);
    if (data.result === "taken") return failed(COUNT_NOT_FOUND);
    if (data.result === "cancelled") {
      revalidate(companyId);
      return failed(CANCELLED);
    }
    for (const one of data.conflicts)
      conflicts.push({
        itemId: one.item_id,
        placeId,
        why: one.why,
        stored: toAnswer(one.stored),
        places: (one.places ?? []).map((place) => ({
          placeId: place.place_id,
          answer: toAnswer(place.answer),
        })),
      });
  }

  const [count, lines] = await Promise.all([
    getCount(companyId, countId),
    getLines(companyId, countId),
  ]);
  if (!count) return failed(COUNT_NOT_FOUND);
  revalidate(companyId);
  if (count.cancelled) return failed(CANCELLED);
  return { status: "ok", finished: count.finished, conflicts, lines };
}

// Input: { companyId, countId, isSure }. Closing one that is closed changes
// nothing. It starts from the costs of the one before, so with an update to
// make there it asks first, unless the person is sure.
export async function finishCount(input: unknown): Promise<FinishResult> {
  const { companyId, countId, isSure } = readObject(input);
  if (!isUuid(companyId)) return failed(COMPANY_NOT_FOUND);
  if (!isUuid(countId)) return failed(COUNT_NOT_FOUND);

  const access = await checkModule(MODULE, companyId);
  if (!access.ok) return failed(access.result.message);

  if (isSure !== true) {
    const before = await pendingBefore(companyId, countId);
    if (before) return { status: "before", before };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("stock_counts")
    .update({ finished_at: new Date().toISOString() })
    .eq("id", countId)
    .eq("company_id", companyId)
    .is("cancelled_at", null)
    .select("id");
  if (breaks(error, "a count needs at least one answer"))
    return failed("Count at least one ingredient before finishing.");
  if (error) return failed(TRY_AGAIN);
  if (data?.length !== 1) {
    const count = await getCount(companyId, countId);
    return failed(count ? CANCELLED : COUNT_NOT_FOUND);
  }

  revalidate(companyId);
  return done(finishedMessage(await countNotCounted(companyId, countId)));
}

// Without this answer the count closes the same, and its screen says it later.
async function pendingBefore(companyId: string, countId: string) {
  try {
    const count = await getCount(companyId, countId);
    if (!count || count.finished || count.cancelled) return null;
    const before = await getPendingBefore(companyId, count.date);
    return before === "none" ? null : before;
  } catch (error) {
    console.error(error);
    return null;
  }
}

// ---------------------------------------------------------------------------
// The costs a closed count has stored
// ---------------------------------------------------------------------------

// Stores the costs of today in a closed count. With `itemId`, only that
// preparation, with the recipe of today. Input: { companyId, countId, itemId }.
// The numbers never come from here: the database calculates them.
export async function updateCosts(input: unknown): Promise<UpdateCostsResult> {
  const { companyId, countId, itemId } = readObject(input);
  if (!isUuid(companyId)) return failed(COMPANY_NOT_FOUND);
  if (!isUuid(countId)) return failed(COUNT_NOT_FOUND);
  if (itemId !== null && !isUuid(itemId)) return failed(UNREADABLE);

  const access = await checkModule(MODULE, companyId);
  if (!access.ok) return failed(access.result.message);

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("stock_valuations")
    .insert({ company_id: companyId, count_id: countId, item_id: itemId })
    .select("id")
    .returns<{ id: string }[]>();
  if (breaks(error, "only a closed count has costs")) {
    const count = await getCount(companyId, countId);
    revalidate(companyId);
    return failed(count?.cancelled ? COUNT_CANCELLED : COUNT_NOT_FOUND);
  }
  if (error) return failed(TRY_AGAIN);

  revalidate(companyId);
  // The database stores nothing when nothing is different.
  if (data.length === 0)
    return {
      ...done("This count already has the costs of today."),
      id: null,
    };
  const total = await getStockTotal(companyId, countId).catch(() => null);
  return {
    ...done(total ? updatedMessage(total) : "Value updated."),
    id: data[0].id,
  };
}

// Input: { companyId, id }: what updateCosts() stored.
export async function undoCosts(input: unknown): Promise<InventoryResult> {
  const { companyId, id } = readObject(input);
  if (!isUuid(companyId)) return failed(COMPANY_NOT_FOUND);
  if (!isUuid(id)) return failed(UNREADABLE);

  const access = await checkModule(MODULE, companyId);
  if (!access.ok) return failed(access.result.message);

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("stock_valuations")
    .update({ undone_at: new Date().toISOString() })
    .eq("id", id)
    .eq("company_id", companyId)
    .select("id");
  if (breaks(error, "these costs cannot be undone any more")) {
    revalidate(companyId);
    return failed(
      "The count changed after that, so it cannot be undone any more. See how it is now.",
    );
  }
  if (error || data?.length !== 1) return failed(TRY_AGAIN);

  revalidate(companyId);
  return done("Undone. The value is back as it was.");
}

// ---------------------------------------------------------------------------
// Corrections of a closed count
// ---------------------------------------------------------------------------

// There was none of an item that has no line in a closed count: it was
// registered or archived in between. Input: { companyId, countId, itemId }.
export async function answerNone(input: unknown): Promise<CorrectionResult> {
  const { companyId, countId, itemId } = readObject(input);
  if (!isUuid(companyId)) return failed(COMPANY_NOT_FOUND);
  if (!isUuid(countId)) return failed(COUNT_NOT_FOUND);
  if (!isUuid(itemId)) return failed(UNREADABLE);

  const access = await checkModule(MODULE, companyId);
  if (!access.ok) return failed(access.result.message);

  const [count, lines, kept, [item]] = await Promise.all([
    getCount(companyId, countId),
    getLines(companyId, countId),
    getPlaceItems(companyId),
    getLinkedItems(companyId, itemId),
  ]);
  if (!count?.finished || !item) return failed(COUNT_NOT_FOUND);
  if (count.cancelled) return failed(COUNT_CANCELLED);
  const ANSWERED = `${item.name} is already in this count. See how it is now.`;
  if (lines.some((one) => one.itemId === itemId)) {
    revalidate(companyId);
    return failed(ANSWERED);
  }

  // None at all, so one of its places says it for all of them.
  const spot = {
    itemId,
    placeId: kept.find((one) => one.itemId === itemId)?.placeId ?? null,
  };
  const supabase = await createClient();
  const { data: reply, error } = await supabase.rpc("save_count_lines", {
    company_id: companyId,
    count_id: countId,
    place_id: spot.placeId,
    answers: [
      { item_id: itemId, unit: item.baseUnit, answer: FINISHED, seen: null },
    ],
  });
  const data = reply as Reply | null;
  if (error || data?.result !== "saved") return failed(TRY_AGAIN);
  const line = (await getLines(companyId, countId)).find((one) =>
    isSameSpot(one, spot),
  );
  revalidate(companyId);
  if (data.conflicts.length > 0 || !line) return failed(ANSWERED);
  return {
    status: "ok",
    message: `${item.name}: none on ${formatDay(count.date, today())}.`,
    lineId: line.id,
  };
}

// Takes out the newest correction of a line, and the one before is worth again.
// Input: { companyId, countId, lineId }: lineId is what saveCount() wrote.
export async function undoCorrection(input: unknown): Promise<InventoryResult> {
  const { companyId, countId, lineId } = readObject(input);
  if (!isUuid(companyId)) return failed(COMPANY_NOT_FOUND);
  if (!isUuid(countId)) return failed(COUNT_NOT_FOUND);
  if (!isUuid(lineId)) return failed(UNREADABLE);

  const access = await checkModule(MODULE, companyId);
  if (!access.ok) return failed(access.result.message);

  const count = await getCount(companyId, countId);
  if (!count) return failed(COUNT_NOT_FOUND);
  if (count.cancelled) return failed(COUNT_CANCELLED);

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("stock_count_lines")
    .update({ removed_at: new Date().toISOString() })
    .eq("id", lineId)
    .eq("company_id", companyId)
    .eq("count_id", countId)
    .not("reason", "is", null)
    .is("removed_at", null)
    .select("id");
  if (breaks(error, "only the newest correction can be undone")) {
    revalidate(companyId);
    return failed(
      "This ingredient has a newer correction. Undo that one first, or correct it again.",
    );
  }
  if (error) return failed(TRY_AGAIN);
  if (data?.length !== 1) {
    revalidate(companyId);
    return failed("This correction was already undone. See how it is now.");
  }

  revalidate(companyId);
  return done("Undone. It is back as it was.");
}

// ---------------------------------------------------------------------------
// Cancelling, and the day
// ---------------------------------------------------------------------------

// Input of both: { companyId, countId }. Each one is the undo of the other.
export async function cancelCount(input: unknown): Promise<InventoryResult> {
  return setCancelled(input, new Date().toISOString());
}

export async function restoreCount(input: unknown): Promise<InventoryResult> {
  return setCancelled(input, null);
}

async function setCancelled(
  input: unknown,
  cancelledAt: string | null,
): Promise<InventoryResult> {
  const { companyId, countId } = readObject(input);
  if (!isUuid(companyId)) return failed(COMPANY_NOT_FOUND);
  if (!isUuid(countId)) return failed(COUNT_NOT_FOUND);

  const access = await checkModule(MODULE, companyId);
  if (!access.ok) return failed(access.result.message);

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("stock_counts")
    .update({ cancelled_at: cancelledAt })
    .eq("id", countId)
    .eq("company_id", companyId)
    .select("id");
  if (breaks(error, "stock_counts_one_open_key"))
    return failed("Finish the open count before bringing this one back.");
  if (breaks(error, "stock_counts_one_per_day_key"))
    return failed(
      "There is already another count for this day. Cancel that one before bringing this one back.",
    );
  const used = usedBy(
    error,
    cancelledAt
      ? CORRECT_INSTEAD
      : "To bring this one back, cancel the other one first.",
  );
  if (used) return failed(used);
  if (error) return failed(TRY_AGAIN);
  if (data?.length !== 1) return failed(COUNT_NOT_FOUND);

  revalidate(companyId);
  return done(cancelledAt ? "Count cancelled." : "The count is back.");
}

// Input: { companyId, countId, date, seen }. `seen`: the day on the screen.
export async function changeDay(input: unknown): Promise<InventoryResult> {
  const { companyId, countId, date, seen } = readObject(input);
  if (!isUuid(companyId)) return failed(COMPANY_NOT_FOUND);
  if (!isUuid(countId)) return failed(COUNT_NOT_FOUND);
  if (!isDay(date)) return failed("Choose a day.");
  if (date > today())
    return failed("This day has not come yet. Choose today or a day before.");
  if (!isDay(seen)) return failed(UNREADABLE);

  const access = await checkModule(MODULE, companyId);
  if (!access.ok) return failed(access.result.message);

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("stock_counts")
    .update({ count_date: date })
    .eq("id", countId)
    .eq("company_id", companyId)
    .eq("count_date", seen)
    .is("cancelled_at", null)
    .select("id");
  if (error?.code === "23505") return failed(dayTaken(date));
  const used = usedBy(error, CORRECT_INSTEAD);
  if (used)
    return failed(
      error!.details < seen
        ? `There is a closed count between these two days, of ${formatDay(error!.details, today())}. Choose a day after it.`
        : used,
    );
  if (error) return failed(TRY_AGAIN);
  if (data?.length !== 1) {
    revalidate(companyId);
    return failed("Someone changed this count before you. See how it is now.");
  }

  revalidate(companyId);
  return done(`Now it is for the end of ${formatDay(date, today())}.`);
}

// A day that exists, in the range of stock_counts.count_date.
function isDay(value: unknown): value is string {
  if (typeof value !== "string" || !/^20\d{2}-\d{2}-\d{2}$/.test(value))
    return false;
  const day = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(+day) && day.toISOString().startsWith(value);
}

// Calculates one amount again, with the package of now. Input: { companyId,
// countId, itemId, placeId, packageId, now }. `now` is the size that was on
// the screen.
export async function recalculateAmount(
  input: unknown,
): Promise<CorrectionResult> {
  const { companyId, countId, itemId, placeId, packageId, now } =
    readObject(input);
  if (!isUuid(companyId)) return failed(COMPANY_NOT_FOUND);
  if (
    !isUuid(countId) ||
    !isUuid(itemId) ||
    !isUuid(packageId) ||
    !(placeId === null || isUuid(placeId))
  )
    return failed(COUNT_NOT_FOUND);

  const access = await checkModule(MODULE, companyId);
  if (!access.ok) return failed(access.result.message);

  const [count, lines, [item]] = await Promise.all([
    getCount(companyId, countId),
    getLines(companyId, countId),
    getLinkedItems(companyId, itemId),
  ]);
  if (!count || count.cancelled || !item) return failed(COUNT_NOT_FOUND);
  const line = lines.find(
    (one) => one.itemId === itemId && one.placeId === placeId,
  );
  const amount = line?.amounts.find((one) => one.packageId === packageId);
  const outdated = outdatedPackages(amount ? [amount] : [], item.packages).at(
    0,
  );
  const AGAIN =
    "The package changed again, or this was already updated. See how it is now.";
  if (!line || !amount || outdated?.now !== now) {
    revalidate(companyId);
    return failed(AGAIN);
  }

  const supabase = await createClient();
  // Closed, it is a correction of its own, with the packages of today.
  if (count.finished) {
    const answer = answerOf(line);
    const { data: reply, error } = await supabase.rpc("save_count_lines", {
      company_id: companyId,
      count_id: countId,
      place_id: placeId,
      answers: [
        {
          item_id: itemId,
          unit: item.baseUnit,
          answer,
          seen: answer,
          reason: "package",
          note: null,
        },
      ],
    });
    const data = reply as Reply | null;
    if (error || data?.result !== "saved") return failed(TRY_AGAIN);
    const newest = (await getLines(companyId, countId)).find((one) =>
      isSameSpot(one, { itemId, placeId }),
    );
    revalidate(companyId);
    if (data.conflicts.length > 0 || !newest || newest.id === line.id)
      return failed(AGAIN);
    return {
      status: "ok",
      message: "Count corrected with the package of today.",
      lineId: newest.id,
    };
  }

  // Writing the quantity, even the same one, makes the database calculate it.
  const { data, error } = await supabase
    .from("stock_count_amounts")
    .update({ quantity: amount.quantity })
    .eq("company_id", companyId)
    .eq("line_id", line.id)
    .eq("package_id", packageId)
    .eq("quantity", amount.quantity)
    .select("id");
  if (error || data?.length !== 1) return failed(TRY_AGAIN);

  revalidate(companyId);
  return {
    status: "ok",
    message: "Count updated with the package of today.",
    lineId: null,
  };
}

// ---------------------------------------------------------------------------
// Places
// ---------------------------------------------------------------------------

// A new place, at the end. One with the name of a place that was taken out
// brings that one back, with what was in it. Input: { companyId, id, name }.
export async function createPlace(input: unknown): Promise<StartResult> {
  const { companyId, id, name: typed } = readObject(input);
  if (!isUuid(companyId)) return failed(COMPANY_NOT_FOUND);
  if (!isUuid(id) || typeof typed !== "string") return failed(UNREADABLE);
  const name = checkPlaceName(typed);
  if (!name.ok) return failed(name.message);

  const access = await checkModule(MODULE, companyId);
  if (!access.ok) return failed(access.result.message);

  const places = await getPlaces(companyId);
  const same = places.filter((one) => isSameName(one.name, name.value));
  const active = same.find((one) => !one.archived);
  // This very one, with the answer lost on the way.
  if (active?.id === id) return { status: "ok", id, message: null };
  if (active) return failed(`You already have “${active.name}”.`);

  const supabase = await createClient();
  const old = same.at(0);
  const { data, error } = old
    ? await supabase
        .from("stock_places")
        .update({ archived_at: null })
        .eq("id", old.id)
        .eq("company_id", companyId)
        .select("id")
    : await supabase
        .from("stock_places")
        .insert({
          id,
          company_id: companyId,
          name: name.value,
          position: places.length + 1,
        })
        .select("id");
  if (error?.code === "23505")
    return failed(`You already have “${name.value}”.`);
  if (error || data?.length !== 1) return failed(TRY_AGAIN);

  revalidate(companyId);
  return {
    status: "ok",
    id: old?.id ?? id,
    message: old ? `${old.name} is back, with the ingredients it had.` : null,
  };
}

// Input: { companyId, placeId, name, seen }.
export async function renamePlace(input: unknown): Promise<InventoryResult> {
  const { companyId, placeId, name: typed, seen } = readObject(input);
  if (!isUuid(companyId)) return failed(COMPANY_NOT_FOUND);
  if (!isUuid(placeId)) return failed(PLACE_NOT_FOUND);
  if (typeof typed !== "string" || typeof seen !== "string")
    return failed(UNREADABLE);
  const name = checkPlaceName(typed);
  if (!name.ok) return failed(name.message);

  const access = await checkModule(MODULE, companyId);
  if (!access.ok) return failed(access.result.message);

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("stock_places")
    .update({ name: name.value })
    .eq("id", placeId)
    .eq("company_id", companyId)
    .eq("name", seen)
    .is("archived_at", null)
    .select("id");
  if (error?.code === "23505")
    return failed(`You already have “${name.value}”.`);
  if (error) return failed(TRY_AGAIN);
  if (data?.length !== 1) return failed(PLACE_NOT_FOUND);

  revalidate(companyId);
  return done(`Now the name is “${name.value}”.`);
}

// Input: { companyId, order }: every active place, in the new order.
export async function orderPlaces(input: unknown): Promise<InventoryResult> {
  const { companyId, order } = readObject(input);
  if (!isUuid(companyId)) return failed(COMPANY_NOT_FOUND);
  if (!Array.isArray(order) || order.length > 200 || !order.every(isUuid))
    return failed(UNREADABLE);

  const access = await checkModule(MODULE, companyId);
  if (!access.ok) return failed(access.result.message);

  const active = (await getPlaces(companyId)).filter((one) => !one.archived);
  if (
    active.length !== order.length ||
    !active.every((one) => order.includes(one.id))
  ) {
    revalidate(companyId);
    return failed("The places changed. See how they are now and try again.");
  }
  const supabase = await createClient();
  for (const [at, placeId] of order.entries()) {
    const { data, error } = await supabase
      .from("stock_places")
      .update({ position: at + 1 })
      .eq("id", placeId)
      .eq("company_id", companyId)
      .select("id");
    // Half of it written is still an order, and the next one fixes it.
    if (error || data?.length !== 1) return failed(TRY_AGAIN);
  }

  revalidate(companyId);
  return done("New order saved.");
}

// Input of both: { companyId, placeId }. Each one is the undo of the other.
export async function archivePlace(input: unknown): Promise<InventoryResult> {
  return setArchived(input, new Date().toISOString());
}

export async function restorePlace(input: unknown): Promise<InventoryResult> {
  return setArchived(input, null);
}

async function setArchived(
  input: unknown,
  archivedAt: string | null,
): Promise<InventoryResult> {
  const { companyId, placeId } = readObject(input);
  if (!isUuid(companyId)) return failed(COMPANY_NOT_FOUND);
  if (!isUuid(placeId)) return failed(PLACE_NOT_FOUND);

  const access = await checkModule(MODULE, companyId);
  if (!access.ok) return failed(access.result.message);

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("stock_places")
    .update({ archived_at: archivedAt })
    .eq("id", placeId)
    .eq("company_id", companyId)
    .select("name")
    .returns<{ name: string }[]>();
  if (error?.code === "23505")
    return failed("There is already another place with this name.");
  if (error) return failed(TRY_AGAIN);
  if (data?.length !== 1) return failed(PLACE_NOT_FOUND);

  revalidate(companyId);
  return done(
    archivedAt ? `${data[0].name} left the list.` : `${data[0].name} is back.`,
  );
}

// An item that is not kept in a place any more, or the undo. In an open count
// its answer there goes and comes back along. Input: { companyId, placeId,
// itemId, isHere }.
export async function keepInPlace(input: unknown): Promise<InventoryResult> {
  const { companyId, placeId, itemId, isHere } = readObject(input);
  if (!isUuid(companyId)) return failed(COMPANY_NOT_FOUND);
  if (!isUuid(placeId)) return failed(PLACE_NOT_FOUND);
  if (!isUuid(itemId) || typeof isHere !== "boolean") return failed(UNREADABLE);

  const access = await checkModule(MODULE, companyId);
  if (!access.ok) return failed(access.result.message);

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("stock_place_items")
    .update({ removed_at: isHere ? null : new Date().toISOString() })
    .eq("company_id", companyId)
    .eq("place_id", placeId)
    .eq("item_id", itemId)
    .select(
      "place:stock_places!stock_place_items_place_fkey(name), item:items!stock_place_items_item_fkey(name)",
    )
    .returns<{ place: { name: string }; item: { name: string } }[]>();
  if (error) return failed(TRY_AGAIN);
  if (data?.length !== 1) return failed(PLACE_NOT_FOUND);

  revalidate(companyId);
  const [{ place, item }] = data;
  return done(
    isHere
      ? `${item.name} is back in ${place.name}.`
      : `${item.name} is no longer in ${place.name}.`,
  );
}
