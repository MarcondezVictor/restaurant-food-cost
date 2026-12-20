// Labels and sentences of the invoice screens, in kitchen language. Pure: only
// relative imports, so `node --test` loads it.
import {
  add,
  compare,
  divide,
  multiply,
  toDecimal,
  toFraction,
} from "../items/fraction.ts";
import type { Fraction } from "../items/fraction.ts";
import { MEASURES, packageSize } from "../items/rules.ts";
import { quantityPhrase } from "../items/summary.ts";
import {
  countOf,
  formatAmount,
  formatNumber,
  lowerFirst,
  manyOf,
  nounOf,
  oneOf,
} from "../items/text.ts";
import type { BaseUnit, LinkedItem } from "../items/types.ts";
import { missingSize } from "../suppliers/rules.ts";
import type { Product } from "../suppliers/types.ts";
import { measureOne, minus, netTotal, ZERO } from "./rules.ts";
import type {
  Draft,
  DraftLine,
  ExtraKind,
  History,
  InvoiceProduct,
  LastPrice,
  OtherInvoice,
  Pointed,
  PriceQuestion,
  ProductHistory,
  QuantityQuestion,
  Review,
  SavedLine,
} from "./types.ts";

// ---------------------------------------------------------------------------
// Money, dates and prices
// ---------------------------------------------------------------------------

const read = (value: string | Fraction) =>
  typeof value === "string" ? toFraction(value)! : value;
const positive = (value: Fraction) =>
  compare(value, ZERO) < 0 ? minus(ZERO, value) : value;

// "R$ 1.038,00", with a space that does not break the line.
export function formatMoney(value: string | Fraction): string {
  const [whole, cents] = toDecimal(read(value), 2).split(".");
  return `R$\u00a0${whole.replace(/\B(?=(\d{3})+$)/g, ".")},${cents}`;
}

// In a field, to be corrected: "1038,00".
export const typedMoney = (decimal: string) => decimal.replace(".", ",");

// A price is never shown as zero when it is not.
function formatPrice(value: Fraction): string {
  return compare(value, ZERO) > 0 && toDecimal(value, 2) === "0.00"
    ? "menos de R$\u00a00,01"
    : formatMoney(value);
}

// "15/12", with the year when it is not the one of `today`.
export function formatDay(day: string, today: string): string {
  const [year, month, date] = day.split("-");
  return year === today.slice(0, 4)
    ? `${date}/${month}`
    : `${date}/${month}/${year}`;
}

export const fullDay = (day: string) => day.split("-").reverse().join("/");

const THOUSAND = MEASURES.kg.factor;
const LARGE: Record<BaseUnit, { per: string; times: Fraction }> = {
  g: { per: "quilo", times: THOUSAND },
  ml: { per: "litro", times: THOUSAND },
  un: { per: "unidade", times: MEASURES.un.factor },
};

// A cost per base unit, as people say it: "R$ 36,00 por quilo".
export function costPhrase(cost: Fraction, unit: BaseUnit): string {
  const { per, times } = LARGE[unit];
  return `${formatPrice(multiply(cost, times))} por ${per}`;
}

// The price of one package, or of a kilo, a litre or a unit: "R$ 288,00 cada
// caixa".
export function pricePhrase(product: InvoiceProduct, price: Fraction): string {
  return `${priceOf(product, price)} cada ${
    product.packageName === null
      ? LARGE[product.looseUnit!].per
      : oneOf(product.packageName)
  }`;
}

function priceOf({ looseUnit }: InvoiceProduct, price: Fraction): string {
  return formatPrice(
    looseUnit ? multiply(price, LARGE[looseUnit].times) : price,
  );
}

// ---------------------------------------------------------------------------
// Products and lines
// ---------------------------------------------------------------------------

export function toInvoiceProduct(
  product: Product,
  item: LinkedItem,
): InvoiceProduct {
  const { packageId, looseUnit } = product.way;
  const inside = item.packages.find(({ id }) => id === packageId);
  return {
    id: product.id,
    itemId: item.id,
    itemName: item.name,
    title: `${item.name}, ${
      packageId === null
        ? lowerFirst(product.wayLabel)
        : inside && nounOf(inside.name)
          ? lowerFirst(product.wayLabel)
          : oneOf(product.wayLabel)
    }`,
    packageName: packageId === null ? null : product.wayLabel,
    looseUnit,
    baseUnit: item.baseUnit,
    size:
      packageId === null
        ? measureOne(looseUnit, item)
        : packageSize(packageId, item.packages),
    missing: missingOf(item, product),
    mark: product.mark,
    archived: product.archived,
  };
}

