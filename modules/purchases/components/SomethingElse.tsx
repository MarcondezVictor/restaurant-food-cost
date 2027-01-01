"use client";

// Something that is not in the list of the supplier yet. The first two go
// through the screens of the supplier and come back with the line open.
import { useRouter } from "next/navigation";
import type { Back } from "@/components/ui/BackHeader";
import { Frame } from "@/modules/items/components/Frame";
import { OptionButtons } from "@/modules/items/components/questions";

export function SomethingElse({
  path,
  back,
  onOther,
}: {
  // Of this invoice.
  path: string;
  back: Back;
  onOther: () => void;
}) {
  const router = useRouter();
  return (
    <Frame title="What else came?" back={back} screen="outra">
      <OptionButtons
        options={[
          {
            label: "An ingredient already added",
            line: "goes on the list of this supplier",
            picked: false,
            pick: () => router.push(`${path}/colocar`),
          },
          {
            label: "A new ingredient",
            line: "add it and come back to the invoice",
            picked: false,
            pick: () => router.push(`${path}/insumo-novo`),
          },
          {
            label: "Not an ingredient",
            line: "cleaning, disposables",
            picked: false,
            pick: onOther,
          },
        ]}
      />
    </Frame>
  );
}
