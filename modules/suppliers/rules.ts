// Names and sentences of the suppliers screens, and how an item can be sold.
// Pure: only relative imports, so `node --test` loads it.
import type { StoredItem } from "../items/stored.ts";
import { quantityAnswer } from "../items/summary.ts";
import { cleanName, lowerFirst, namesLine, oneOf } from "../items/text.ts";
import type { BaseUnit, LinkedItem } from "../items/types.ts";
import type { Answers } from "../items/wizard.ts";
import type { Product, Seller, SupplierItemRow, Way } from "./types.ts";

type Checked<T> = { ok: true; value: T } | { ok: false; message: string };
const fail = (message: string) => ({ ok: false, message }) as const;

// ---------------------------------------------------------------------------
// Names
// ---------------------------------------------------------------------------

export const MAX_NAME = 120;
// The shortest one it looks for is a phone number with no area code.
const DIGITS_OF_A_PHONE = 8;

const tooLong = `O nome pode ter até ${MAX_NAME} letras. Use um menor.`;

export function checkSupplierName(typed: string): Checked<string> {
  const name = cleanName(typed);
  if (name === "") return fail("Escreva o nome do fornecedor.");
  if (name.length > MAX_NAME) return fail(tooLong);
  if (name.replace(/\D/g, "").length >= DIGITS_OF_A_PHONE)
    return fail(
      "Isso parece telefone, CPF ou CNPJ. Escreva só o nome da empresa.",
    );
  return { ok: true, value: name };
}

// Optional: an empty field means that nobody knows it yet.
export function checkInvoiceName(typed: string): Checked<string | null> {
  const name = cleanName(typed);
  if (name.length > MAX_NAME) return fail(tooLong);
  return { ok: true, value: name === "" ? null : name };
}

export function productsLine(count: number): string {
  if (count === 0) return "Nenhum produto ainda";
  return count === 1 ? "1 produto" : `${count} produtos`;
}

// ---------------------------------------------------------------------------
// How it is sold
// ---------------------------------------------------------------------------

export const LOOSE_LABELS: Record<BaseUnit, string> = {
  g: "Solto, por quilo",
  ml: "Solto, por litro",
  un: "Solto, por unidade",
};

type Sized = Pick<LinkedItem, "baseUnit" | "unitSizeUnit">;

// How an item may be sold loose. One used by the unit can also be bought by
// weight, or by volume when that is how the size of one was given.
export function looseUnits(item: Sized): BaseUnit[] {
  if (item.baseUnit !== "un") return [item.baseUnit];
  return ["un", item.unitSizeUnit ?? "g"];
}

export const isSameWay = (a: Way, b: Way) =>
  a.packageId === b.packageId && a.looseUnit === b.looseUnit;

// How a new item arrives, from the answers of the wizard: the outer package, or
// loose. null: only the person knows. Something used by the unit may be sold by
// the unit or by weight; what is sold as it arrives is not weighed.
export function wayOfNew(
  answers: Pick<Answers, "baseUnit" | "resale">,
  item: Pick<StoredItem, "packages">,
): Way | null {
  // From the outside in (stored.ts).
  const outer = item.packages.at(0);
  if (outer) return { packageId: outer.id, looseUnit: null };
  const { baseUnit, resale } = answers;
  if (baseUnit === null || (baseUnit === "un" && !resale)) return null;
  return { packageId: null, looseUnit: baseUnit };
}

// What is missing to turn what is bought into what the recipe uses.
export function missingSize(
  item: Sized,
  looseUnit: BaseUnit | null,
): string | null {
  if (item.baseUnit !== "un" || looseUnit === null || looseUnit === "un")
    return null;
  if (item.unitSizeUnit === looseUnit) return null;
  return `Falta o ${looseUnit === "g" ? "peso" : "volume"} de 1 unidade`;
}

// "“Ovo” em caixa já está na lista."
export function alreadyThere(itemName: string, way: Way, label: string) {
  const how =
    way.packageId === null ? `${lowerFirst(label)},` : `em ${oneOf(label)}`;
  return `“${itemName}” ${how} já está na lista.`;
}

// The answers of "Como ele chega?". An archived package is not offered.
export type WayOption = {
  way: Way;
  label: string;
  // "12 bandejas"
  line: string | null;
  // This supplier already sells it like this.
  sold: boolean;
};

export function waysOf(
  item: StoredItem,
  products: readonly Pick<Product, "itemId" | "way" | "archived">[],
): WayOption[] {
  const option = (way: Way, label: string, line: string | null) => ({
    way,
    label,
    line,
    sold: products.some(
      (one) =>
        one.itemId === item.id && !one.archived && isSameWay(one.way, way),
    ),
  });
  const packages = item.packages
    .filter((one) => !one.archived)
    .map((one) =>
      option(
        { packageId: one.id, looseUnit: null },
        one.name,
        one.quantity.value === null
          ? "Falta a quantidade"
          : quantityAnswer(one, item.baseUnit),
      ),
    );
  const loose = looseUnits({
    baseUnit: item.baseUnit,
    unitSizeUnit: item.unitSize?.unit ?? null,
  }).map((unit) =>
    option({ packageId: null, looseUnit: unit }, LOOSE_LABELS[unit], null),
  );
  return [...packages, ...loose];
}

// ---------------------------------------------------------------------------
// From the rows to the screen
// ---------------------------------------------------------------------------

// The archived marks are read from the item, never copied to the catalog.
export function toProduct(row: SupplierItemRow, item: LinkedItem): Product {
  const inside = item.packages.find(({ id }) => id === row.package_id);
  return {
    id: row.id,
    itemId: item.id,
    itemName: item.name,
    // The database has exactly one of the two.
    way:
      row.package_id === null
        ? { packageId: null, looseUnit: row.loose_unit! }
        : { packageId: row.package_id, looseUnit: null },
    wayLabel: row.loose_unit
      ? LOOSE_LABELS[row.loose_unit]
      : (inside?.name ?? "Embalagem"),
    invoiceName: row.invoice_name,
    mark: item.archived
      ? "Insumo arquivado"
      : inside?.archived
        ? "Embalagem arquivada"
        : null,
    missing: missingSize(item, row.loose_unit),
    archived: row.archived_at !== null,
  };
}

// What happens here when a package is taken out of an item, by package: said on
// the screen of the item, before the tap.
export function soldInNotes(
  sellers: readonly Pick<Seller, "packageId" | "supplierName">[],
): Record<string, string> {
  const names: Record<string, string[]> = {};
  for (const { packageId, supplierName } of sellers)
    if (packageId !== null) (names[packageId] ??= []).push(supplierName);
  return Object.fromEntries(
    Object.entries(names).map(([packageId, who]) => [
      packageId,
      `${namesLine(who)} ${who.length === 1 ? "vende" : "vendem"} nesta embalagem: se tirar, o produto fica na lista ${who.length === 1 ? "dele" : "deles"} marcado “Embalagem arquivada”.`,
    ]),
  );
}

export const byName = (a: Product, b: Product) =>
  a.itemName.localeCompare(b.itemName, "pt-BR") ||
  a.wayLabel.localeCompare(b.wayLabel, "pt-BR");

// "Caixa · na nota: OVO BCO CX 360"
export function productLine(product: Product): string {
  const parts = [product.wayLabel];
  if (product.missing) parts.push(lowerFirst(product.missing));
  if (product.invoiceName) parts.push(`na nota: ${product.invoiceName}`);
  return parts.join(" · ");
}
