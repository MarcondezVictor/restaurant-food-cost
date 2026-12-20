// What the screens say about a recipe (modules/recipes/text.ts). Every number
// is invented (Restaurante X).
import assert from "node:assert/strict";
import test from "node:test";
import { toFraction } from "../modules/items/fraction.ts";
import {
  cuttingPhrases,
  loopPhrase,
  quantityPhrase,
  recipeCard,
  recipeGap,
  understoodYield,
  yieldChanged,
} from "../modules/recipes/text.ts";

const informed = (value) => ({ value, status: "informed" });
const simulated = (value) => ({ value, status: "simulated" });
const real = (value) => ({ value, status: "real" });
const missing = { value: null, status: "missing" };
// Money has a space that does not break the line.
const plain = (text) => text && text.replaceAll("\u00a0", " ");

const item = (id, name, more = {}) => ({
  id,
  name,
  kind: "purchased",
  archived: false,
  baseUnit: "g",
  loss: informed("0"),
  unitSizeUnit: null,
  unitSize: null,
  countPackageId: null,
  packages: [],
  ...more,
});
const pack = (id, name, quantity, more = {}) => ({
  id,
  name,
  quantity,
  ofPackageId: null,
  archived: false,
  ...more,
});
const line = (itemId, quantity, more = {}) => ({
  itemId,
  baseUnit: itemId === "milk" ? "ml" : "g",
  quantity,
  beforeCleaning: false,
  isPiece: false,
  ...more,
});
const bought = (quantity, netTotal) => [
  { date: "2026-03-10", quantity: real(quantity), netTotal: real(netTotal) },
];

const LADLE = pack("ladle", "Concha", real("60"));
const SAUCE = {
  yield: informed("7200"),
  yieldPackageId: null,
  baseUnit: "g",
  lines: [
    line("milk", informed("8000")),
    line("butter", informed("600")),
    line("flour", informed("600")),
  ],
};

// Case 2d of docs/unit-cases.md: the white sauce costs R$ 64.80.
function card(
  id,
  { recipes = {}, items = {}, purchases = {}, gaps = {} } = {},
) {
  const all = {
    milk: item("milk", "Leite", { baseUnit: "ml" }),
    butter: item("butter", "Manteiga"),
    flour: item("flour", "Farinha"),
    piece: item("piece", "Peça de carne", { loss: informed("20") }),
    onion: item("onion", "Cebola", { loss: missing }),
    sauce: item("sauce", "Molho branco", {
      kind: "prepared",
      packages: [LADLE],
    }),
    portion: item("portion", "Porção", { kind: "prepared", baseUnit: "un" }),
    ...items,
  };
  return recipeCard({
    item: all[id],
    recipes: new Map(Object.entries({ sauce: SAUCE, ...recipes })),
    items: new Map(Object.entries(all)),
    purchases: new Map(
      Object.entries({
        milk: bought(10_000, 45),
        butter: bought(1_000, 42),
        flour: bought(5_000, 30),
        piece: bought(20_000, 800),
        onion: bought(1_000, 5),
        ...purchases,
      }),
    ),
    unmeasured: new Map(Object.entries(gaps)),
    base: "/empresa/x",
  });
}
const says = (shown) =>
  shown.missing.map(({ sentence, href }) => [sentence, href]);

test("a whole recipe: the cost, the sentence and each ingredient", () => {
  const shown = card("sauce");
  assert.equal(plain(shown.cost), "R$ 9,00 por quilo");
  assert.equal(shown.status, "informed");
  assert.equal(
    plain(shown.whole),
    "A receita inteira custa R$ 64,80 e rende 7,2 kg.",
  );
  assert.deepEqual(
    shown.lines.map((one) => [one.name, one.quantity, plain(one.cost)]),
    [
      ["Leite", "8 L", "R$ 36,00"],
      ["Manteiga", "600 g", "R$ 25,20"],
      ["Farinha", "600 g", "R$ 3,60"],
    ],
  );
  assert.deepEqual(
    [shown.missing, shown.estimated, shown.cutting],
    [[], null, []],
  );
});

test("no recipe, or one with everything taken out, has no card", () => {
  assert.equal(card("portion"), null);
  assert.equal(
    card("sauce", { recipes: { sauce: { ...SAUCE, lines: [] } } }),
    null,
  );
});

