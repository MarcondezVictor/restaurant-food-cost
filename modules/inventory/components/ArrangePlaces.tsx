"use client";

// The places: their order, their names, and the ones that are not used.
import { useState } from "react";
import type { Back } from "@/components/ui/BackHeader";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Frame } from "@/modules/items/components/Frame";
import { NO_PLACE } from "../text.ts";
import type { StockPlace } from "../types.ts";

export function ArrangePlaces({
  places,
  back,
  onOrder,
  onRename,
  onArchive,
}: {
  // Only the active ones.
  places: readonly StockPlace[];
  back: Back;
  onOrder: (order: string[]) => Promise<unknown>;
  onRename: (placeId: string) => void;
  onArchive: (placeId: string) => Promise<unknown>;
}) {
  const [leaving, setLeaving] = useState<string | null>(null);
  const move = (at: number, to: number) => {
    const order = places.map((one) => one.id);
    const [moved] = order.splice(at, 1);
    order.splice(to, 0, moved);
    return onOrder(order);
  };

  return (
    <Frame title="Arrumar lugares" back={back} screen="arrumar">
      <p className="text-muted">
        Deixe na ordem em que você anda pela casa para contar.
      </p>
      <ul aria-label="Lugares" className="flex flex-col gap-3">
        {places.map(({ id, name }, at) => (
          <li
            key={id}
            className="flex flex-col rounded-card border border-border bg-surface px-4 py-2.5"
          >
            <h2 className="font-semibold break-words">{name}</h2>
            <div className="flex flex-wrap gap-x-4">
              {at > 0 && (
                <Button variant="link" onClick={() => move(at, at - 1)}>
                  Subir<span className="sr-only"> {name}</span>
                </Button>
              )}
              {at < places.length - 1 && (
                <Button variant="link" onClick={() => move(at, at + 1)}>
                  Descer<span className="sr-only"> {name}</span>
                </Button>
              )}
              <Button variant="link" onClick={() => onRename(id)}>
                Mudar nome<span className="sr-only"> de {name}</span>
              </Button>
              <Button variant="dangerLink" onClick={() => setLeaving(id)}>
                Tirar lugar<span className="sr-only"> {name}</span>
              </Button>
            </div>
            <Dialog
              open={leaving === id}
              title={`Tirar ${name} com a contagem aberta?`}
              message={`O que já foi contado aqui continua valendo nesta contagem. O que falta contar vai para “${NO_PLACE}”. Não conte de novo em outro lugar o que já foi contado aqui: somaria duas vezes.`}
              confirmLabel="Tirar lugar"
              onCancel={() => setLeaving(null)}
              onConfirm={async () => {
                await onArchive(id);
                setLeaving(null);
              }}
            />
          </li>
        ))}
      </ul>
    </Frame>
  );
}
