// Sentences of the recipe screens, in kitchen language. Pure: only relative
// imports, so `node --test` loads it.
import {
  add,
  compare,
  divide,
  multiply,
  toDecimal,
  toFraction,
} from "../items/fraction.ts";
import type { Fraction } from "../items/fraction.ts";
import {
  batchCost,
  costInRecipe,
  MEASURES,
  multiplyAmounts,
  packageSize,
  unitCost,
} from "../items/rules.ts";
import { missingInside } from "../items/summary.ts";
import { countOf, formatAmount, formatNumber, oneOf } from "../items/text.ts";
import type { BaseUnit, CostData, LinkedItem } from "../items/types.ts";
import type { StoredNumber } from "../items/wizard.ts";
import { costPhrase, formatMoney, listOf } from "../purchases/text.ts";
import { toRecipe, yieldInBase } from "./rules.ts";
import type {
  Ingredient,
  RecipeCard,
  RecipeContent,
  RecipeLine,
} from "./types.ts";

// What the list of ingredients marks as missing in something made in the house.
// `recipe`: null when nothing goes in it yet.
export function recipeGap(
  recipe: { hasYield: boolean } | null,
): { path: string; label: string } | null {
  if (!recipe) return { path: "/receita", label: "a receita" };
  return recipe.hasYield
    ? null
    : { path: `/receita?passo=rende${FROM_ITEM}`, label: "quanto rende" };
}

const ZERO = toFraction(0)!;
const ONE = MEASURES.un.factor;
const THOUSAND = MEASURES.kg.factor;
const TWO = toFraction(2)!;
const HUNDRED = toFraction(100)!;

const round = (value: Fraction, decimals: number) =>
  toFraction(toDecimal(value, decimals))!;
const quoted = (name: string) => `“${name}”`;

// A calculated amount, with the digits a scale has: "312,5 g", "7,2 kg".
function tidy(value: Fraction, unit: BaseUnit): string {
  const isLarge = unit !== "un" && compare(value, THOUSAND) >= 0;
  const rounded = round(value, isLarge ? 0 : 1);
  // Too small for that: never shown as zero.
  return formatAmount(compare(rounded, ZERO) === 0 ? value : rounded, unit);
}

// "8 L", "600 g (chute)", "Não sei".
export function quantityPhrase(
  { value, status }: StoredNumber,
  unit: BaseUnit,
): string {
  if (value === null) return "Não sei";
  const said = formatAmount(toFraction(value)!, unit);
  return status === "simulated" ? `${said} (chute)` : said;
}

// ---------------------------------------------------------------------------
// The yield
// ---------------------------------------------------------------------------

type Yield = Pick<RecipeContent, "yield" | "yieldPackageId">;
type Packed = Pick<LinkedItem, "baseUnit" | "packages">;

// "7,2 kg", "120 conchas (7,2 kg)". null: nobody said it.
function yieldPhrase(recipe: Yield, item: Packed): string | null {
  if (recipe.yield.value === null) return null;
  const typed = toFraction(recipe.yield.value)!;
  const inside = item.packages.find(({ id }) => id === recipe.yieldPackageId);
  if (!inside) return formatAmount(typed, item.baseUnit);
  const size = yieldInBase(recipe, item.packages).value;
  return `${countOf(typed, inside.name)}${size ? ` (${tidy(size, item.baseUnit)})` : ""}`;
}

// "Entendi: 120 conchas = 7,2 kg", while the yield is typed in a package.
export function understoodYield(
  typed: Fraction,
  packageId: string,
  { baseUnit, packages }: Packed,
): string {
  const name = packages.find(({ id }) => id === packageId)!.name;
  const size = packageSize(packageId, packages).value;
  return `Entendi: ${countOf(typed, name)}${size ? ` = ${tidy(multiply(typed, size), baseUnit)}` : ""}`;
}