// The first answer missing on the way down to the base unit.
function missingOf(
  item: LinkedItem,
  { way }: Product,
): InvoiceProduct["missing"] {
  if (way.packageId === null) {
    const sentence = missingSize(item, way.looseUnit);
    return sentence ? { sentence: `${sentence}.`, step: "peso" } : null;
  }
  let id: string | null = way.packageId;
  while (id !== null) {
    const one = item.packages.find((other) => other.id === id);
    if (!one) return null;
    if (one.quantity.value === null) {
      const inner = item.packages.find((other) => other.id === one.ofPackageId);
      const phrase = quantityPhrase(
        one.name,
        inner?.name ?? null,
        item.baseUnit,
        "purchased",
      );
      return {
        sentence: `Falta saber${inner && !nounOf(inner.name) ? ":" : ""} ${lowerFirst(phrase)}.`,
        step: `quanto-${one.id}`,
      };
    }
    id = one.ofPackageId;
  }
  return null;
}

// "2 caixas", "1,5 kg".
export function quantityOf(
  product: Pick<InvoiceProduct, "packageName" | "looseUnit">,
  quantity: string | Fraction,
): string {
  return product.packageName === null
    ? formatAmount(read(quantity), product.looseUnit!)
    : countOf(read(quantity), product.packageName);
}

// "2 caixas · R$ 576,00", and for what is not an item only the value.
export function lineSummary(
  line: Pick<DraftLine, "quantity" | "value" | "discount">,
  product: InvoiceProduct | undefined,
): string {
  const net = netTotal(line);
  const money = compare(net, ZERO) === 0 ? "de graça" : formatMoney(net);
  return product && line.quantity !== null
    ? `${quantityOf(product, line.quantity)} · ${money}`
    : `Não é insumo · ${money}`;
}

export const lineTitle = (
  line: Pick<DraftLine, "description">,
  product: InvoiceProduct | undefined,
) => product?.title ?? line.description ?? "Produto";

// The last time it was paid for: what a tap may repeat.
export function lastTime(
  product: InvoiceProduct,
  history: ProductHistory | undefined,
): string | null {
  const paid = history?.paid;
  return paid
    ? `Última vez: ${quantityOf(product, paid.quantity)} por ${formatMoney(paid.total)}.`
    : null;
}

export function quantityLabel({
  packageName,
  looseUnit,
}: InvoiceProduct): string {
  if (packageName === null)
    return { g: "Quanto pesou", ml: "Quantos litros", un: "Quantas unidades" }[
      looseUnit!
    ];
  const noun = nounOf(packageName);
  return noun
    ? `${noun.many} ${noun.plural}`
    : `Quantidade de ${manyOf(packageName)}`;
}

// "Entendi: R$ 288,00 cada caixa.", while the two numbers are typed.
export function understoodPrice(
  product: InvoiceProduct,
  quantity: string | null,
  net: Fraction | null,
): string {
  if (quantity === null || !net || compare(net, ZERO) === 0) return "";
  return `Entendi: ${pricePhrase(product, divide(net, read(quantity)))}.`;
}

export const linesCount = (count: number) =>
  count === 1 ? "1 linha" : `${count} linhas`;

// What the invoice has outside of its lines.
export function extrasOf(
  invoice: Pick<Draft, "freight" | "charges" | "discount">,
): { kind: ExtraKind; name: string; value: string }[] {
  return (
    [
      { kind: "freight", name: "frete", value: invoice.freight },
      {
        kind: "charges",
        name: "impostos e outras despesas",
        value: invoice.charges,
      },
      { kind: "discount", name: "desconto da nota", value: invoice.discount },
    ] as const
  ).filter(({ value }) => compare(read(value), ZERO) > 0);
}

