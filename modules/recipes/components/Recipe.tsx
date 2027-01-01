// The recipe on the screen of a preparation: what it costs, what is missing
// and what goes in it. The page puts the modules together: items does not know
// about recipes.
import { ButtonLink } from "@/components/ui/Button";
import { Row, Rows, RowTitle } from "@/components/ui/Rows";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { TextLink } from "@/components/ui/TextLink";
import { FROM_ITEM } from "../text.ts";
import type { RecipeCard } from "../types.ts";

export function Recipe({
  itemPath,
  card,
}: {
  itemPath: string;
  // null: nobody said how it is made.
  card: RecipeCard | null;
}) {
  const path = `${itemPath}/receita`;
  if (!card)
    return (
      <section className="flex flex-col gap-2">
        <h2 className="text-subtitle font-semibold">Recipe</h2>
        <p className="text-muted">
          No cost yet. Say how it is made, and the app works it out.
        </p>
        <ButtonLink href={path}>Build the recipe</ButtonLink>
      </section>
    );

  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-subtitle font-semibold">Recipe</h2>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className={card.cost ? "text-subtitle font-semibold" : undefined}>
          {card.cost ?? "The cost is not known yet."}
        </p>
        <StatusBadge status={card.status} />
      </div>
      {card.estimated && <p className="text-simulated">{card.estimated}</p>}
      {card.whole && <p>{card.whole}</p>}
      {card.missing.length > 0 && (
        <Rows label="What is missing">
          {card.missing.map(({ sentence, href }) => (
            <Row key={sentence} href={href}>
              {sentence}
            </Row>
          ))}
        </Rows>
      )}
      <Rows label="What goes in the recipe">
        {card.lines.map((line) => (
          <Row
            key={line.itemId}
            href={`${path}?passo=${line.step}${FROM_ITEM}`}
            end={line.cost && <span className="shrink-0">{line.cost}</span>}
          >
            <RowTitle
              title={line.name}
              line={
                line.archived
                  ? `${line.quantity} · Archived. Still counted at the last price.`
                  : line.quantity
              }
            />
          </Row>
        ))}
      </Rows>
      {card.cutting.map((sentence) => (
        <p key={sentence} className="text-muted">
          {sentence}
        </p>
      ))}
      <div className="flex flex-wrap justify-between gap-x-4">
        <TextLink href={`${path}?passo=ingredientes`}>
          Add another ingredient
        </TextLink>
        <TextLink href={`${path}?passo=rende${FROM_ITEM}`}>
          Change how much it makes
        </TextLink>
        {card.weighPortion && (
          <TextLink href={`${itemPath}?passo=peso`}>
            How much does 1 portion weigh?
          </TextLink>
        )}
      </div>
    </section>
  );
}