// What the yield becomes when a package it was said in changes. A pot that was
// measured wrong is a correction. A new and bigger pot is not, and then the
// recipe is wrong: so the person is told. null: the yield stays.
export function yieldChanged(
  recipe: Yield,
  item: Packed,
  packageId: string,
  before: string | null,
  after: string | null,
): string | null {
  const inside = item.packages.find(({ id }) => id === recipe.yieldPackageId);
  if (!inside || recipe.yield.value === null) return null;
  const sizeWith = (value: string | null) =>
    yieldInBase(
      recipe,
      item.packages.map((one) =>
        one.id === packageId
          ? {
              ...one,
              // Only the size is said, so the status does not matter.
              quantity: { value, status: value === null ? "missing" : "real" },
            }
          : one,
      ),
    ).value;
  const was = sizeWith(before);
  const now = sizeWith(after);
  if (!was || !now || compare(was, now) === 0) return null;
  return `A receita rende ${countOf(toFraction(recipe.yield.value)!, inside.name)}: antes ${tidy(was, item.baseUnit)}, agora ${tidy(now, item.baseUnit)}. Confira.`;
}

// On the screen of the preparation, before one of its packages is taken out.
export const YIELD_PACKAGE_NOTE =
  "A receita rende nesta embalagem. Se tirar, o rendimento continua valendo.";

// ---------------------------------------------------------------------------
// A piece cut into portions
// ---------------------------------------------------------------------------

type Sized = Pick<Ingredient, "baseUnit" | "unitSize">;

// In g, or null when the weight of one is not known.
function weightOf(quantity: Fraction, item: Sized): Fraction | null {
  if (item.baseUnit === "g") return quantity;
  const size = item.unitSize;
  return item.baseUnit === "un" && size?.unit === "g" && size.value !== null
    ? multiply(quantity, toFraction(String(size.value))!)
    : null;
}

export function cuttingPhrases(
  piece: Sized,
  quantity: Fraction,
  portion: Sized,
  made: Fraction,
): {
  // What each portion takes, and what was trimmed.
  sentences: string[];
  // The portions weigh more than the piece.
  heavier: boolean;
  // Only the weight of one portion is missing to say what was trimmed.
  weighPortion: boolean;
} {
  const sentences: string[] = [];
  if (portion.baseUnit === "un")
    sentences.push(eachPhrase(quantity, piece.baseUnit, made));
  const whole = weightOf(quantity, piece);
  const clean = weightOf(made, portion);
  if (!whole || !clean)
    return {
      sentences,
      heavier: false,
      weighPortion: whole !== null && portion.baseUnit === "un",
    };
  const trimmed = add(whole, { top: -clean.top, bottom: clean.bottom });
  if (compare(trimmed, ZERO) < 0)
    return { sentences, heavier: true, weighPortion: false };
  sentences.push(trimmedPhrase(trimmed, whole));
  return { sentences, heavier: false, weighPortion: false };
}

function eachPhrase(quantity: Fraction, unit: BaseUnit, made: Fraction) {
  const each = divide(quantity, made);
  if (unit !== "un") return `Cada porção leva ${tidy(each, unit)} de peça.`;
  if (compare(each, ONE) > 0)
    return `Cada porção leva ${formatNumber(round(each, 1))} peças.`;
  const from = round(divide(made, quantity), 1);
  return `De cada peça ${compare(from, TWO) < 0 ? "sai" : "saem"} ${formatNumber(from)} ${compare(from, ONE) === 0 ? "porção" : "porções"}.`;
}

function trimmedPhrase(trimmed: Fraction, whole: Fraction) {
  if (compare(trimmed, ZERO) === 0) return "Nada ficou na limpeza.";
  // The number people read: 1,5 kg "ficou", 2 kg and 500 g "ficaram".
  const read =
    compare(trimmed, THOUSAND) < 0 ? trimmed : divide(trimmed, THOUSAND);
  const percent = round(multiply(divide(trimmed, whole), HUNDRED), 1);
  return `De ${tidy(whole, "g")}, ${tidy(trimmed, "g")} ${compare(read, TWO) < 0 ? "ficou" : "ficaram"} na limpeza (${formatNumber(percent)}%).`;
}

