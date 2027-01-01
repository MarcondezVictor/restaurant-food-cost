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
      title={`What goes into “${name}”?`}
      hint="No need for water."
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
          <Rows label="Already in the recipe">
            {added.map(({ line, item }) => (
              <Row key={line.itemId} onClick={() => props.onPick(line.itemId)}>
                <RowTitle
                  title={item?.name ?? "Ingredient"}
                  line={quantityPhrase(line.quantity, line.baseUnit)}
                />
              </Row>
            ))}
          </Rows>
        )
      }
      main={lines.length > 0 && <Button onClick={onDone}>That is all</Button>}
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
      title="Which piece do you cut?"
      note={note}
      hint="Choose it as it arrives, before cleaning."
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
          No ingredient with this name.
        </p>
      )}
      {found.length > 0 && (
        <Rows label="Ingredients">
          {found.map((one) => (
            <Row key={one.id} onClick={() => onPick(one.id)}>
              <RowTitle
                title={one.name}
                line={
                  added.has(one.id)
                    ? `Already in the recipe · ${added.get(one.id)}`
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
          {unknown ? `Add “${name}”` : "Add a new ingredient"}
        </ButtonLink>
      </BottomBar>
    </Frame>
  );
}
