"use client";

// The three typed questions of a recipe: how much of an ingredient, how much
// comes out, and the two numbers of a piece that is cut.
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { ChoiceList } from "@/components/ui/ChoiceList";
import { Field } from "@/components/ui/Field";
import { Frame } from "@/modules/items/components/Frame";
import {
  NumberQuestion,
  TypedQuestion,
  Understood,
  useArmed,
} from "@/modules/items/components/questions";
import { divide, toFraction } from "@/modules/items/fraction";
import { MEASURES } from "@/modules/items/rules";
import { formatNumber, manyOf, nounOf, understood } from "@/modules/items/text";
import type { LinkedItem, MeasureUnit } from "@/modules/items/types";
import {
  checkQuantity,
  MAX_TYPED,
  type Checked,
  type NumberAnswer,
  type StoredNumber,
} from "@/modules/items/wizard";
import { typedBefore, unitsFor } from "../changes.ts";
import { cuttingPhrases, understoodYield } from "../text.ts";
import type {
  Ingredient,
  RecipeChange,
  RecipeLine,
  StoredRecipe,
} from "../types.ts";

type OnSave = (change: RecipeChange) => Promise<void>;

function TakeOut({ itemId, onSave }: { itemId: string; onSave: OnSave }) {
  return (
    <div>
      <Button
        variant="dangerLink"
        loadingLabel="Taking out…"
        onClick={() => onSave({ kind: "out", itemId })}
      >
        Take out of the recipe
      </Button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// How much of an ingredient
// ---------------------------------------------------------------------------

export function LineQuestion({
  item,
  line,
  onSave,
}: {
  item: Ingredient;
  // Already in the recipe.
  line: RecipeLine | undefined;
  onSave: OnSave;
}) {
  // Only when it changes the cost: something bought that loses a part, or may
  // lose one. What is lost of a sauce is leftovers, and it always counts.
  const asks =
    item.kind === "purchased" &&
    (item.loss.value === null || Number(item.loss.value) > 0);
  const [beforeCleaning, setBeforeCleaning] = useState(
    line?.beforeCleaning ?? false,
  );
  const save = (quantity: NumberAnswer) =>
    onSave({
      kind: "line",
      itemId: item.id,
      quantity,
      // Not asked: the server keeps what is stored.
      ...(asks && { beforeCleaning }),
    });

  return (
    <NumberQuestion
      label="Quantity"
      hint="For the whole recipe."
      units={unitsFor(item.baseUnit)}
      before={line ? typedBefore(line.quantity, item.baseUnit) : null}
      check={checkQuantity}
      save="Save"
      onAnswer={(typed) => save({ known: true, ...typed })}
      onUnknown={() => save({ known: false })}
    >
      {asks && (
        <ChoiceList
          label={item.baseUnit === "g" ? "You weigh it" : "You measure it"}
          name="cleaning"
          options={[
            { value: "after", label: "Already clean" },
            { value: "before", label: "Before cleaning" },
          ]}
          value={beforeCleaning ? "before" : "after"}
          onChange={(value) => setBeforeCleaning(value === "before")}
        />
      )}
      {line && <TakeOut itemId={item.id} onSave={onSave} />}
    </NumberQuestion>
  );
}

// ---------------------------------------------------------------------------
// How much comes out
// ---------------------------------------------------------------------------

const BASE = "base";
const BASE_LABELS = { g: "Weight", ml: "Volume", un: "Units" };

export function YieldQuestion({
  item,
  recipe,
  onSave,
}: {
  item: LinkedItem;
  recipe: StoredRecipe | null;
  onSave: OnSave;
}) {
  const before = recipe?.yieldPackageId ?? null;
  const [packageId, setPackageId] = useState(before);
  // One that was taken out stays only where it is already used.
  const packages = item.packages.filter(
    (one) => !one.archived || one.id === before,
  );
  const answered =
    recipe && typedBefore(recipe.yield, before === null ? item.baseUnit : "un");

  return (
    <NumberQuestion
      label="How much it makes"
      hint="The whole recipe, once ready."
      // With the large one first: a whole recipe is said in kilos.
      units={packageId === null ? unitsFor(item.baseUnit).reverse() : ["un"]}
      before={answered}
      check={checkQuantity}
      save="Save"
      read={(text, unit) => {
        const typed = packageId && checkQuantity(text, "un");
        if (!packageId) return understood(text, unit);
        return typed && typed.ok
          ? understoodYield(typed.value, packageId, item)
          : "";
      }}
      onAnswer={(typed) =>
        onSave({
          kind: "yield",
          quantity: { known: true, ...typed },
          packageId,
        })
      }
      onUnknown={() =>
        onSave({ kind: "yield", quantity: { known: false }, packageId: null })
      }
    >
      {packages.length > 0 && (
        <ChoiceList
          label="You measure it in"
          name="measure"
          options={[
            { value: BASE, label: BASE_LABELS[item.baseUnit] },
            ...packages.map((one) => ({
              value: one.id,
              label: nounOf(one.name) ? capital(manyOf(one.name)) : one.name,
            })),
          ]}
          value={packageId ?? BASE}
          onChange={(value) => setPackageId(value === BASE ? null : value)}
        />
      )}
    </NumberQuestion>
  );
}

const capital = (text: string) => text[0].toUpperCase() + text.slice(1);

// ---------------------------------------------------------------------------
// A piece, and the portions that came out of it
// ---------------------------------------------------------------------------

type Side = { label: string; unit: MeasureUnit; many: string };

// What each number is, by the unit of the item.
const PIECE: Record<LinkedItem["baseUnit"], Side> = {
  g: {
    label: "Piece, before cleaning",
    unit: "kg",
    many: "kilos of the piece",
  },
  ml: { label: "Piece, before cleaning", unit: "L", many: "litres" },
  un: { label: "Pieces, before cleaning", unit: "un", many: "pieces" },
};
const PORTION: Record<LinkedItem["baseUnit"], Side> = {
  g: { label: "Clean and cut", unit: "kg", many: "clean kilos" },
  ml: { label: "Ready", unit: "L", many: "litres ready" },
  un: { label: "Portions ready", unit: "un", many: "portions" },
};

export function PieceQuestion({
  frame,
  piece,
  portion,
  before,
  onSave,
  onOther,
}: {
  frame: Omit<React.ComponentProps<typeof Frame>, "title" | "children">;
  piece: Ingredient;
  portion: LinkedItem;
  before: { line: RecipeLine; recipe: StoredRecipe } | null;
  onSave: OnSave;
  // Picks another piece. Only when there is one already.
  onOther?: () => void;
}) {
  const from = PIECE[piece.baseUnit];
  const to = PORTION[portion.baseUnit];
  return (
    <Frame
      {...frame}
      title={`How many ${to.many} came out of how many ${from.many}?`}
    >
      <p className="text-muted">Piece: {piece.name}</p>
      <PieceForm {...{ piece, portion, before, onSave, onOther, from, to }} />
    </Frame>
  );
}

// Always in the unit of the question: 800 g opens as 0,8 kg.
function typedIn(stored: StoredNumber | undefined, { unit }: Side): string {
  const value = stored?.value ? toFraction(stored.value) : null;
  return value ? formatNumber(divide(value, MEASURES[unit].factor)) : "";
}

function PieceForm({
  piece,
  portion,
  before,
  onSave,
  onOther,
  from,
  to,
}: Omit<React.ComponentProps<typeof PieceQuestion>, "frame"> & {
  from: Side;
  to: Side;
}) {
  const armed = useArmed();
  const [whole, setWhole] = useState(() =>
    typedIn(before?.line.quantity, from),
  );
  const [made, setMade] = useState(() => typedIn(before?.recipe.yield, to));
  const [error, setError] = useState<{ field: string; message: string }>();

  const checkedWhole = checkQuantity(whole, from.unit);
  const checkedMade = checkQuantity(made, to.unit);
  const cut =
    checkedWhole.ok && checkedMade.ok
      ? cuttingPhrases(piece, checkedWhole.value, portion, checkedMade.value)
      : null;

  function answer() {
    for (const [field, text, checked] of [
      ["whole", whole, checkedWhole],
      ["made", made, checkedMade],
    ] as const)
      if (!checked.ok) {
        setError({ field, message: messageOf(text, checked) });
        return;
      }
    return onSave({
      kind: "piece",
      itemId: piece.id,
      quantity: {
        known: true,
        text: whole.trim(),
        unit: from.unit,
        guess: false,
      },
      yield: { known: true, text: made.trim(), unit: to.unit, guess: false },
    });
  }

  const fields = [
    { name: "whole", ...from, value: whole, set: setWhole },
    { name: "made", ...to, value: made, set: setMade },
  ];

  return (
    <TypedQuestion
      onAnswer={answer}
      label={cut?.heavier ? "Save anyway" : "Save"}
      disabled={!armed}
    >
      {fields.map((field, i) => (
        <div key={field.name} className="flex flex-col gap-2">
          <Field
            label={field.label}
            name={field.name}
            inputMode="decimal"
            autoComplete="off"
            autoFocus={i === 0}
            maxLength={MAX_TYPED}
            value={field.value}
            onChange={(value) => {
              field.set(value);
              setError(undefined);
            }}
            error={error?.field === field.name ? error.message : undefined}
            beside={
              field.unit !== "un" && <span aria-hidden>{field.unit}</span>
            }
          />
          {field.unit !== "un" && (
            <Understood text={understood(field.value, field.unit)} />
          )}
        </div>
      ))}
      <div aria-live="polite" className="flex flex-col gap-2">
        {cut?.heavier && (
          <p className="text-simulated">
            The portions weigh more than the piece. Check the two numbers.
          </p>
        )}
        {cut?.sentences.map((sentence) => (
          <p key={sentence}>{sentence}</p>
        ))}
      </div>
      <p className="text-muted">
        The cleaning is already in this count. No need to give the piece a loss
        for it.
      </p>
      <p className="text-muted">
        If a part became something else you count, like ground beef, take its
        weight out of the piece.
      </p>
      {before && (
        <div className="flex flex-wrap justify-between gap-x-4">
          {onOther && (
            <Button variant="link" onClick={onOther}>
              Change the piece
            </Button>
          )}
          <TakeOut itemId={piece.id} onSave={onSave} />
        </div>
      )}
    </TypedQuestion>
  );
}

// There is no "Not sure" here: the two numbers come from one weighing.
const messageOf = (
  text: string,
  checked: Extract<Checked<unknown>, { ok: false }>,
) => (text.trim() === "" ? "Type the number." : checked.message);
