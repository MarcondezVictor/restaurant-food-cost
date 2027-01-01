// What a count shows and what is still on the phone. Pure: only relative
// imports, so `node --test` loads it.
import { weakestStatus } from "../../lib/data-status.ts";
import { add, compare, toFraction } from "../items/fraction.ts";
import type { Amount, BaseUnit, LinkedItem } from "../items/types.ts";
import { ZERO } from "../purchases/rules.ts";
import { countedInBase, FINISHED, LOOSE, MAX_NOTE } from "./rules.ts";
import type {
  AdjustmentReason,
  CountAnswer,
  CountConflict,
  CountData,
  CountDraft,
  DraftAnswer,
  FixReason,
  SavedLine,
  StoredAmount,
} from "./types.ts";

export const NO_DRAFT: CountDraft = { answers: [], goOn: null };

type Spot = { readonly itemId: string; readonly placeId: string | null };

export const isSameSpot = (a: Spot, b: Spot) =>
  a.itemId === b.itemId && a.placeId === b.placeId;

// ---------------------------------------------------------------------------
// Answers
// ---------------------------------------------------------------------------

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const QUANTITY = /^\d{1,8}(\.\d{1,6})?$/;
const UNITS: readonly unknown[] = ["g", "ml", "un"] satisfies BaseUnit[];

const isId = (value: unknown): value is string =>
  typeof value === "string" && UUID.test(value);

export function answerOf(
  line: Pick<SavedLine, "amounts"> | undefined,
): CountAnswer | null {
  if (!line || line.amounts.length === 0) return null;
  return Object.fromEntries(
    line.amounts.map(({ packageId, quantity }) => [
      packageId ?? LOOSE,
      quantity,
    ]),
  );
}

export function isSameAnswer(a: CountAnswer | null, b: CountAnswer | null) {
  if (!a || !b) return a === b;
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every(
      (key) =>
        Object.hasOwn(b, key) &&
        compare(toFraction(a[key])!, toFraction(b[key])!) === 0,
    )
  );
}

// From the fields: an empty one is null. None of a package next to something
// else says nothing, and only zeros is "None left". null: nothing was typed.
export function answerFrom(
  typed: Readonly<Record<string, string | null>>,
): CountAnswer | null {
  const filled = Object.entries(typed).filter(
    (one): one is [string, string] => one[1] !== null,
  );
  if (filled.length === 0) return null;
  const some = filled.filter(
    ([, quantity]) => compare(toFraction(quantity)!, ZERO) > 0,
  );
  return some.length === 0 ? FINISHED : Object.fromEntries(some);
}

function readAnswer(value: unknown): CountAnswer | null | undefined {
  if (value === null) return null;
  if (typeof value !== "object" || Array.isArray(value)) return undefined;
  const entries = Object.entries(value as object);
  return entries.length > 0 &&
    entries.length <= 50 &&
    entries.every(
      ([key, quantity]) =>
        (key === LOOSE || isId(key)) &&
        typeof quantity === "string" &&
        QUANTITY.test(quantity),
    )
    ? Object.fromEntries(entries)
    : undefined;
}

// The reasons a person gives. "late" and "package" are written by the server.
const FIXES: readonly unknown[] = [
  "counted_wrong",
  "typed_wrong",
  "other",
] satisfies AdjustmentReason[];

// undefined: not readable. "Outro motivo" needs a few words, and only it.
export function readFix(value: unknown): FixReason | null | undefined {
  if (value === null || value === undefined) return null;
  if (typeof value !== "object" || Array.isArray(value)) return undefined;
  const { reason, note } = value as Record<string, unknown>;
  if (!FIXES.includes(reason)) return undefined;
  if (reason !== "other")
    return note === null || note === undefined
      ? { reason: reason as AdjustmentReason, note: null }
      : undefined;
  if (typeof note !== "string") return undefined;
  const said = note.trim().replace(/\s+/g, " ");
  return said.length > 0 && said.length <= MAX_NOTE
    ? { reason: "other", note: said }
    : undefined;
}

// What the phone sends or kept, checked from scratch. null: not readable.
export function readDraftAnswers(value: unknown): DraftAnswer[] | null {
  if (!Array.isArray(value) || value.length > 1000) return null;
  const answers: DraftAnswer[] = [];
  for (const one of value) {
    if (typeof one !== "object" || one === null) return null;
    const { itemId, placeId, unit, ...rest } = one as Record<string, unknown>;
    const answer = readAnswer(rest.answer);
    const seen = readAnswer(rest.seen);
    const fix = readFix(rest.fix);
    if (
      !isId(itemId) ||
      !(placeId === null || isId(placeId)) ||
      !UNITS.includes(unit) ||
      answer === undefined ||
      seen === undefined ||
      fix === undefined
    )
      return null;
    answers.push({
      itemId,
      placeId,
      unit: unit as BaseUnit,
      answer,
      seen,
      fix,
    });
  }
  return answers;
}