test("the card shows the cost before the loss of the preparation itself", () => {
  for (const loss of [missing, informed("10")]) {
    const sauce = item("sauce", "Molho branco", { kind: "prepared", loss });
    const shown = card("sauce", { items: { sauce } });
    assert.equal(plain(shown.cost), "R$ 9,00 por quilo");
  }
});

test("a yield in a package says its size, and why it is estimated", () => {
  const recipes = {
    sauce: { ...SAUCE, yield: informed("120"), yieldPackageId: "ladle" },
  };
  const sauce = (quantity) =>
    item("sauce", "Molho branco", {
      kind: "prepared",
      packages: [{ ...LADLE, quantity }],
    });
  const shown = card("sauce", {
    recipes,
    items: { sauce: sauce(simulated("60")) },
  });
  assert.equal(shown.status, "simulated");
  assert.equal(
    plain(shown.whole),
    "A receita inteira custa R$ 64,80 e rende 120 conchas (7,2 kg).",
  );
  assert.equal(shown.estimated, "Estimado: o tamanho de 1 concha é um chute.");
  const unknown = card("sauce", { recipes, items: { sauce: sauce(missing) } });
  assert.equal(unknown.cost, null);
  assert.deepEqual(says(unknown), [
    [
      "Falta saber quanto cabe em 1 concha.",
      "/empresa/x/insumos/sauce?passo=quanto-ladle",
    ],
  ]);
});

test("the size of a package that was taken out is asked in the yield", () => {
  const sauce = item("sauce", "Molho branco", {
    kind: "prepared",
    packages: [{ ...LADLE, quantity: missing, archived: true }],
  });
  const recipes = {
    sauce: { ...SAUCE, yield: informed("120"), yieldPackageId: "ladle" },
  };
  assert.equal(
    card("sauce", { recipes, items: { sauce } }).missing[0].href,
    "/empresa/x/insumos/sauce/receita?passo=rende&de=insumo",
  );
});

test("several guesses, and something inside that is estimated", () => {
  const recipes = {
    portion: {
      yield: simulated("10"),
      yieldPackageId: null,
      baseUnit: "un",
      lines: [line("sauce", informed("500")), line("onion", simulated("100"))],
    },
    sauce: { ...SAUCE, yield: simulated("7200") },
  };
  const items = { onion: item("onion", "Cebola", { loss: simulated("5") }) };
  assert.equal(
    card("portion", { recipes, items }).estimated,
    "Estimado: quanto rende, a quantidade de “Cebola” e a perda de “Cebola” são chutes, e o custo de “Molho branco” é estimado.",
  );
});

test("each thing that is missing has its sentence and its answer", () => {
  const recipe = (lines, more) => ({
    recipes: { sauce: { ...SAUCE, lines, ...more } },
  });
  const own = "/empresa/x/insumos/sauce/receita";

  assert.deepEqual(
    says(card("sauce", recipe([line("onion", informed("100"))]))),
    [
      [
        "Falta saber quanto de “Cebola” vai para o lixo.",
        "/empresa/x/insumos/onion?passo=perda",
      ],
    ],
  );
  // Weighed before cleaning, the same loss is in the yield.
  const before = [line("onion", informed("100"), { beforeCleaning: true })];
  assert.deepEqual(says(card("sauce", recipe(before))), []);

  assert.deepEqual(says(card("sauce", recipe([line("butter", missing)]))), [
    [
      "Falta dizer quanto vai de “Manteiga”.",
      `${own}?passo=quanto-butter&de=insumo`,
    ],
  ]);

  const noYield = { yield: missing, baseUnit: null };
  const shown = card("sauce", recipe(SAUCE.lines, noYield));
  assert.equal(plain(shown.whole), "A receita inteira custa R$ 64,80.");
  assert.deepEqual(says(shown), [
    [
      "Falta dizer quanto rende. Sem isso não dá para saber o custo.",
      `${own}?passo=rende&de=insumo`,
    ],
  ]);
});