export function listOf(names: readonly string[]): string {
  return names.length < 2
    ? names.join("")
    : `${names.slice(0, -1).join(", ")} e ${names.at(-1)}`;
}

// In a sentence: "frete e impostos", "o frete e os impostos", "do frete e dos
// impostos".
const EXTRAS = {
  freight: { name: "frete", the: "o frete", of: "do frete" },
  charges: { name: "impostos", the: "os impostos", of: "dos impostos" },
  discount: { name: "desconto", the: "o desconto", of: "do desconto" },
} as const satisfies Record<ExtraKind, unknown>;
const say = (kinds: readonly ExtraKind[], form: "name" | "the" | "of") =>
  listOf(kinds.map((one) => EXTRAS[one][form]));
const areMany = (kinds: readonly ExtraKind[]) =>
  kinds.length > 1 || kinds[0] === "charges";
const capital = (text: string) => text[0].toUpperCase() + text.slice(1);

// While the sum is wrong, the wrong number may be the freight itself.
const notShared = (kinds: readonly ExtraKind[], where: string) =>
  `A soma da nota não bate, então ${say(kinds, "the")} ainda não ${areMany(kinds) ? "entraram" : "entrou"} ${where}.`;

// On the price of the item: whether what the invoice has outside of its lines
// is in it. One sentence for the invoices that add up, and one for the others.
export function extrasNotes(purchases: LastPrice["purchases"]): string[] {
  const kindsOf = (addsUp: boolean) => {
    const found = purchases
      .filter((one) => one.addsUp === addsUp)
      .flatMap((one) => one.extras);
    return (Object.keys(EXTRAS) as ExtraKind[]).filter((one) =>
      found.includes(one),
    );
  };
  const shared = kindsOf(true);
  const left = kindsOf(false);
  return [
    ...(shared.length > 0
      ? [`Já com a parte ${say(shared, "of")} da nota.`]
      : []),
    ...(left.length > 0 ? [notShared(left, "neste preço")] : []),
  ];
}

export const DISCOUNT_TOO_LARGE =
  "O desconto é maior que a nota inteira. Confira o desconto.";

// On the saved invoice, under its lines: where its freight, taxes and discount
// went. null: it has none.
export function sharedPhrase(
  invoice: Parameters<typeof sumOf>[0] & { readonly total: string | null },
): string | null {
  const kinds = extrasOf(invoice).map(({ kind }) => kind);
  if (kinds.length === 0) return null;
  const sum = sumOf(invoice);
  if (compare(sum, ZERO) < 0) return DISCOUNT_TOO_LARGE;
  if (compare(sum, read(invoice.total!)) !== 0)
    return `${notShared(kinds, "nos preços")} Confira a nota.`;
  if (invoice.lines.every((one) => compare(netTotal(one), ZERO) === 0))
    return `Tudo veio de graça, então ${say(kinds, "the")} não ${areMany(kinds) ? "entraram" : "entrou"} em nenhum preço.`;
  return `${capital(say(kinds, "the"))} ${areMany(kinds) ? "foram divididos" : "foi dividido"} entre as linhas, pelo valor de cada uma.`;
}

// "Com frete e impostos: R$ 604,80 · R$ 302,40 cada caixa", under a line.
export function costLine(
  line: Pick<SavedLine, "cost" | "quantity">,
  invoice: Parameters<typeof extrasOf>[0],
  product: InvoiceProduct | undefined,
): string | null {
  if (line.cost === null) return null;
  const cost = read(line.cost);
  const each =
    product && line.quantity !== null
      ? ` · ${pricePhrase(product, divide(cost, read(line.quantity)))}`
      : "";
  const kinds = extrasOf(invoice).map(({ kind }) => kind);
  return `Com ${say(kinds, "name")}: ${formatMoney(cost)}${each}`;
}

// ---------------------------------------------------------------------------
// The sum
// ---------------------------------------------------------------------------

export function sumOf(
  invoice: Pick<Draft, "freight" | "charges" | "discount"> & {
    readonly lines: readonly Pick<DraftLine, "value" | "discount">[];
  },
): Fraction {
  return minus(
    [
      ...invoice.lines.map(netTotal),
      read(invoice.freight),
      read(invoice.charges),
    ].reduce(add, ZERO),
    read(invoice.discount),
  );
}

