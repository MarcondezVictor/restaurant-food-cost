"use client";

// How a preparation is made: what goes in, one ingredient at a time, and what
// comes out. Every answer is saved as soon as it is given, so half a recipe is
// kept, and it has no cost until the yield is said. The question is in the
// address (?passo=…), so the screen of the item can open one directly.
import { useRouter, useSearchParams } from "next/navigation";
import { useRef, useState } from "react";
import { StatusLine } from "@/components/ui/StatusLine";
import { useToast } from "@/components/ui/Toast";
import { Frame } from "@/modules/items/components/Frame";
import { OptionButtons } from "@/modules/items/components/questions";
import type { LinkedItem } from "@/modules/items/types";
import { changeRecipe, undoRecipe } from "../actions.ts";
import { lineStep } from "../text.ts";
import type {
  Ingredient,
  RecipeChange,
  RecipeResult,
  RecipeUndo,
  StoredRecipe,
} from "../types.ts";
import { Ingredients, Pieces } from "./Pick.tsx";
import { LineQuestion, PieceQuestion, YieldQuestion } from "./Questions.tsx";

const OFFLINE =
  "Sem resposta da internet. Sua resposta continua aqui. Tente de novo quando ela voltar.";
const UNDO_OFFLINE =
  "Sem resposta da internet. Atualize a tela e confira se a receita de antes voltou.";

// The list of what goes in: where each ingredient is added from.
const LIST = "ingredientes";
const PIECES = "pecas";
const YIELD = "rende";

export function RecipeScreen({
  companyId,
  itemPath,
  item,
  recipe,
  ingredients,
}: {
  companyId: string;
  itemPath: string;
  item: LinkedItem;
  recipe: StoredRecipe | null;
  // Every other item, by name.
  ingredients: Ingredient[];
}) {
  const router = useRouter();
  const params = useSearchParams();
  const toast = useToast();
  const [error, setError] = useState<{ step: string; message: string }>();
  const saving = useRef(false);
  // The answer of a save may get here before the new recipe does.
  const saved = useRef(0);
  const seen = () => Math.max(recipe?.version ?? 0, saved.current) || null;

  const step = params.get("passo") ?? "";
  const fromItem = params.get("de") === "insumo";
  const path = `${itemPath}/receita`;
  const ids = { companyId, itemId: item.id };
  const lines = recipe?.lines ?? [];
  const piece = lines.find((one) => one.isPiece);
  const byId = (id: string) => ingredients.find((one) => one.id === id);

  const open = (to: string) =>
    window.history.pushState(null, "", `${path}?passo=${to}`);
  // In the place of the question, so that the browser's back button does not
  // open one that was already answered.
  const goTo = (to: string | null) =>
    to === null
      ? router.replace(itemPath)
      : window.history.replaceState(null, "", `${path}?passo=${to}`);

  // One save at a time. `next`: what opens after it; null is the item.
  async function save(change: RecipeChange, next: string | null) {
    if (saving.current) return;
    saving.current = true;
    setError(undefined);
    const result = await changeRecipe({ ...ids, seen: seen(), change }).catch(
      (): RecipeResult => ({ status: "error", message: OFFLINE }),
    );
    saving.current = false;
    if (result.status === "error") {
      setError({ step, message: result.message });
      return;
    }
    if (result.status === "conflict") {
      goTo(fromItem ? null : LIST);
      toast({ tone: "danger", message: result.message });
      return;
    }
    saved.current = result.version;
    goTo(next);
    const { undo: back } = result;
    toast({ message: result.message, undo: back && (() => void undo(back)) });
  }

  async function undo(back: RecipeUndo) {
    const result = await undoRecipe({ ...ids, ...back }).catch(
      (): RecipeResult => ({ status: "error", message: UNDO_OFFLINE }),
    );
    if (result.status === "ok") saved.current = result.version;
    toast({
      message: result.message,
      tone: result.status === "ok" ? "ok" : "danger",
    });
  }

  const message = error?.step === step && (
    <StatusLine tone="danger">{error.message}</StatusLine>
  );
  const toItem = { label: item.name, href: itemPath };
  const back = fromItem
    ? { label: "Voltar", href: itemPath }
    : { label: "Voltar", onClick: () => goTo(LIST) };
  const after = fromItem ? null : LIST;
  const question = { note: item.name, screen: step, message };

  // The piece and the yield are one answer: either one opens both.
  const asked =
    piece && (step === YIELD || step === `quanto-${piece.itemId}`)
      ? lineStep(piece)
      : step;
  const one = byId(asked.slice(asked.indexOf("-") + 1));
  const line = lines.find(({ itemId }) => itemId === one?.id);
  // Archived, it is only here while the recipe still has it.
  const usable = one && (line || !one.archived) ? one : null;

  if (usable && asked.startsWith("quanto-"))
    return (
      <Frame
        {...question}
        title={`Quanto vai de “${usable.name}”?`}
        back={back}
      >
        <LineQuestion
          // Another stored answer is another question to open.
          key={JSON.stringify(line)}
          item={usable}
          line={line}
          onSave={(change) => save(change, after)}
        />
      </Frame>
    );

  if (usable?.kind === "purchased" && asked.startsWith("peca-")) {
    const started = piece !== undefined;
    return (
      <PieceQuestion
        key={JSON.stringify([line, recipe?.yield])}
        frame={{
          ...question,
          back: started
            ? back
            : { label: "Voltar", onClick: () => goTo(PIECES) },
        }}
        piece={usable}
        portion={item}
        // Of another piece, or of a mixture: not the answer to this one.
        before={line?.isPiece && recipe ? { line, recipe } : null}
        onSave={(change) => save(change, null)}
        onOther={started ? () => open(PIECES) : undefined}
      />
    );
  }

  if (step === YIELD)
    return (
      <Frame {...question} title="Quanto rende?" back={back}>
        <YieldQuestion
          key={JSON.stringify(recipe?.yield)}
          item={item}
          recipe={recipe}
          onSave={(change) => save(change, null)}
        />
      </Frame>
    );

  if (step === PIECES)
    return (
      <Pieces
        back={
          piece
            ? { label: "Voltar", onClick: () => goTo(lineStep(piece)) }
            : lines.length > 0
              ? back
              : { label: "Voltar", onClick: () => goTo("") }
        }
        note={item.name}
        ingredients={ingredients}
        onPick={(id) => open(`peca-${id}`)}
        newPath={`${path}/insumo-novo?para=peca`}
      />
    );

  if (lines.length === 0 && step !== LIST)
    return (
      <Frame
        title="Como é feito?"
        back={toItem}
        screen="como"
        message={message}
      >
        <OptionButtons
          options={[
            {
              label: "Misturo ingredientes",
              line: "molho, arroz, sobremesa",
              picked: false,
              pick: () => open(LIST),
            },
            {
              label: "Corto ou porciono uma peça",
              line: "carne, peixe, queijo",
              picked: false,
              pick: () => open(PIECES),
            },
          ]}
        />
      </Frame>
    );

  return (
    <Ingredients
      name={item.name}
      back={toItem}
      ingredients={ingredients}
      lines={lines}
      onPick={(id) => {
        const known = lines.find(({ itemId }) => itemId === id);
        open(known ? lineStep(known) : `quanto-${id}`);
      }}
      newPath={`${path}/insumo-novo`}
      // With a yield there is nothing left to ask.
      onDone={() =>
        recipe && recipe.yield.value !== null ? goTo(null) : open(YIELD)
      }
    />
  );
}
