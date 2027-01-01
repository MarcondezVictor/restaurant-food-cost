// The questions and sentences of the items screens, in kitchen language.
// Pure: only relative imports, so `node --test` loads it.
import { multiply, toFraction } from "./fraction.ts";
import type { Fraction } from "./fraction.ts";
import {
  countOf,
  formatAmount,
  formatNumber,
  lowerFirst,
  manyOf,
  oneOf,
} from "./text.ts";
import type {
  BaseUnit,
  ItemGroup,
  ItemKind,
  LinkedItem,
  MeasureUnit,
} from "./types.ts";
import {
  toNewItem,
  type Answers,
  type NewItem,
  type Step,
  type StoredNumber,
} from "./wizard.ts";

export const KIND_LABELS: Record<ItemKind, string> = {
  purchased: "Bought",
  prepared: "Made in-house",
};

// With examples: "Food" alone may sound like a ready dish.
export const GROUPS: Record<ItemGroup, { label: string; line: string }> = {
  food: { label: "Food", line: "meat, rice, seasoning" },
  beverage: { label: "Beverage", line: "soda, beer, juice" },
  other: { label: "Something else", line: "cleaning, disposables" },
};
const GROUP_SENTENCES: Record<ItemGroup, string> = {
  food: "It is food.",
  beverage: "It is a beverage.",
  other: "Neither food nor beverage.",
};

export const groupAnswer = (group: ItemGroup | null): string =>
  group === null ? "Not answered yet" : GROUPS[group].label;

export const RECIPE_LABELS: Record<BaseUnit, string> = {
  g: "By weight (g or kg)",
  ml: "By volume (ml or L)",
  un: "By the unit",
};

// How it is used, when it does not go in a recipe.
export const RESALE = {
  label: "I sell it as it arrives",
  line: "can, bottle",
};

// The answer "no package" to how it arrives, or how it is kept.
export const LOOSE_LABELS: Record<ItemKind, string> = {
  purchased: "Loose, no package",
  prepared: "No tub or package",
};

export const PRODUCT_ITSELF = "The product itself";

// The base unit as an option of the counting question, and in a sentence.
export const BASE_OPTIONS: Record<BaseUnit, string> = {
  g: "Kilo (kg)",
  ml: "Litre (L)",
  un: "Unit",
};
const BASE_MANY: Record<BaseUnit, string> = {
  g: "kilos (kg)",
  ml: "litres (L)",
  un: "units",
};
const BASE_ONE: Record<BaseUnit, string> = {
  g: "kilo",
  ml: "litre",
  un: "unit",
};

// ---------------------------------------------------------------------------
// Questions
// ---------------------------------------------------------------------------

// How much fits in a package, without the question mark: it is also what is
// said when the answer is unknown. `inner` is null when the product itself
// is inside.
export function quantityPhrase(
  outer: string,
  inner: string | null,
  baseUnit: BaseUnit,
  kind: ItemKind,
): string {
  const one = `1 ${oneOf(outer)}`;
  const [many, single] =
    kind === "purchased" ? ["come", "comes"] : ["fit", "fits"];
  if (inner === null)
    return baseUnit === "un"
      ? `How many units ${many} in ${one}`
      : `How much ${single} in ${one}`;
  return `How many ${manyOf(inner)} ${many} in ${one}`;
}

// The first package with no answer on the way down to the base unit, and the
// question that answers it. null: the size is known, or the package is gone.
export function missingInside(
  item: Pick<LinkedItem, "packages" | "baseUnit">,
  packageId: string,
  kind: ItemKind,
): { sentence: string; packageId: string } | null {
  let id: string | null = packageId;
  while (id !== null) {
    const one = item.packages.find((other) => other.id === id);
    if (!one) return null;
    if (one.quantity.value === null) {
      const inner = item.packages.find((other) => other.id === one.ofPackageId);
      const phrase = quantityPhrase(
        one.name,
        inner?.name ?? null,
        item.baseUnit,
        kind,
      );
      return {
        sentence: `Missing: ${lowerFirst(phrase)}.`,
        packageId: one.id,
      };
    }
    id = one.ofPackageId;
  }
  return null;
}

