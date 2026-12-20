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
  nounOf,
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
  purchased: "Comprado",
  prepared: "Feito na casa",
};

// With examples: "Comida" alone may sound like a ready dish.
export const GROUPS: Record<ItemGroup, { label: string; line: string }> = {
  food: { label: "Comida", line: "carne, arroz, tempero" },
  beverage: { label: "Bebida", line: "refrigerante, cerveja, suco" },
  other: { label: "Outra coisa", line: "limpeza, descartável" },
};
const GROUP_SENTENCES: Record<ItemGroup, string> = {
  food: "É comida.",
  beverage: "É bebida.",
  other: "Não é comida nem bebida.",
};

export const groupAnswer = (group: ItemGroup | null): string =>
  group === null ? "Ninguém respondeu ainda" : GROUPS[group].label;

export const RECIPE_LABELS: Record<BaseUnit, string> = {
  g: "Por peso (g ou kg)",
  ml: "Por volume (ml ou L)",
  un: "Por unidade",
};

// How it is used, when it does not go in a recipe.
export const RESALE = {
  label: "Vendo do jeito que chega",
  line: "lata, garrafa",
};

// The answer "no package" to how it arrives, or how it is kept.
export const LOOSE_LABELS: Record<ItemKind, string> = {
  purchased: "Solto, sem embalagem",
  prepared: "Sem pote nem embalagem",
};

export const PRODUCT_ITSELF = "O produto direto";

// The base unit as an option of the counting question, and in a sentence.
export const BASE_OPTIONS: Record<BaseUnit, string> = {
  g: "Quilo (kg)",
  ml: "Litro (L)",
  un: "Unidade",
};
const BASE_MANY: Record<BaseUnit, string> = {
  g: "quilos (kg)",
  ml: "litros (L)",
  un: "unidades",
};
const BASE_ONE: Record<BaseUnit, string> = {
  g: "quilo",
  ml: "litro",
  un: "unidade",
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
    kind === "purchased" ? ["vêm", "vem"] : ["cabem", "cabe"];
  if (inner === null)
    return baseUnit === "un"
      ? `Quantas unidades ${many} em ${one}`
      : `Quanto ${single} em ${one}`;
  const noun = nounOf(inner);
  return noun
    ? `${noun.many} ${noun.plural} ${many} em ${one}`
    : `Dentro de ${one}, qual a quantidade de “${inner}”`;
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
        sentence: `Falta saber${inner && !nounOf(inner.name) ? ":" : ""} ${lowerFirst(phrase)}.`,
        packageId: one.id,
      };
    }
    id = one.ofPackageId;
  }
  return null;
}

// Where to find the number. `saved`: the item cannot go back to "Solto".
export function quantityHint(
  kind: ItemKind,
  unit: MeasureUnit,
  saved = false,
): string {
  if (unit === "un") return "Olhe na embalagem ou conte.";
  if (kind === "prepared") return "Pese ou meça um cheio.";
  return saved
    ? "Olhe na embalagem ou pese."
    : "Olhe na embalagem. Se muda toda vez, volte e escolha Solto.";
}

// The package a "dentro-0" or "quanto-0" step is about.
export function levelOf(step: Step): number {
  return Number(step.split("-")[1]);
}

export function questionOf(a: Answers, step: Step): string {
  const bought = a.kind === "purchased";
  const at = levelOf(step);
  if (step.startsWith("dentro-"))
    return `O que ${bought ? "vem" : "vai"} dentro de 1 ${oneOf(a.levels[at].name)}?`;
  if (step.startsWith("quanto-"))
    return `${quantityPhrase(
      a.levels[at].name,
      a.levels.at(at + 1)?.name ?? null,
      a.baseUnit ?? "un",
      a.kind,
    )}?`;
  switch (step) {
    case "nome":
      return "Que insumo é esse?";
    case "grupo":
      return "É comida ou bebida?";
    case "receita":
      return "Como você usa?";
    case "peso":
      return "Quanto pesa uma unidade?";
    case "chegada":
      return bought ? "Como ele chega?" : "Como você guarda?";
    case "contagem":
      return "Na contagem do estoque, você conta em quê?";
    case "perda":
      return bought
        ? "Antes de usar, vai alguma parte para o lixo?"
        : "Depois de pronto, vai alguma parte para o lixo?";
    case "perda-porcentagem":
      return "De cada 100, quanto vai para o lixo?";
    case "perda-pesar":
      return bought
        ? "Pese antes e depois de limpar."
        : "Pese tudo e depois só o que deu para usar.";
    default:
      return `Confira: ${a.name}`;
  }
}

// ---------------------------------------------------------------------------
// The check and the list
// ---------------------------------------------------------------------------

// "1 caixa = 12 bandejas = 360 unidades.", one sentence for each package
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
        unknown.add(
          `Falta saber${inner && !nounOf(inner) ? ":" : ""} ${lowerFirst(phrase)}.`,
        );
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
    `Você conta em ${counted ? manyOf(counted) : BASE_MANY[item.baseUnit]}.`,
  );
  if (item.unitSize?.value && item.unitSize.unit) {
    const size = formatAmount(
      toFraction(item.unitSize.value)!,
      item.unitSize.unit,
    );
    const verb = item.unitSize.unit === "ml" ? "tem" : "pesa";
    sentences.push(`1 unidade ${verb} ${size}.`);
  }
  const loss = item.loss.value === null ? null : toFraction(item.loss.value);
  if (!loss) sentences.push("Falta saber quanto vai para o lixo.");
  else if (formatNumber(loss) === "0")
    sentences.push("Usa tudo, nada vai para o lixo.");
  else sentences.push(`${formatNumber(loss)}% vai para o lixo.`);
  sentences.push(
    item.group === null
      ? "Falta dizer se é comida ou bebida."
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
  const line = `conta em ${counted ? oneOf(counted) : BASE_ONE[item.baseUnit]}`;
  return item.kind === "purchased"
    ? `C${line.slice(1)}`
    : `${KIND_LABELS[item.kind]} · ${line}`;
}

// ---------------------------------------------------------------------------
// "Corrigir": every answer in a line
// ---------------------------------------------------------------------------

// The option, and how "Corrigir" shows it.
export const LOSS_UNKNOWN = "Sim, mas não sei quanto";

// One number, as the answer to its question.
export function sizeAnswer(size: NonNullable<NewItem["unitSize"]>): string {
  if (size.value === null || size.unit === null) return "Não sei";
  return withGuess(formatAmount(toFraction(size.value)!, size.unit), size);
}

export function quantityAnswer(
  one: NewItem["packages"][number],
  baseUnit: BaseUnit,
): string {
  if (one.quantity.value === null) return "Não sei";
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
    ? "Não, usa tudo"
    : withGuess(`${formatNumber(toFraction(loss.value)!)}%`, loss);
}

function withGuess(answer: string, { status }: StoredNumber): string {
  return status === "simulated" ? `${answer} (chute)` : answer;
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
