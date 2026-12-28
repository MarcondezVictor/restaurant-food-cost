"use client";

// Where to count: the places of the company, and what is in none. A desktop
// page (issue 105): the count it is in, how far it went, and the main button
// at the top on the computer.
import type { Back } from "@/components/ui/BackHeader";
import { Button } from "@/components/ui/Button";
import { Page } from "@/components/ui/Page";
import { Row, Rows, RowTitle } from "@/components/ui/Rows";
import type { Group } from "../counting.ts";
import { itemsCount, NO_PLACE, placeLine } from "../text.ts";
import { Done } from "./Done.tsx";

export function Places({
  groups,
  back,
  tag,
  meaning,
  open,
  onFinish,
  children,
  end,
}: {
  groups: readonly Group[];
  back: Back;
  // "Aberta · fim de 14/12"
  tag: string;
  // How far it went.
  meaning: string;
  open: (step: string) => void;
  onFinish: () => unknown;
  // What to say before the list.
  children?: React.ReactNode;
  end?: React.ReactNode;
}) {
  return (
    <Page
      tag={tag}
      title="Onde você vai contar?"
      meaning={meaning}
      back={back}
      screen="onde"
      question
      actions={
        <Button loadingLabel="Terminando…" onClick={onFinish}>
          Terminar contagem
        </Button>
      }
    >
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
    </Page>
  );
}
