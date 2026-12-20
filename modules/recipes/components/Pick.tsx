"use client";

// Picking what goes in a recipe, from the items that are registered: any of
// them for a mixture, or the piece that is cut into portions.
import { useState } from "react";
import type { Back } from "@/components/ui/BackHeader";
import { BottomBar } from "@/components/ui/BottomBar";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Row, Rows, RowTitle } from "@/components/ui/Rows";
import { Frame } from "@/modules/items/components/Frame";
import { SearchField } from "@/modules/items/components/SearchField";
import { KIND_LABELS } from "@/modules/items/summary";
import { cleanName, searchKey } from "@/modules/items/text";
import { quantityPhrase } from "../text.ts";
import type { Ingredient, RecipeLine } from "../types.ts";

type Props = {
  back: Back;
  ingredients: Ingredient[];
  onPick: (itemId: string) => void;
  // The wizard of a new item.
  newPath: string;
};

export function Ingredients({
  name,
  lines,
  onDone,
  ingredients,
  ...props
}: Props & {
  name: string;
  lines: readonly RecipeLine[];
  onDone: () => void;
}) {
  const added = lines.map((line) => ({
    line,
    item: ingredients.find(({ id }) => id === line.itemId),
  }));
  return (
    <List
      {...props}
      title={`O que vai em “${name}”?`}
      hint="Água não precisa."
      ingredients={ingredients}
      added={
        new Map(
          lines.map((one) => [
            one.itemId,
            quantityPhrase(one.quantity, one.baseUnit),
          ]),
        )
      }
      top={
        added.length > 0 && (
          <Rows label="Já está na receita">
            {added.map(({ line, item }) => (
              <Row key={line.itemId} onClick={() => props.onPick(line.itemId)}>
                <RowTitle
                  title={item?.name ?? "Ingrediente"}
                  line={quantityPhrase(line.quantity, line.baseUnit)}
                />
              </Row>
            ))}
          </Rows>
        )
      }
      main={lines.length > 0 && <Button onClick={onDone}>Já pus tudo</Button>}
    />
  );
}

export function Pieces({
  note,
  ingredients,
  ...props
}: Props & { note: string }) {
  return (
    <List
      {...props}
      title="Qual peça você corta?"
      note={note}
      hint="Escolha do jeito que ela chega, antes de limpar."
      // Nobody cuts a liquid.
      ingredients={ingredients.filter(
        (one) => one.kind === "purchased" && one.baseUnit !== "ml",
      )}
    />
  );
}

function List({
  title,
  note,
  back,
  hint,
  ingredients,
  added = new Map(),
  top,
  main,
  onPick,
  newPath,
}: Props & {
  title: string;
  note?: string;
  hint: string;
  // Already in the recipe, with how much. Shown apart until it is looked for.
  added?: ReadonlyMap<string, string>;
  top?: React.ReactNode;
  main?: React.ReactNode;
}) {
  const [search, setSearch] = useState("");
  const wanted = searchKey(search);
  const found = ingredients.filter(
    (one) =>
      searchKey(one.name).includes(wanted) &&
      (added.has(one.id) ? wanted !== "" : !one.archived),
  );
  const unknown = wanted !== "" && found.length === 0;
  const name = cleanName(search);
  const more = newPath.includes("?") ? "&" : "?";

  return (
    <Frame title={title} back={back} note={note} screen={title}>
      <p className="text-muted">{hint}</p>
      {top}
      {ingredients.length > 0 && (
        <SearchField value={search} onChange={setSearch} />
      )}
      {unknown && (
        <p role="status" className="text-muted">
          Nenhum insumo com esse nome.
        </p>
      )}
      {found.length > 0 && (
        <Rows label="Insumos">
          {found.map((one) => (
            <Row key={one.id} onClick={() => onPick(one.id)}>
              <RowTitle
                title={one.name}
                line={
                  added.has(one.id)
                    ? `Já está na receita · ${added.get(one.id)}`
                    : one.kind === "prepared" && KIND_LABELS.prepared
                }
              />
            </Row>
          ))}
        </Rows>
      )}
      <BottomBar>
        {main}
        {/* The name goes along to the first question of the wizard. */}
        <ButtonLink
          variant="secondary"
          href={
            unknown
              ? `${newPath}${more}passo=nome&nome=${encodeURIComponent(name)}`
              : newPath
          }
        >
          {unknown ? `Cadastrar “${name}”` : "Cadastrar insumo novo"}
        </ButtonLink>
      </BottomBar>
    </Frame>
  );
}