// Where to find the number. `saved`: the item cannot go back to "Loose".
export function quantityHint(
  kind: ItemKind,
  unit: MeasureUnit,
  saved = false,
): string {
  if (unit === "un") return "Check the package or count.";
  if (kind === "prepared") return "Weigh or measure a full one.";
  return saved
    ? "Check the package or weigh it."
    : "Check the package. If it changes every time, go back and pick Loose.";
}

// The package a "dentro-0" or "quanto-0" step is about (the step ids are in
// the address, so they stay as they are).
export function levelOf(step: Step): number {
  return Number(step.split("-")[1]);
}

export function questionOf(a: Answers, step: Step): string {
  const bought = a.kind === "purchased";
  const at = levelOf(step);
  if (step.startsWith("dentro-"))
    return `What ${bought ? "comes" : "goes"} inside 1 ${oneOf(a.levels[at].name)}?`;
  if (step.startsWith("quanto-"))
    return `${quantityPhrase(
      a.levels[at].name,
      a.levels.at(at + 1)?.name ?? null,
      a.baseUnit ?? "un",
      a.kind,
    )}?`;
  switch (step) {
    case "nome":
      return "What ingredient is it?";
    case "grupo":
      return "Is it food or beverage?";
    case "receita":
      return "How do you use it?";
    case "peso":
      return "How much does 1 unit weigh?";
    case "chegada":
      return bought ? "How does it arrive?" : "How do you keep it?";
    case "contagem":
      return "In the stock count, what do you count it in?";
    case "perda":
      return bought
        ? "Before use, is any part thrown away?"
        : "Once ready, is any part thrown away?";
    case "perda-porcentagem":
      return "Out of 100, how much is thrown away?";
    case "perda-pesar":
      return bought
        ? "Weigh it before and after cleaning."
        : "Weigh it all, then only what could be used.";
    default:
      return `Check: ${a.name}`;
  }
}

// ---------------------------------------------------------------------------
// The check and the list
// ---------------------------------------------------------------------------

// "1 box = 12 trays = 360 units.", one sentence for each package
// that is not inside another. An unknown number breaks the chain, and what
// is missing is said after it.
export function packageSentences(
  item: Pick<NewItem, "packages" | "baseUnit" | "kind">,
): string[] {
  // Sets: two packages may hold the same one.
  const known = new Set<string>();
  const unknown = new Set<string>();
  const held = new Set(item.packages.map((one) => one.inner));

  for (const outer of item.packages.filter((one) => !held.has(one.name))) {
    let chain: string[] = [];
    let total: Fraction | null = null;
    const closeChain = () => {
      if (chain.length > 0) known.add(`${chain.join(" = ")}.`);
      chain = [];
      total = null;
    };
    let one: NewItem["packages"][number] | undefined = outer;
    while (one) {
      const { name, inner, quantity }: NewItem["packages"][number] = one;
      const value = quantity.value === null ? null : toFraction(quantity.value);
      if (value) {
        if (chain.length === 0) chain = [`1 ${oneOf(name)}`];
        total = total ? multiply(total, value) : value;
        chain.push(
          inner === null
            ? formatAmount(total, item.baseUnit)
            : countOf(total, inner),
        );
      } else {
        closeChain();
        const phrase = quantityPhrase(name, inner, item.baseUnit, item.kind);
        unknown.add(`Missing: ${lowerFirst(phrase)}.`);
      }
      one = item.packages.find((other) => other.name === inner);
    }
    closeChain();
  }
  return [...known, ...unknown];
}

function countedIn(
  item: Pick<NewItem, "packages" | "countLevel">,
): string | null {
  return item.countLevel === null ? null : item.packages[item.countLevel].name;
}