// ---------------------------------------------------------------------------
// The card on the screen of the preparation
// ---------------------------------------------------------------------------

// The question that corrects a line. The piece is asked with the yield.
export const lineStep = (line: Pick<RecipeLine, "itemId" | "isPiece">) =>
  `${line.isPiece ? "peca" : "quanto"}-${line.itemId}`;

// Opened from the preparation: the answer goes back to it, not to the list.
export const FROM_ITEM = "&de=insumo";

export type CardInput = {
  readonly item: LinkedItem;
  // Of the item and of every preparation inside it.
  readonly recipes: ReadonlyMap<string, RecipeContent>;
  readonly items: ReadonlyMap<string, LinkedItem>;
  readonly purchases: CostData["purchases"];
  // Bought, but with no size in the invoice: what is missing, by item.
  readonly unmeasured: ReadonlyMap<
    string,
    { readonly sentence: string; readonly step: string } | null
  >;
  // "/empresa/…"
  readonly base: string;
};

// null: nobody said what goes in it.
export function recipeCard(input: CardInput): RecipeCard | null {
  const { item, recipes, items } = input;
  const recipe = recipes.get(item.id);
  if (!recipe || recipe.lines.length === 0) return null;
  const data: CostData = {
    items,
    purchases: input.purchases,
    recipes: new Map(
      [...recipes].map(([id, one]) => [
        id,
        toRecipe(one, items.get(id)?.packages ?? []),
      ]),
    ),
  };
  // Before the loss of the preparation itself: what is thrown away once it is
  // ready belongs to the recipe that uses it.
  const cost = unitCost(item.id, data, "last");
  const whole = batchCost(item.id, data, "last");
  const makes = yieldPhrase(recipe, item);
  const cut = cuttingOf(recipe, input);

  return {
    cost: cost.value && costPhrase(cost.value, item.baseUnit),
    status: cost.status,
    estimated:
      cost.status === "simulated" ? whyEstimated(recipe, input, data) : null,
    whole: whole.value
      ? `A receita inteira custa ${formatMoney(whole.value)}${makes ? ` e rende ${makes}` : ""}.`
      : makes && `A receita inteira rende ${makes}.`,
    missing: cost.value ? [] : missingOf(recipe, input, data),
    lines: recipe.lines.map((line) => {
      const { name, archived } = items.get(line.itemId)!;
      const { value } = lineCost(line, data);
      return {
        itemId: line.itemId,
        name,
        quantity: quantityPhrase(line.quantity, line.baseUnit),
        cost: value && formatMoney(value),
        archived,
        step: lineStep(line),
      };
    }),
    cutting: cut?.sentences ?? [],
    weighPortion: cut?.weighPortion ?? false,
  };
}

const lineCost = (line: RecipeLine, data: CostData) =>
  multiplyAmounts(
    line.quantity,
    line.beforeCleaning
      ? unitCost(line.itemId, data, "last")
      : costInRecipe(line.itemId, data),
  );

function cuttingOf(recipe: RecipeContent, { item, items }: CardInput) {
  const piece = recipe.lines.find((one) => one.isPiece);
  const quantity = piece?.quantity.value ?? null;
  const made = recipe.yieldPackageId === null ? recipe.yield.value : null;
  return piece && quantity !== null && made !== null
    ? cuttingPhrases(
        items.get(piece.itemId)!,
        toFraction(quantity)!,
        item,
        toFraction(made)!,
      )
    : null;
}

