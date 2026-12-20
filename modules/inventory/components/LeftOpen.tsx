"use client";

// A count that was left open: going on would mix two days, so someone decides.
import type { Back } from "@/components/ui/BackHeader";
import { Frame } from "@/modules/items/components/Frame";
import { OptionButtons } from "@/modules/items/components/questions";
import { formatDay } from "@/modules/purchases/text";

export function LeftOpen({
  date,
  today,
  progress,
  back,
  onGoOn,
  onChangeDay,
  onCancel,
}: {
  date: string;
  today: string;
  progress: string;
  back: Back;
  onGoOn: () => void;
  onChangeDay: () => void;
  onCancel: () => void;
}) {
  const day = formatDay(date, today);
  return (
    <Frame
      title={`A contagem de ${day} ficou aberta`}
      back={back}
      note={progress}
      screen="ficou aberta"
    >
      <p>
        O estoque já mudou desde esse dia. Se você contar agora, mistura os dois
        dias. O que você quer fazer?
      </p>
      <OptionButtons
        options={[
          {
            label: `Continuar, é do fim de ${day}`,
            line: "Só para colocar o que foi contado naquele dia.",
            picked: false,
            pick: onGoOn,
          },
          {
            label: "Mudar o dia",
            line: "Vou conferir de novo o que já está contado.",
            picked: false,
            pick: onChangeDay,
          },
          {
            label: "Cancelar esta contagem",
            line: "Para começar outra. Dá para desfazer.",
            picked: false,
            pick: onCancel,
          },
        ]}
      />
    </Frame>
  );
}
