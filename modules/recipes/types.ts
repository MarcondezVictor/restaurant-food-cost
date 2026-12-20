import type { DataStatus } from "../../lib/data-status.ts";
import type { BaseUnit, Item, ItemKind } from "../items/types.ts";
import type { NumberAnswer, StoredNumber } from "../items/wizard.ts";

// The whole recipe, as a person typed it: what is saved at once, and what an
// undo brings back.
export type RecipeContent = {
  // How many of `yieldPackageId`, or of the base unit when it is null.
  readonly yield: StoredNumber;
  readonly yieldPackageId: string | null;
  // The unit of the preparation when the yield was said. null: no yield.
  readonly baseUnit: BaseUnit | null;
  // In order, without the ones taken out.
  readonly lines: readonly RecipeLine[];
};

// As it is stored, with nothing calculated.
export type StoredRecipe = RecipeContent & {
  // The preparation it makes.
  readonly itemId: string;
  // Goes up at every change: a correction says which one the person saw.
  readonly version: number;
};

export type RecipeLine = {
  readonly itemId: string;
  readonly baseUnit: BaseUnit;
  // In base units of the ingredient.
  readonly quantity: StoredNumber;
  // Weighed before cleaning: what is thrown away is already in the yield.
  readonly beforeCleaning: boolean;
  // The piece that is cut into portions. Its quantity and the yield are one
  // answer, so they are corrected together.
  readonly isPiece: boolean;
};

// What save_recipe answers.
export type SavedRecipe = "created" | "corrected" | "same" | "conflict";

// ---------------------------------------------------------------------------
// Changing it
// ---------------------------------------------------------------------------

// One answer of the person. The server puts it in the recipe that is stored.
export type RecipeChange =
  | {
      readonly kind: "line";
      readonly itemId: string;
      readonly quantity: NumberAnswer;
      // Only when the person was asked. Without it, the line keeps its own.
      readonly beforeCleaning?: boolean;
    }
  | { readonly kind: "out"; readonly itemId: string }
  | {
      readonly kind: "yield";
      readonly quantity: NumberAnswer;
      readonly packageId: string | null;
    }
  // The piece and what came out of it, always together.
  | {
      readonly kind: "piece";
      readonly itemId: string;
      readonly quantity: NumberAnswer;
      readonly yield: NumberAnswer;
    };

// The recipe from before, and the version the change left.
export type RecipeUndo = {
  readonly seen: number;
  readonly back: RecipeContent;
};

export type RecipeResult =
  // `version`: the one that is stored now. Without `undo` nothing changed.
  | { status: "ok"; message: string; version: number; undo?: RecipeUndo }
  // Someone else changed it first. Nothing was written.
  | { status: "conflict"; message: string }
  | { status: "error"; message: string };

// ---------------------------------------------------------------------------
// Screens
// ---------------------------------------------------------------------------

// What can go in a recipe, as the questions need it.
export type Ingredient = {
  readonly id: string;
  readonly name: string;
  readonly kind: ItemKind;
  readonly archived: boolean;
  readonly baseUnit: BaseUnit;
  readonly unitSize: Item["unitSize"];
  readonly loss: Item["loss"];
};

// The recipe on the screen of the preparation, with its sentences ready.
export type RecipeCard = {
  // "R$ 9,00 por quilo", or null when something is missing.
  readonly cost: string | null;
  readonly status: DataStatus;
  // Why it is estimated.
  readonly estimated: string | null;
  // "A receita inteira custa R$ 64,80 e rende 7,2 kg."
  readonly whole: string | null;
  // What is missing, each one with the address of its answer.
  readonly missing: readonly { sentence: string; href: string }[];
  readonly lines: readonly {
    readonly itemId: string;
    readonly name: string;
    readonly quantity: string;
    readonly cost: string | null;
    readonly archived: boolean;
    // The question that corrects it.
    readonly step: string;
  }[];
  // For portions: what each one takes, and what was trimmed.
  readonly cutting: readonly string[];
  // The trimming cannot be said without the weight of one portion.
  readonly weighPortion: boolean;
};

// A preparation that takes the item.
export type RecipeUse = {
  readonly itemId: string;
  readonly name: string;
  readonly quantity: string;
  readonly archived: boolean;
};