// "Faltam R$ 54,00.", or null when it matches. `difference`: the sum minus the
// total.
export function differencePhrase(difference: Fraction): string | null {
  const way = compare(difference, ZERO);
  if (way === 0) return null;
  const size = positive(difference);
  const isOne = toDecimal(size, 2) === "1.00";
  return `${way < 0 ? (isOne ? "Falta" : "Faltam") : isOne ? "Sobrou" : "Sobraram"} ${formatMoney(size)}.`;
}

export function pointedPhrase(
  pointed: Pointed,
  line: DraftLine,
  product: InvoiceProduct | undefined,
  history: History,
  today: string,
): string {
  const name = lineTitle(line, product);
  if (pointed.price && product) {
    const price = pricePhrases(pointed.price, product, history, today);
    return `${price.title} ${price.line} Confira essa linha.`;
  }
  switch (pointed.why) {
    case "extra":
      return `É o mesmo valor de “${name}”. Veio mesmo?`;
    default:
      return `“${name}” está com ${formatMoney(line.value)}. Não seria ${formatMoney(pointed.expected!)}?`;
  }
}

// ---------------------------------------------------------------------------
// The questions
// ---------------------------------------------------------------------------

export function pricePhrases(
  question: PriceQuestion,
  product: InvoiceProduct,
  history: History,
  today: string,
): { title: string; line: string } {
  const isUp = compare(question.change, ZERO) > 0;
  const percent = toDecimal(
    multiply(positive(question.change), toFraction("100")!),
    0,
  );
  const size = `${formatNumber(toFraction(percent)!)}%`;
  const day = formatDay(question.date, today);
  const name = `“${product.itemName}”`;
  if (question.per === "product")
    return {
      title: `O preço de ${name} ${isUp ? "subiu" : "caiu"} ${size}.`,
      line: `Era ${pricePhrase(product, question.before)} em ${day}, agora é ${priceOf(product, question.now)}.`,
    };
  const from = history.items.get(product.itemId)?.from;
  const { per, times } = LARGE[product.baseUnit];
  return {
    title: `O preço de ${name} está ${size} ${isUp ? "acima" : "abaixo"} ${from ? `de “${from}”` : "da última compra"}.`,
    line: `${from ? "Lá foi" : "Foi"} ${formatPrice(multiply(question.before, times))} por ${per} em ${day}, aqui é ${formatPrice(multiply(question.now, times))}.`,
  };
}

export function quantityPhrases(
  question: QuantityQuestion,
  product: InvoiceProduct,
): { title: string; line: string } {
  const more = compare(question.now, question.usual) > 0;
  return {
    title: `Veio ${more ? "mais" : "menos"} “${product.itemName}” que o normal.`,
    line: `O normal é ${quantityOf(product, question.usual)}, e aqui tem ${quantityOf(product, question.now)}.`,
  };
}

export const alreadyEntered = (other: OtherInvoice, today: string) =>
  `Essa nota já foi lançada em ${formatDay(other.date, today)}, ${formatMoney(other.total)}.`;

export const maybeSamePhrase = (
  other: OtherInvoice,
  supplierName: string,
  today: string,
) =>
  `Já tem uma nota de “${supplierName}” em ${formatDay(other.date, today)} com ${formatMoney(other.total)}. É a mesma?`;

export const savedMessage = (state: Review["state"], isNew: boolean) =>
  isNew
    ? state === "checked"
      ? "Nota salva."
      : "Nota salva para conferir."
    : state === "checked"
      ? "Nota corrigida."
      : "Nota corrigida. Ainda falta conferir.";

// What the database refused when an invoice was saved. The same code can be a
// repeated number or the id of a line that is already somewhere else: only the
// first one is about this paper.
export function isNumberTaken(
  error: { code?: string; message: string } | null,
): boolean {
  return (
    error?.code === "23505" &&
    error.message.includes("purchases_supplier_number_key")
  );
}

// "frete R$ 20,00 · desconto da nota R$ 5,00"
export const extrasLine = (
  invoice: Pick<Draft, "freight" | "charges" | "discount">,
): string =>
  extrasOf(invoice)
    .map(({ name, value }) => `${name} ${formatMoney(value)}`)
    .join(" · ");