export function readDraft(value: unknown): CountDraft | null {
  if (typeof value !== "object" || value === null) return null;
  const { answers, goOn } = value as Record<string, unknown>;
  const read = readDraftAnswers(answers);
  return (
    read && { answers: read, goOn: typeof goOn === "string" ? goOn : null }
  );
}

// ---------------------------------------------------------------------------
// The lines of a count, with their corrections
// ---------------------------------------------------------------------------

// A row of stock_count_lines that was not taken out.
export type StoredLine = {
  readonly id: string;
  readonly itemId: string;
  readonly placeId: string | null;
  readonly replacesId: string | null;
  readonly reason: AdjustmentReason | null;
  readonly note: string | null;
  // The day it was written.
  readonly on: string;
  readonly by: string | null;
  readonly amounts: readonly StoredAmount[];
};

// The end of each chain, with what came before it. Rows in the order they were
// written: a corrected line keeps the place of the one it corrects.
export function chainsOf(rows: readonly StoredLine[]): SavedLine[] {
  const byId = new Map(rows.map((one) => [one.id, one]));
  const replaced = new Set(rows.flatMap((one) => one.replacesId ?? []));
  return rows
    .filter((one) => !replaced.has(one.id))
    .map((end) => {
      const chain = [end];
      for (
        let at = byId.get(end.replacesId ?? "");
        at && chain.length <= rows.length;
        at = byId.get(at.replacesId ?? "")
      )
        chain.unshift(at);
      const [first] = chain;
      return {
        start: rows.indexOf(first),
        line: {
          id: end.id,
          itemId: end.itemId,
          placeId: end.placeId,
          amounts: end.amounts,
          closing: first.reason === null ? answerOf(first) : null,
          corrections: chain
            .filter((one) => one.reason !== null)
            .map((one) => ({
              reason: one.reason!,
              note: one.note,
              on: one.on,
              by: one.by,
              answer: answerOf(one),
            })),
        },
      };
    })
    .sort((a, b) => a.start - b.start)
    .map((one) => one.line);
}

// ---------------------------------------------------------------------------
// The draft
// ---------------------------------------------------------------------------

const without = (draft: CountDraft, spot: Spot): CountDraft => ({
  ...draft,
  answers: draft.answers.filter((one) => !isSameSpot(one, spot)),
});

export const dropAnswer = without;

// One answer. In a place, an answer with no place for the same item goes
// along: what was seen is the one that the database moves (save_count_lines).
export function putAnswer(
  draft: CountDraft,
  lines: readonly SavedLine[],
  typed: Omit<DraftAnswer, "seen">,
): CountDraft {
  const nowhere = { itemId: typed.itemId, placeId: null };
  const waiting = draft.answers.find((one) => isSameSpot(one, typed));
  const own = lines.find((one) => isSameSpot(one, typed));
  const moved =
    typed.placeId === null || own
      ? undefined
      : draft.answers.find((one) => isSameSpot(one, nowhere));
  const seen = waiting
    ? waiting.seen
    : moved
      ? moved.seen
      : answerOf(own ?? lines.find((one) => isSameSpot(one, nowhere)));
  const at = draft.answers.findIndex((one) => one === waiting);
  const rest = without(moved ? without(draft, nowhere) : draft, typed);
  // Back to what is stored: nothing to send.
  if (own && isSameAnswer(seen, typed.answer)) return rest;
  if (!own && !typed.answer && !seen) return rest;
  const answers = [...rest.answers];
  answers.splice(at === -1 ? answers.length : at, 0, { ...typed, seen });
  return { ...rest, answers };
}

// After the server answered: what was saved leaves the phone, and what the
// person changed meanwhile starts from what was saved.
export function settle(
  draft: CountDraft,
  sent: readonly DraftAnswer[],
  conflicts: readonly CountConflict[],
): CountDraft {
  const saved = sent.filter(
    (one) => !conflicts.some((other) => isSameSpot(one, other)),
  );
  return {
    ...draft,
    answers: draft.answers.flatMap((one) => {
      if (saved.includes(one)) return [];
      const before = saved.find(
        (other) =>
          other.itemId === one.itemId &&
          (other.placeId === one.placeId || other.placeId === null),
      );
      return [before ? { ...one, seen: before.answer } : one];
    }),
  };
}

// ---------------------------------------------------------------------------
// What each place shows
// ---------------------------------------------------------------------------

export type Entry = {
  readonly item: LinkedItem;
  readonly placeId: string | null;
  readonly answer: CountAnswer | null;
  // As it was saved, if it was and nothing changed since.
  readonly line: SavedLine | null;
};

export type Group = {
  readonly placeId: string | null;
  readonly name: string | null;
  readonly archived: boolean;
  readonly entries: readonly Entry[];
  readonly counted: number;
};

