"use client";

// Where to count: the places of the company, and what is in none.
import type { Back } from "@/components/ui/BackHeader";
import { BottomBar } from "@/components/ui/BottomBar";
import { Button } from "@/components/ui/Button";
import { Row, Rows, RowTitle } from "@/components/ui/Rows";
import { Frame } from "@/modules/items/components/Frame";
import type { Group } from "../counting.ts";
import { itemsCount, NO_PLACE, placeLine } from "../text.ts";
import { Done } from "./Done.tsx";

export function Places({
  groups,
  back,
  note,
  open,
  onFinish,
  children,
  end,
}: {
  groups: readonly Group[];
  back: Back;
  note: string;
  open: (step: string) => void;
  onFinish: () => unknown;
  // What to say before the list.
  children?: React.ReactNode;
  end?: React.ReactNode;
}) {
  return (
    <Frame title="Onde você vai contar?" back={back} note={note} screen="onde">
      {children}
      <Rows label="Lugares">
        {groups.map(({ placeId, name, archived, entries, counted }) => (
          <Row
            key={placeId}
            onClick={() => open(`lugar-${placeId ?? "sem"}`)}
            end={entries.length > 0 && counted === entries.length && <Done />}
          >
            <RowTitle
              title={name ?? NO_PLACE}
              line={
                placeId === null && counted === 0
                  ? itemsCount(entries.length)
                  : `${placeLine(counted, entries.length)}${archived ? " · saiu da lista" : ""}`
              }
            />
          </Row>
        ))}
      </Rows>
      <div className="flex flex-wrap justify-between gap-x-4">
        <Button variant="link" onClick={() => open("lugar-novo")}>
          Novo lugar
        </Button>
        {groups.some((one) => one.placeId !== null && !one.archived) && (
          <Button variant="link" onClick={() => open("arrumar")}>
            Arrumar lugares
          </Button>
        )}
      </div>
      {end}
      <BottomBar>
        <Button loadingLabel="Terminando…" onClick={onFinish}>
          Terminar contagem
        </Button>
      </BottomBar>
    </Frame>
  );
}
