// What is entered as staff meal, courtesy or transfer: the steps of the screen,
// kept in the address, and the checks. Pure: only relative imports, so
// `node --test` loads it.
import { isUuid } from "../core/rules.ts";
import { compare, toDecimal, toFraction } from "../items/fraction.ts";
import { MEASURES } from "../items/rules.ts";
import type { BaseUnit, MeasureUnit } from "../items/types.ts";
import { checkQuantity, unitsInside, type Checked } from "../items/wizard.ts";
import { checkInvoiceDate, readMoney, ZERO } from "../purchases/rules.ts";
import type { Choice, CostGroup, NewOutflow, OutflowKind } from "./types.ts";

export const KINDS: readonly OutflowKind[] = [
  "staff_meal",
  "courtesy",
  "to_bar",
  "to_kitchen",
];
export const isTransfer = (kind: OutflowKind) =>
  kind === "to_bar" || kind === "to_kitchen";

// The group a transfer leaves. null: a staff meal or a courtesy may be of both.
export const sourceOf = (kind: OutflowKind): CostGroup | null =>
  kind === "to_bar" ? "food" : kind === "to_kitchen" ? "beverage" : null;

// ---------------------------------------------------------------------------
// The steps
// ---------------------------------------------------------------------------

// "item": an ingredient and how much. "value": of a transfer.
export type How = "item" | "food" | "beverage" | "value";
export const howsOf = (kind: OutflowKind): readonly How[] =>
  isTransfer(kind) ? ["item", "value"] : ["item", "food", "beverage"];

export type Step =
  | { ask: "kind" }
  | { ask: "how"; kind: OutflowKind }
  | { ask: "item"; kind: OutflowKind }
  | { ask: "quantity"; kind: OutflowKind; item: Choice }
  | { ask: "value"; kind: OutflowKind; group: CostGroup | null };

const read = <T extends string>(
  options: readonly T[],
  text: string | null,
): T | undefined => options.find((one) => one === text);

// An ingredient that can leave with this kind.
export const fits = (kind: OutflowKind, { group }: Pick<Choice, "group">) => {
  const source = sourceOf(kind);
  return source === null || group === null || group === source;
};

// The first question with no answer. An address that makes no sense asks from
// the last answer that does.
export function stepOf(
  params: { get: (name: string) => string | null },
  items: readonly Choice[],
): Step {
  const kind = read(KINDS, params.get("tipo"));
  if (!kind) return { ask: "kind" };
  const how = read(howsOf(kind), params.get("como"));
  if (!how) return { ask: "how", kind };
  if (how !== "item")
    return { ask: "value", kind, group: how === "value" ? null : how };
  const item = items.find((one) => one.id === params.get("insumo"));
  return item && item.group !== null && fits(kind, item)
    ? { ask: "quantity", kind, item }
    : { ask: "item", kind };
}

export const unitsOf = (unit: BaseUnit): MeasureUnit[] =>
  unitsInside(unit, false);

// ---------------------------------------------------------------------------
// The checks
// ---------------------------------------------------------------------------

const fail = (message: string) => ({ ok: false, message }) as const;

export function checkDay(day: unknown, today: string): Checked<string> {
  const checked = checkInvoiceDate(day, today);
  if (checked.ok) return checked;
  return fail(
    typeof day === "string" && checkInvoiceDate(day, day).ok
      ? "Esse dia ainda não chegou. Escolha hoje ou um dia antes."
      : "Escolha um dia.",
  );
}

export function checkCost(text: string): Checked<string> {
  if (text.trim() === "") return fail("Escreva quanto custou.");
  const money = readMoney(text);
  return money.ok && compare(toFraction(money.value)!, ZERO) === 0
    ? fail("O valor precisa ser maior que zero.")
    : money;
}

// In the unit of the item, with the 6 decimals that are stored.
export function checkAmount(text: string, unit: MeasureUnit): Checked<string> {
  if (text.trim() === "") return fail("Escreva quanto saiu.");
  const amount = checkQuantity(text, unit);
  return amount.ok ? { ok: true, value: toDecimal(amount.value, 6) } : amount;
}

const UNREADABLE =
  "Não deu para ler o lançamento. Atualize a tela e tente de novo.";

// What the phone sends: { id, kind, date } with { group, value } or with
// { itemId, unit, quantity }, and the numbers as they were typed.
export function readOutflow(
  input: Readonly<Record<string, unknown>>,
  today: string,
): Checked<NewOutflow> {
  const { id, kind: sentKind, date: sentDate } = input;
  const kind = typeof sentKind === "string" ? read(KINDS, sentKind) : undefined;
  if (!isUuid(id) || !kind) return fail(UNREADABLE);
  const day = checkDay(sentDate, today);
  if (!day.ok) return day;
  const base = { id, kind, date: day.value };

  if ("itemId" in input) {
    const { itemId, unit, quantity } = input;
    if (
      !isUuid(itemId) ||
      typeof unit !== "string" ||
      !Object.hasOwn(MEASURES, unit) ||
      typeof quantity !== "string"
    )
      return fail(UNREADABLE);
    const amount = checkAmount(quantity, unit as MeasureUnit);
    return amount.ok
      ? {
          ok: true,
          value: {
            ...base,
            itemId,
            unit: MEASURES[unit as MeasureUnit].base,
            quantity: amount.value,
          },
        }
      : amount;
  }

  const { group, value } = input;
  const isGroup = isTransfer(kind)
    ? group === null
    : group === "food" || group === "beverage";
  if (!isGroup || typeof value !== "string") return fail(UNREADABLE);
  const cost = checkCost(value);
  return cost.ok
    ? {
        ok: true,
        value: { ...base, group: group as CostGroup | null, value: cost.value },
      }
    : cost;
}
