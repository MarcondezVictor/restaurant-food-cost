"use client";

// What is in one place: what is counted, what is missing, and what else is
// there. With no places, every item is in this one list. A desktop page
// (issue 105): how far it went, and the main button at the top on the
// computer.
import { useState } from "react";
import type { Back } from "@/components/ui/BackHeader";
import { Button } from "@/components/ui/Button";
import { Page } from "@/components/ui/Page";
import { Row, Rows, RowTitle } from "@/components/ui/Rows";
import { SearchField } from "@/modules/items/components/SearchField";
import { searchKey } from "@/modules/items/text";
import type { LinkedItem } from "@/modules/items/types";
import type { Entry, Group } from "../counting.ts";
import { outdatedPackages } from "../rules.ts";
import { answerText, progressLine, unknownIn, unknownSize } from "../text.ts";
import { Done } from "./Done.tsx";

// A shorter list is seen at once.
const SEARCH_FROM = 9;

export function PlaceList({
  title,
  group,
  more,
  back,
  tag,
  explain,
  onCount,
  onAdd,
  main,
  children,
  end,
}: {
  title: string;
  group: Group;
  // The other items, and where each one is. null: every item is here.
  more: readonly { item: LinkedItem; line: string }[] | null;
  back: Back;
  // "Aberta · fim de 14/12", on the first screen of a count.
  tag?: string;
  // After how far it went.
  explain?: string;
  onCount: (entry: Entry) => void;
  onAdd?: (item: LinkedItem) => void;
  // The main button, when nothing is missing.
  main: { label: string; loadingLabel?: string; onClick: () => unknown };
  // What to say before the list.
  children?: React.ReactNode;
  end?: React.ReactNode;
}) {
  const [search, setSearch] = useState("");
  const wanted = searchKey(search);
  const matches = (item: LinkedItem) => searchKey(item.name).includes(wanted);
  const { entries, counted } = group;
  const searched = more ?? entries;
  const listed = more ? entries : entries.filter((one) => matches(one.item));
  const found = more?.filter((one) => matches(one.item)) ?? [];
  const missing = entries.find((one) => !one.answer);
  const searchField = searched.length >= SEARCH_FROM && (
    <SearchField value={search} onChange={setSearch} />
  );
  const nothing = (
    <p role="status" className="text-muted">
      Nenhum insumo com esse nome.
    </p>
  );

  const progress =
    entries.length > 0
      ? `${progressLine(counted, entries.length)}.`
      : more
        ? "Ainda vazio. Toque no que tem aqui e conte."
        : "Nenhum insumo cadastrado ainda.";

  return (
    <Page
      tag={tag}
      title={title}
      meaning={explain ? `${progress} ${explain}` : progress}
      back={back}
      screen={`lugar ${group.placeId}`}
      question
      actions={
        missing ? (
          <Button onClick={() => onCount(missing)}>Contar</Button>
        ) : (
          <Button loadingLabel={main.loadingLabel} onClick={main.onClick}>
            {main.label}
          </Button>
        )
      }
    >
      {children}
      {!more && searchField}
      {listed.length > 0 ? (
        <Rows label="Insumos">
          {listed.map((one) => (
            <Row
              key={one.item.id}
              onClick={() => onCount(one)}
              end={one.answer && <Done />}
            >
              <RowTitle
                title={one.item.name}
                line={<EntryLine entry={one} />}
              />
            </Row>
          ))}
        </Rows>
      ) : (
        entries.length > 0 && nothing
      )}
      {more && more.length > 0 && (
        <>
          <h2 className="pt-2 text-subtitle font-semibold">
            O que mais tem aqui?
          </h2>
          {searchField}
          {found.length > 0 ? (
            <Rows label="O que mais tem aqui?">
              {found.map(({ item, line }) => (
                <Row key={item.id} onClick={() => onAdd?.(item)}>
                  <RowTitle title={item.name} line={line} />
                </Row>
              ))}
            </Rows>
          ) : (
            nothing
          )}
        </>
      )}
      {end}
    </Page>
  );
}

// What was answered, and what is wrong with it.
export function EntryLine({ entry: { item, answer, line } }: { entry: Entry }) {
  if (!answer) return "Falta contar";
  const unknown = unknownIn(answer, item.packages);
  const isOutdated =
    line !== null && outdatedPackages(line.amounts, item.packages).length > 0;
  return (
    <>
      {answerText(answer, item)}
      {unknown && (
        <span className="block text-simulated">
          {unknownSize(unknown.name)}
        </span>
      )}
      {isOutdated && (
        <span className="block text-simulated">
          A embalagem mudou depois. Toque para ver.
        </span>
      )}
    </>
  );
}
