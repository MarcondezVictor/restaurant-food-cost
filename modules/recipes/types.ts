import type { Input } from "../items/types.ts";

// A recipe as it is stored: what a person typed, with nothing calculated.
export type StoredRecipe = {
  // The preparation it makes.
  readonly itemId: string;
  // How many of `yieldPackageId`, or of the base unit when it is null.
  readonly yield: Input;
  readonly yieldPackageId: string | null;
  // Goes up at every change: a correction says which one the person saw.
  readonly version: number;
  // In order, without the ones taken out.
  readonly lines: readonly RecipeLine[];
};

export type RecipeLine = {
  readonly itemId: string;
  // In base units of the ingredient.
  readonly quantity: Input;
  // Weighed before cleaning: what is thrown away is already in the yield.
  readonly beforeCleaning: boolean;
  // The piece that is cut into portions. Its quantity and the yield are one
  // answer, so they are corrected together.
  readonly isPiece: boolean;
};

// What save_recipe answers.
export type SavedRecipe = "created" | "corrected" | "same" | "conflict";
