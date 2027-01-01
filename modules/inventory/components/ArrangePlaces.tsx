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
    <Frame title="Arrange places" back={back} screen="arrumar">
      <p className="text-muted">
        Put them in the order you walk through the house to count.
      </p>
      <ul aria-label="Places" className="flex flex-col gap-3">
        {places.map(({ id, name }, at) => (
          <li
            key={id}
            className="flex flex-col rounded-card border border-border bg-surface px-4 py-2.5"
          >
            <h2 className="font-semibold break-words">{name}</h2>
            <div className="flex flex-wrap gap-x-4">
              {at > 0 && (
                <Button variant="link" onClick={() => move(at, at - 1)}>
                  Move up<span className="sr-only"> {name}</span>
                </Button>
              )}
              {at < places.length - 1 && (
                <Button variant="link" onClick={() => move(at, at + 1)}>
                  Move down<span className="sr-only"> {name}</span>
                </Button>
              )}
              <Button variant="link" onClick={() => onRename(id)}>
                Rename<span className="sr-only"> {name}</span>
              </Button>
              <Button variant="dangerLink" onClick={() => setLeaving(id)}>
                Remove place<span className="sr-only"> {name}</span>
              </Button>
            </div>
            <Dialog
              open={leaving === id}
              title={`Remove ${name} with the count open?`}
              message={`What was already counted here still counts in this count. What is not counted yet goes to “${NO_PLACE}”. Do not count again in another place what was counted here: it would add up twice.`}
              confirmLabel="Remove place"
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
