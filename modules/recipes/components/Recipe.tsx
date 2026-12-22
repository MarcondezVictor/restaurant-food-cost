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
        <h2 className="text-subtitle font-semibold">Receita</h2>
        <p className="text-muted">
          Sem custo ainda. Diga como é feito, e o app calcula.
        </p>
        <ButtonLink href={path}>Montar a receita</ButtonLink>
      </section>
    );

  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-subtitle font-semibold">Receita</h2>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className={card.cost ? "text-subtitle font-semibold" : undefined}>
          {card.cost ?? "Ainda não dá para saber o custo."}
        </p>
        <StatusBadge status={card.status} />
      </div>
      {card.estimated && <p className="text-simulated">{card.estimated}</p>}
      {card.whole && <p>{card.whole}</p>}
      {card.missing.length > 0 && (
        <Rows label="O que falta">
          {card.missing.map(({ sentence, href }) => (
            <Row key={sentence} href={href}>
              {sentence}
            </Row>
          ))}
        </Rows>
      )}
      <Rows label="O que vai na receita">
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
                  ? `${line.quantity} · Arquivado. Continua na conta com o último preço.`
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
          Pôr outro ingrediente
        </TextLink>
        <TextLink href={`${path}?passo=rende${FROM_ITEM}`}>
          Mudar quanto rende
        </TextLink>
        {card.weighPortion && (
          <TextLink href={`${itemPath}?passo=peso`}>
            Quanto pesa 1 porção?
          </TextLink>
        )}
      </div>
    </section>
  );
}