test("no price: one ingredient, or several in one sentence", () => {
  const one = card("sauce", { purchases: { butter: undefined } });
  assert.deepEqual(says(one), [
    [
      "Falta o preço de 1 ingrediente: “Manteiga”. Ele aparece quando você lançar a nota.",
      "/empresa/x/compras/lancar",
    ],
  ]);
  // What is known is still shown; the total is not.
  assert.deepEqual(
    one.lines.map((each) => plain(each.cost)),
    ["R$ 36,00", null, "R$ 3,60"],
  );
  assert.equal(one.whole, "A receita inteira rende 7,2 kg.");
  const two = card("sauce", { purchases: { butter: [], milk: [] } });
  assert.equal(
    two.missing[0].sentence,
    "Falta o preço de 2 ingredientes: “Leite” e “Manteiga”. Eles aparecem quando você lançar as notas.",
  );
});

test("bought in a package nobody measured: the question of that package", () => {
  const purchases = {
    flour: [{ date: "2026-03-10", quantity: missing, netTotal: real(30) }],
  };
  const gap = {
    sentence: "Falta saber quanto vem em 1 saco.",
    step: "quanto-sack",
  };
  assert.deepEqual(says(card("sauce", { purchases, gaps: { flour: gap } })), [
    [
      "“Farinha” tem nota, mas falta a medida. Falta saber quanto vem em 1 saco.",
      "/empresa/x/insumos/flour?passo=quanto-sack",
    ],
  ]);
  assert.equal(
    card("sauce", { purchases, gaps: { flour: null } }).missing[0].href,
    "/empresa/x/insumos/flour",
  );
});

test("a preparation inside with no cost leads to it, and its loss is asked", () => {
  const recipes = {
    portion: {
      yield: informed("10"),
      yieldPackageId: null,
      baseUnit: "un",
      lines: [line("sauce", informed("500"))],
    },
    sauce: { ...SAUCE, yield: missing, baseUnit: null },
  };
  assert.deepEqual(says(card("portion", { recipes })), [
    [
      "“Molho branco” ainda não tem custo. Veja o que falta nele.",
      "/empresa/x/insumos/sauce",
    ],
  ]);
  const sauce = item("sauce", "Molho branco", {
    kind: "prepared",
    loss: missing,
  });
  assert.deepEqual(
    says(
      card("portion", {
        recipes: { ...recipes, sauce: SAUCE },
        items: { sauce },
      }),
    ),
    [
      [
        "Falta saber quanto de “Molho branco” vai para o lixo depois de pronto.",
        "/empresa/x/insumos/sauce?passo=perda",
      ],
    ],
  );
});

test("a cost that is missing always says why", () => {
  // Every way to lose the cost of the sauce, alone and two at a time.
  const breaks = [
    (kitchen) => (kitchen.recipe.yield = missing),
    (kitchen) => (kitchen.recipe.lines[0].quantity = missing),
    (kitchen) =>
      (kitchen.items.flour = item("flour", "Farinha", { loss: missing })),
    (kitchen) => (kitchen.purchases.butter = []),
  ];
  for (const first of breaks)
    for (const second of breaks) {
      const kitchen = {
        recipe: structuredClone(SAUCE),
        items: {},
        purchases: {},
      };
      first(kitchen);
      second(kitchen);
      const shown = card("sauce", {
        ...kitchen,
        recipes: { sauce: kitchen.recipe },
      });
      assert.equal(shown.cost, null);
      assert.equal(shown.missing.length, first === second ? 1 : 2);
    }
});

// 10 kg of the piece, with 20% of loss registered, give 32 portions.
const PORTIONS = {
  yield: informed("32"),
  yieldPackageId: null,
  baseUnit: "un",
  lines: [
    line("piece", informed("10000"), { beforeCleaning: true, isPiece: true }),
  ],
};

test("portions: the trimming once, and what each one takes", () => {
  const shown = card("portion", { recipes: { portion: PORTIONS } });
  assert.equal(plain(shown.cost), "R$ 12,50 por unidade");
  assert.deepEqual(shown.cutting, ["Cada porção leva 312,5 g de peça."]);
  assert.equal(shown.weighPortion, true);
  assert.equal(shown.lines[0].step, "peca-piece");

  const portion = item("portion", "Porção", {
    kind: "prepared",
    baseUnit: "un",
    unitSize: { value: 250, unit: "g", status: "real" },
  });
  const weighed = card("portion", {
    recipes: { portion: PORTIONS },
    items: { portion },
  });
  assert.deepEqual(weighed.cutting, [
    "Cada porção leva 312,5 g de peça.",
    "De 10 kg, 2 kg ficaram na limpeza (20%).",
  ]);
  assert.equal(weighed.weighPortion, false);
});

