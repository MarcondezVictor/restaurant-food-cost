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
      title={`The count of ${day} was left open`}
      back={back}
      note={progress}
      screen="ficou aberta"
    >
      <p>
        The stock has changed since that day. Counting now mixes the two days.
        What do you want to do?
      </p>
      <OptionButtons
        options={[
          {
            label: `Go on, it is for the end of ${day}`,
            line: "Only to add what was counted on that day.",
            picked: false,
            pick: onGoOn,
          },
          {
            label: "Change the day",
            line: "I will check again what is already counted.",
            picked: false,
            pick: onChangeDay,
          },
          {
            label: "Cancel this count",
            line: "To start another one. It can be undone.",
            picked: false,
            pick: onCancel,
          },
        ]}
      />
    </Frame>
  );
}
