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
    answer ? answerText(answer, item) : "Deixar sem contar";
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
    places.find((one) => one.id === placeId)?.name ?? "outro lugar";
  const here = conflict.placeId ? ` em ${nameOf(conflict.placeId)}` : "";

  if (conflict.why === "unit")
    return (
      <Frame
        title={`A medida de ${name} mudou`}
        back={back}
        screen={`medida ${item.id}`}
      >
        <p>
          Ela mudou enquanto você contava, e o que você colocou não entrou.
          Conte esse insumo de novo.
        </p>
        <OptionButtons options={[theirs("Entendi")]} />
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
            Isso ficou neste celular, e a contagem fechou com outra resposta. Se
            a sua está certa, diga por quê.
          </p>
        }
        keep={theirs(
          `Deixar ${conflict.stored ? say(conflict.stored) : "sem contar"}`,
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
        title="Qual está certo?"
        back={back}
        note={item.name}
        screen={`conflito ${item.id}`}
      >
        <p>
          Outra pessoa já respondeu {name}
          {here}. {conflict.stored ? "Ela colocou" : "Ela deixou"}{" "}
          {conflict.stored ? say(conflict.stored) : "sem contar"}, você{" "}
          {mine ? `colocou ${say(mine)}` : "deixou sem contar"}.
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
      title={`${item.name} já tem lugar`}
      back={back}
      screen={`lugar de ${item.id} ${isElsewhere}`}
    >
      {conflict.places.map(({ placeId, answer }) => (
        <p key={placeId}>
          {answer
            ? `Já contado em ${nameOf(placeId)}: ${say(answer)}.`
            : `Fica em ${nameOf(placeId)}, e lá ainda falta contar.`}
        </p>
      ))}
      <p>
        Você colocou {mine && say(mine)} sem lugar.{" "}
        {isElsewhere
          ? "Onde você contou?"
          : "Isso não foi somado, para não contar duas vezes."}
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
                ? "É a mesma coisa, vale o que já está"
                : "Vou contar lá",
            ),
            ...conflict.places.map(({ placeId, answer }) =>
              toPlace(
                answer
                  ? `Trocar por ${say(mine)} em ${nameOf(placeId)}`
                  : `Colocar ${say(mine)} em ${nameOf(placeId)}`,
                placeId,
                answer,
              ),
            ),
            ...(others.length > 0
              ? [
                  {
                    label: "Contei em outro lugar",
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
