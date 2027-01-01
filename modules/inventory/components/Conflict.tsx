"use client";

// An answer that was not saved, because someone else did something first.
// Nothing is overwritten: the person sees both and picks one.
import { useState } from "react";
import type { Back } from "@/components/ui/BackHeader";
import { Frame } from "@/modules/items/components/Frame";
import {
  OptionButtons,
  type Option,
} from "@/modules/items/components/questions";
import { lowerFirst } from "@/modules/items/text";
import type { LinkedItem } from "@/modules/items/types";
import { answerText } from "../text.ts";
import type {
  CountAnswer,
  CountConflict,
  CountData,
  FixReason,
  StockPlace,
} from "../types.ts";
import { Reason } from "./Reason.tsx";

export type Resolution =
  // What is stored stays, and mine is dropped.
  | { keep: "theirs" }
  // Mine goes to this place, over `seen`. In a closed count, with why.
  | {
      keep: "mine";
      placeId: string | null;
      seen: CountAnswer | null;
      fix?: FixReason;
    };

export function Conflict({
  conflict,
  item,
  mine,
  isCorrected = false,
  places,
  placeItems,
  back,
  onAnswer,
}: {
  conflict: CountConflict;
  item: LinkedItem;
  mine: CountAnswer | null;
  // What is stored is already a correction.
  isCorrected?: boolean;
  // The archived ones that have lines here too.
  places: readonly StockPlace[];
  placeItems: CountData["placeItems"];
  back: Back;
  onAnswer: (resolution: Resolution) => void;
}) {
  const [isElsewhere, setElsewhere] = useState(false);
  const name = lowerFirst(item.name);
  const say = (answer: CountAnswer | null) =>
    answer ? answerText(answer, item) : "Leave uncounted";
  const theirs = (label: string): Option => ({
    label,
    picked: false,
    pick: () => onAnswer({ keep: "theirs" }),
  });
  const toPlace = (
    label: string,
    placeId: string | null,
    seen: CountAnswer | null,
  ): Option => ({
    label,
    picked: false,
    pick: () => onAnswer({ keep: "mine", placeId, seen }),
  });
  const nameOf = (placeId: string) =>
    places.find((one) => one.id === placeId)?.name ?? "another place";
  const here = conflict.placeId ? ` in ${nameOf(conflict.placeId)}` : "";

  if (conflict.why === "unit")
    return (
      <Frame
        title={`The unit of ${name} changed`}
        back={back}
        screen={`medida ${item.id}`}
      >
        <p>
          It changed while you were counting, and what you entered did not go
          in. Count this ingredient again.
        </p>
        <OptionButtons options={[theirs("OK")]} />
      </Frame>
    );

  // It was on this phone when the count closed, over another answer.
  if (conflict.why === "reason")
    return (
      <Reason
        item={item}
        before={conflict.stored}
        after={mine}
        isCorrected={isCorrected}
        intro={
          <p>
            This stayed on this phone, and the count closed with another answer.
            If yours is right, say why.
          </p>
        }
        keep={theirs(
          conflict.stored ? `Keep ${say(conflict.stored)}` : "Leave uncounted",
        )}
        back={back}
        onAnswer={(fix) =>
          onAnswer({
            keep: "mine",
            placeId: conflict.placeId,
            seen: conflict.stored,
            fix,
          })
        }
      />
    );

  if (conflict.why === "changed")
    return (
      <Frame
        title="Which one is right?"
        back={back}
        note={item.name}
        screen={`conflito ${item.id}`}
      >
        <p>
          Someone else already answered {name}
          {here}.{" "}
          {conflict.stored
            ? `They entered ${say(conflict.stored)}`
            : "They left it uncounted"}
          ; you {mine ? `entered ${say(mine)}` : "left it uncounted"}.
        </p>
        <OptionButtons
          options={[
            theirs(say(conflict.stored)),
            toPlace(say(mine), conflict.placeId, conflict.stored),
          ]}
        />
      </Frame>
    );

  // Counted with no place, and it has one by now.
  const counted = conflict.places.filter((one) => one.answer);
  const others = places.filter(
    (one) =>
      !one.archived &&
      !conflict.places.some((other) => other.placeId === one.id) &&
      !placeItems.some(
        (kept) => kept.itemId === item.id && kept.placeId === one.id,
      ),
  );
  return (
    <Frame
      title={`${item.name} has a place now`}
      back={back}
      screen={`lugar de ${item.id} ${isElsewhere}`}
    >
      {conflict.places.map(({ placeId, answer }) => (
        <p key={placeId}>
          {answer
            ? `Already counted in ${nameOf(placeId)}: ${say(answer)}.`
            : `It is in ${nameOf(placeId)}, and it is not counted there yet.`}
        </p>
      ))}
      <p>
        You entered {mine && say(mine)} with no place.{" "}
        {isElsewhere
          ? "Where did you count it?"
          : "It was not added up, so it does not count twice."}
      </p>
      {isElsewhere ? (
        <OptionButtons
          key="onde"
          options={others.map((one) => toPlace(one.name, one.id, null))}
        />
      ) : (
        <OptionButtons
          key="qual"
          options={[
            theirs(
              counted.length > 0
                ? "It is the same, keep what is there"
                : "I will count it there",
            ),
            ...conflict.places.map(({ placeId, answer }) =>
              toPlace(
                answer
                  ? `Change to ${say(mine)} in ${nameOf(placeId)}`
                  : `Put ${say(mine)} in ${nameOf(placeId)}`,
                placeId,
                answer,
              ),
            ),
            ...(others.length > 0
              ? [
                  {
                    label: "I counted it somewhere else",
                    picked: false,
                    pick: () => setElsewhere(true),
                  },
                ]
              : []),
          ]}
        />
      )}
    </Frame>
  );
}