test("the sentences of a piece, in every way it is counted", () => {
  const by = (baseUnit, size = null) => ({
    baseUnit,
    unitSize: size && { value: size, unit: "g", status: "real" },
  });
  const cut = (piece, quantity, portion, made) =>
    cuttingPhrases(piece, toFraction(quantity), portion, toFraction(made));

  // Kept by weight: there is no portion to talk about.
  assert.deepEqual(cut(by("g"), 10_000, by("g"), 8_500).sentences, [
    "De 10 kg, 1,5 kg ficou na limpeza (15%).",
  ]);
  assert.deepEqual(cut(by("g"), 1_000, by("g"), 1_000).sentences, [
    "Nada ficou na limpeza.",
  ]);
  // The portions weigh more: brine, or a mistake.
  const heavier = cut(by("g"), 5_000, by("un", 250), 32);
  assert.equal(heavier.heavier, true);
  assert.deepEqual(heavier.sentences, ["Cada porção leva 156,3 g de peça."]);
  // A whole fish, or a cheese, counted by unit.
  assert.deepEqual(cut(by("un"), 5, by("un"), 20).sentences, [
    "De cada peça saem 4 porções.",
  ]);
  assert.deepEqual(cut(by("un"), 5, by("un"), 5).sentences, [
    "De cada peça sai 1 porção.",
  ]);
  assert.deepEqual(cut(by("un"), 5, by("un"), 2).sentences, [
    "Cada porção leva 2,5 peças.",
  ]);
  const unknown = cut(by("un"), 5, by("g"), 8_000);
  assert.deepEqual(unknown, {
    sentences: [],
    heavier: false,
    weighPortion: false,
  });
  assert.deepEqual(cut(by("un", 2_000), 5, by("g"), 8_000).sentences, [
    "De 10 kg, 2 kg ficaram na limpeza (20%).",
  ]);
});

test("a package of the yield changes: what it was and what it is", () => {
  const POT = pack("pot", "Pote", real("4000"));
  const BOX = pack("box", "Caixa", real("2"), { ofPackageId: "pot" });
  const sauce = { baseUnit: "g", packages: [POT, BOX, LADLE] };
  const pots = { yield: informed("2"), yieldPackageId: "pot" };
  assert.equal(
    yieldChanged(pots, sauce, "pot", "4000", "5000"),
    "A receita rende 2 potes: antes 8 kg, agora 10 kg. Confira.",
  );
  // Also when it is inside the one that was said.
  assert.equal(
    yieldChanged(
      { ...pots, yieldPackageId: "box" },
      sauce,
      "pot",
      "4000",
      "5000",
    ),
    "A receita rende 2 caixas: antes 16 kg, agora 20 kg. Confira.",
  );
  // Another package, the same size, or no size before: nothing to say.
  assert.equal(yieldChanged(pots, sauce, "ladle", "60", "70"), null);
  assert.equal(yieldChanged(pots, sauce, "pot", "4000", "4000.000000"), null);
  assert.equal(yieldChanged(pots, sauce, "pot", null, "5000"), null);
  assert.equal(
    yieldChanged(
      { yield: informed("8000"), yieldPackageId: null },
      sauce,
      "pot",
      "1",
      "2",
    ),
    null,
  );
});

test("small sentences", () => {
  assert.equal(quantityPhrase(simulated("600"), "g"), "600 g (chute)");
  assert.equal(quantityPhrase(missing, "g"), "Não sei");
  assert.equal(
    understoodYield(toFraction(120), "ladle", {
      baseUnit: "g",
      packages: [LADLE],
    }),
    "Entendi: 120 conchas = 7,2 kg",
  );
  assert.equal(
    loopPhrase(["Molho de queijo", "Molho branco"]),
    "“Molho de queijo” já leva “Molho branco”. Um não pode ir dentro do outro.",
  );
  assert.equal(
    loopPhrase(["A", "B", "C"]),
    "“A” já leva “B”, que leva “C”. Um não pode ir dentro do outro.",
  );
});

test("the list marks a preparation with no recipe or no yield, each with its answer", () => {
  assert.deepEqual(recipeGap(null), { path: "/receita", label: "a receita" });
  assert.deepEqual(recipeGap({ hasYield: false }), {
    path: "/receita?passo=rende&de=insumo",
    label: "quanto rende",
  });
  assert.equal(recipeGap({ hasYield: true }), null);
});
