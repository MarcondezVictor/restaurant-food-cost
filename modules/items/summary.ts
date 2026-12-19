// The questions and sentences of the items screens, in kitchen language.
// Pure: only relative imports, so `node --test` loads it.
import { multiply, toFraction } from "./fraction.ts";
import type { Fraction } from "./fraction.ts";
import {
  countOf,
  formatAmount,
  formatNumber,
  manyOf,
  nounOf,
  oneOf,
} from "./text.ts";
import type { BaseUnit, ItemKind } from "./types.ts";
import { toNewItem, type Answers, type NewItem, type Step } from "./wizard.ts";

export const KIND_LABELS: Record<ItemKind, string> = {
  purchased: "Comprado",
  prepared: "Feito na casa",
};

export const RECIPE_LABELS: Record<BaseUnit, string> = {
  g: "Por peso (g ou kg)",
  ml: "Por volume (ml ou L)",
  un: "Por unidade",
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
function quantityPhrase(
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
    case "receita":
      return "Como ele vai na receita?";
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

function lowerFirst(text: string): string {
  return text[0].toLowerCase() + text.slice(1);
}

// "1 caixa = 12 bandejas = 360 unidades." An unknown number breaks the
// chain, and what is missing is said after it.
export function packageSentences(item: NewItem): string[] {
  const known: string[] = [];
  const unknown: string[] = [];
  let chain: string[] = [];
  let total: Fraction | null = null;

  function closeChain() {
    if (chain.length > 0) known.push(`${chain.join(" = ")}.`);
    chain = [];
    total = null;
  }

  item.packages.forEach((one, i) => {
    const inner = item.packages.at(i + 1)?.name ?? null;
    const quantity =
      one.quantity.value === null ? null : toFraction(one.quantity.value);
    if (!quantity) {
      closeChain();
      const phrase = quantityPhrase(one.name, inner, item.baseUnit, item.kind);
      unknown.push(
        `Falta saber${inner && !nounOf(inner) ? ":" : ""} ${lowerFirst(phrase)}.`,
      );
      return;
    }
    if (chain.length === 0) chain = [`1 ${oneOf(one.name)}`];
    total = total ? multiply(total, quantity) : quantity;
    chain.push(
      inner === null
        ? formatAmount(total, item.baseUnit)
        : countOf(total, inner),
    );
  });
  closeChain();
  return [...known, ...unknown];
}

function countedIn(
  item: Pick<NewItem, "packages" | "countLevel">,
): string | null {
  return item.countLevel === null ? null : item.packages[item.countLevel].name;
}

// What the app knows about an item, one sentence each.
export function itemSentences(item: NewItem): string[] {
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
  return sentences;
}

// What the list marks as missing. The size of one unit is optional, so it
// never marks an item.
export function missingOf(item: Pick<NewItem, "loss" | "packages">): string[] {
  const missing = item.packages
    .filter((one) => one.quantity.status === "missing")
    .map((one) => `quanto vem em 1 ${oneOf(one.name)}`);
  if (item.loss.status === "missing") missing.push("a perda");
  return missing;
}

// "a perda", "a e b", "a, b e c".
export function joinWords(words: readonly string[]): string {
  return words.length < 2
    ? words.join("")
    : `${words.slice(0, -1).join(", ")} e ${words.at(-1)}`;
}

// The line under the name in the list.
export function itemLine(
  item: Pick<NewItem, "kind" | "baseUnit" | "packages" | "countLevel">,
): string {
  const counted = countedIn(item);
  return `${KIND_LABELS[item.kind]} · conta em ${counted ? oneOf(counted) : BASE_ONE[item.baseUnit]}`;
}

// ---------------------------------------------------------------------------
// "Corrigir": every answer in a line
// ---------------------------------------------------------------------------

// The option, and how "Corrigir" shows it.
export const LOSS_UNKNOWN = "Sim, mas não sei quanto";

export type AnswerLine = { step: Step; question: string; answer: string };

export function answerLines(a: Answers): AnswerLine[] {
  const built = toNewItem(a);
  if (!built.ok) return [];
  const item = built.value;
  const lines: AnswerLine[] = [];
  const push = (step: Step, answer: string, guess = false) =>
    lines.push({
      step,
      question: questionOf(a, step),
      answer: guess ? `${answer} (chute)` : answer,
    });

  push("nome", `${item.name} · ${KIND_LABELS[item.kind]}`);
  push("receita", RECIPE_LABELS[item.baseUnit]);
  if (item.unitSize)
    push(
      "peso",
      item.unitSize.value && item.unitSize.unit
        ? formatAmount(toFraction(item.unitSize.value)!, item.unitSize.unit)
        : "Não sei",
      item.unitSize.status === "simulated",
    );
  push("chegada", item.packages.at(0)?.name ?? LOOSE_LABELS[item.kind]);
  item.packages.forEach(({ quantity }, i) => {
    const inner = item.packages.at(i + 1)?.name ?? null;
    const value = quantity.value === null ? null : toFraction(quantity.value);
    push(`dentro-${i}`, inner ?? PRODUCT_ITSELF);
    push(
      `quanto-${i}`,
      !value
        ? "Não sei"
        : inner === null
          ? formatAmount(value, item.baseUnit)
          : countOf(value, inner),
      quantity.status === "simulated",
    );
  });
  if (a.packaged)
    push("contagem", countedIn(item) ?? BASE_OPTIONS[item.baseUnit]);
  push(
    "perda",
    item.loss.value === null
      ? LOSS_UNKNOWN
      : a.loss?.how === "none"
        ? "Não, usa tudo"
        : `${formatNumber(toFraction(item.loss.value)!)}%`,
    item.loss.status === "simulated",
  );
  return lines;
}