// Why there is no cost: one sentence for each answer that is missing, and
// where it is given.
function missingOf(
  recipe: RecipeContent,
  { item, items, purchases, unmeasured, base }: CardInput,
  data: CostData,
): RecipeCard["missing"] {
  const missing: { sentence: string; href: string }[] = [];
  const ask = (sentence: string, href: string) =>
    missing.push({ sentence, href });
  const pathOf = (id: string) => `${base}/insumos/${id}`;
  const own = `${pathOf(item.id)}/receita`;
  const unpaid: string[] = [];

  for (const line of recipe.lines) {
    const { id, name, kind, loss } = items.get(line.itemId)!;
    if (line.quantity.value === null)
      ask(
        `Falta dizer quanto vai de ${quoted(name)}.`,
        `${own}?passo=${lineStep(line)}${FROM_ITEM}`,
      );
    if (unitCost(id, data, "last").value === null) {
      if (kind === "prepared")
        ask(
          `${quoted(name)} ainda não tem custo. Veja o que falta nele.`,
          pathOf(id),
        );
      else if (!purchases.get(id)?.length) unpaid.push(quoted(name));
      else {
        const gap = unmeasured.get(id);
        ask(
          `${quoted(name)} tem nota, mas falta a medida. ${gap?.sentence ?? "Veja o que falta nele."}`,
          gap ? `${pathOf(id)}?passo=${gap.step}` : pathOf(id),
        );
      }
    }
    if (!line.beforeCleaning && loss.value === null)
      ask(
        `Falta saber quanto de ${quoted(name)} vai para o lixo${kind === "prepared" ? " depois de pronto" : ""}.`,
        `${pathOf(id)}?passo=perda`,
      );
  }
  if (unpaid.length > 0)
    ask(
      unpaid.length === 1
        ? `Falta o preço de 1 ingrediente: ${unpaid[0]}. Ele aparece quando você lançar a nota.`
        : `Falta o preço de ${unpaid.length} ingredientes: ${listOf(unpaid)}. Eles aparecem quando você lançar as notas.`,
      `${base}/compras/lancar`,
    );

  const askYield = `${own}?passo=rende${FROM_ITEM}`;
  if (recipe.yield.value === null)
    ask(
      "Falta dizer quanto rende. Sem isso não dá para saber o custo.",
      askYield,
    );
  else if (recipe.yieldPackageId !== null) {
    const gap = missingInside(item, recipe.yieldPackageId, "prepared");
    const empty = item.packages.find(({ id }) => id === gap?.packageId);
    if (gap)
      ask(
        gap.sentence,
        // One that was taken out has no question of its own any more.
        empty?.archived
          ? askYield
          : `${pathOf(item.id)}?passo=quanto-${gap.packageId}`,
      );
  }
  return missing;
}

// "Estimado: o tamanho de 1 concha e a perda de “Cebola” são chutes."
function whyEstimated(
  recipe: RecipeContent,
  { item, items }: CardInput,
  data: CostData,
): string {
  const guesses: string[] = [];
  const costs: string[] = [];
  if (recipe.yield.status === "simulated") guesses.push("quanto rende");
  const inside = item.packages.find(({ id }) => id === recipe.yieldPackageId);
  if (inside && packageSize(inside.id, item.packages).status === "simulated")
    guesses.push(`o tamanho de 1 ${oneOf(inside.name)}`);
  for (const line of recipe.lines) {
    const { id, name, loss } = items.get(line.itemId)!;
    if (line.quantity.status === "simulated")
      guesses.push(`a quantidade de ${quoted(name)}`);
    if (!line.beforeCleaning && loss.status === "simulated")
      guesses.push(`a perda de ${quoted(name)}`);
    if (unitCost(id, data, "last").status === "simulated")
      costs.push(quoted(name));
  }
  const reasons = [
    guesses.length > 0 &&
      `${listOf(guesses)} ${guesses.length === 1 ? "é um chute" : "são chutes"}`,
    costs.length > 0 && `o custo de ${listOf(costs)} é estimado`,
  ].filter((one) => typeof one === "string");
  return `Estimado: ${reasons.join(", e ")}.`;
}

// ---------------------------------------------------------------------------
// Messages
// ---------------------------------------------------------------------------

// `names`: from the ingredient down to the preparation it was going into.
export function loopPhrase(names: readonly string[]): string {
  const [first, ...rest] = names.map(quoted);
  return `${first} já leva ${rest.join(", que leva ")}. Um não pode ir dentro do outro.`;
}