// The places in order, and at the end what is in none. An open count shows
// what closing it would write down (stock_counts_write_not_counted); a closed
// one shows its lines and nothing else.
export function groupsOf(
  { count, places, placeItems, items }: CountData,
  lines: readonly SavedLine[],
  draft: CountDraft,
): Group[] {
  const byId = new Map(items.map((one) => [one.id, one]));
  // The same spots, without repeating: first what is kept, then what is counted.
  const spots = new Map<string | null, Set<string>>(
    [...places.map((one) => one.id), null].map((id) => [id, new Set()]),
  );
  const somewhere = new Set<string>();
  const put = ({ itemId, placeId }: Spot) => {
    if (!byId.has(itemId)) return;
    spots.get(placeId)?.add(itemId);
    somewhere.add(itemId);
  };
  if (!count.finished)
    for (const one of placeItems) if (!byId.get(one.itemId)?.archived) put(one);
  for (const one of lines)
    if (one.amounts.length > 0 || !byId.get(one.itemId)?.archived) put(one);
  const isMoved = (one: SavedLine) =>
    one.placeId === null &&
    draft.answers.some(
      (other) =>
        other.itemId === one.itemId && other.placeId !== null && other.answer,
    );
  for (const one of draft.answers) if (one.answer) put(one);
  for (const one of lines)
    if (isMoved(one)) spots.get(null)!.delete(one.itemId);
  if (!count.finished)
    for (const one of items)
      if (!one.archived && !somewhere.has(one.id)) spots.get(null)!.add(one.id);

  const entryOf = (itemId: string, placeId: string | null): Entry => {
    const spot = { itemId, placeId };
    const waiting = draft.answers.find((one) => isSameSpot(one, spot));
    const line = lines.find((one) => isSameSpot(one, spot)) ?? null;
    return {
      item: byId.get(itemId)!,
      placeId,
      answer: waiting ? waiting.answer : answerOf(line ?? undefined),
      line: waiting ? null : line,
    };
  };
  return [...places, null].flatMap((place) => {
    const placeId = place?.id ?? null;
    const ids = [...spots.get(placeId)!];
    const entries = (
      placeId === null
        ? items.filter((one) => ids.includes(one.id)).map((one) => one.id)
        : ids
    ).map((id) => entryOf(id, placeId));
    // An archived place is there only for what was counted in it, and "no
    // place" only for what is in none.
    if (entries.length === 0 && (place?.archived ?? places.length > 0))
      return [];
    return [
      {
        placeId,
        name: place?.name ?? null,
        archived: place?.archived ?? false,
        entries,
        counted: entries.filter((one) => one.answer).length,
      },
    ];
  });
}

export const missingIn = (groups: readonly Group[]): Entry[] =>
  groups.flatMap((group) => group.entries.filter((one) => !one.answer));

// The next one with no answer after this one, going around.
export function nextMissing(group: Group, itemId: string): Entry | null {
  const at = group.entries.findIndex((one) => one.item.id === itemId);
  return (
    [...group.entries.slice(at + 1), ...group.entries.slice(0, at + 1)].find(
      (one) => !one.answer && one.item.id !== itemId,
    ) ?? null
  );
}

// Items, not lines: one in two places counts once, when both are answered.
export function progressOf(groups: readonly Group[]) {
  const all = new Set<string>();
  const missing = new Set(missingIn(groups).map((one) => one.item.id));
  for (const group of groups)
    for (const one of group.entries) all.add(one.item.id);
  return { items: all.size, counted: all.size - missing.size };
}

// One row per item for the table of a count: every place it is in, and what
// was counted there, added up in base units. Only what has an answer
// somewhere, by name. A place not counted yet, or one size that nobody knows
// (countedInBase), makes the whole item missing, never a smaller number that
// looks right: the line typed in each place still says what is known. The
// same rule as stock_count_item_totals, which gives a closed count its own
// totals (CountData.totals).
export type CountedItem = {
  readonly item: LinkedItem;
  // Counted or not, in the order of the places.
  readonly entries: readonly Entry[];
  readonly counted: Amount;
};

export function countedItems(groups: readonly Group[]): CountedItem[] {
  const byItem = new Map<string, Entry[]>();
  for (const one of groups.flatMap((group) => group.entries))
    byItem.set(one.item.id, [...(byItem.get(one.item.id) ?? []), one]);
  return [...byItem.values()]
    .filter((entries) => entries.some((one) => one.answer))
    .sort((a, b) => a[0].item.name.localeCompare(b[0].item.name, "pt-BR"))
    .map((entries) => ({
      item: entries[0].item,
      entries,
      counted: addUp(entries),
    }));
}

function addUp(entries: readonly Entry[]): Amount {
  if (entries.some((one) => !one.answer))
    return { value: null, status: "missing" };
  const amounts = entries.map(({ answer, item }) =>
    countedInBase(answer!, item.packages),
  );
  let total = ZERO;
  for (const one of amounts) {
    if (!one || one.value === null) return { value: null, status: "missing" };
    total = add(total, one.value);
  }
  const status = weakestStatus(amounts.map((one) => one!.status));
  return status === "missing"
    ? { value: null, status }
    : { value: total, status };
}