// What the app knows about an item, one sentence each.
export function itemSentences(
  item: Omit<NewItem, "group"> & { group: ItemGroup | null },
): string[] {
  const sentences = packageSentences(item);
  const counted = countedIn(item);
  sentences.push(
    `You count it in ${counted ? manyOf(counted) : BASE_MANY[item.baseUnit]}.`,
  );
  if (item.unitSize?.value && item.unitSize.unit) {
    const size = formatAmount(
      toFraction(item.unitSize.value)!,
      item.unitSize.unit,
    );
    const verb = item.unitSize.unit === "ml" ? "holds" : "weighs";
    sentences.push(`1 unit ${verb} ${size}.`);
  }
  const loss = item.loss.value === null ? null : toFraction(item.loss.value);
  if (!loss) sentences.push("Missing: how much is thrown away.");
  else if (formatNumber(loss) === "0")
    sentences.push("All of it is used, nothing is thrown away.");
  else sentences.push(`${formatNumber(loss)}% is thrown away.`);
  sentences.push(
    item.group === null
      ? "Missing: food or beverage."
      : GROUP_SENTENCES[item.group],
  );
  return sentences;
}

// The line under the name in the list. Most items are bought, so only the
// ones made in the house say where they come from.
export function itemLine(
  item: Pick<NewItem, "kind" | "baseUnit" | "packages" | "countLevel">,
): string {
  const counted = countedIn(item);
  const line = `counted by ${counted ? oneOf(counted) : BASE_ONE[item.baseUnit]}`;
  return item.kind === "purchased"
    ? `C${line.slice(1)}`
    : `${KIND_LABELS[item.kind]} · ${line}`;
}

// ---------------------------------------------------------------------------
// "Correct": every answer in a line
// ---------------------------------------------------------------------------

// The option, and how "Correct" shows it.
export const LOSS_UNKNOWN = "Yes, but not sure how much";

// The answer, and the button, when a number is not known.
export const NOT_SURE = "Not sure";

// One number, as the answer to its question.
export function sizeAnswer(size: NonNullable<NewItem["unitSize"]>): string {
  if (size.value === null || size.unit === null) return NOT_SURE;
  return withGuess(formatAmount(toFraction(size.value)!, size.unit), size);
}

export function quantityAnswer(
  one: NewItem["packages"][number],
  baseUnit: BaseUnit,
): string {
  if (one.quantity.value === null) return NOT_SURE;
  const value = toFraction(one.quantity.value)!;
  return withGuess(
    one.inner === null
      ? formatAmount(value, baseUnit)
      : countOf(value, one.inner),
    one.quantity,
  );
}

export function lossAnswer(loss: NewItem["loss"], none: boolean): string {
  if (loss.value === null) return LOSS_UNKNOWN;
  return none
    ? "No, all of it is used"
    : withGuess(`${formatNumber(toFraction(loss.value)!)}%`, loss);
}

function withGuess(answer: string, { status }: StoredNumber): string {
  return status === "simulated" ? `${answer} (guess)` : answer;
}

// How it is counted, as an option of the question.
export function countAnswer(
  item: Pick<NewItem, "packages" | "countLevel" | "baseUnit">,
): string {
  return countedIn(item) ?? BASE_OPTIONS[item.baseUnit];
}

export type AnswerLine = { step: Step; question: string; answer: string };

export function answerLines(a: Answers): AnswerLine[] {
  const built = toNewItem(a);
  if (!built.ok) return [];
  const item = built.value;
  const lines: AnswerLine[] = [];
  const push = (step: Step, answer: string) =>
    lines.push({ step, question: questionOf(a, step), answer });

  push("nome", `${item.name} · ${KIND_LABELS[item.kind]}`);
  push("grupo", groupAnswer(item.group));
  push("receita", a.resale ? RESALE.label : RECIPE_LABELS[item.baseUnit]);
  if (item.unitSize && !a.resale) push("peso", sizeAnswer(item.unitSize));
  push("chegada", item.packages.at(0)?.name ?? LOOSE_LABELS[item.kind]);
  item.packages.forEach((one, i) => {
    push(`dentro-${i}`, one.inner ?? PRODUCT_ITSELF);
    push(`quanto-${i}`, quantityAnswer(one, item.baseUnit));
  });
  if (a.packaged) push("contagem", countAnswer(item));
  if (!a.resale) push("perda", lossAnswer(item.loss, a.loss?.how === "none"));
  return lines;
}
