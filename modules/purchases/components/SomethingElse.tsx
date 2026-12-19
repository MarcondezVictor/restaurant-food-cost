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
    <Frame title="O que mais veio?" back={back} screen="outra">
      <OptionButtons
        options={[
          {
            label: "Um insumo que já cadastrei",
            line: "entra na lista deste fornecedor",
            picked: false,
            pick: () => router.push(`${path}/colocar`),
          },
          {
            label: "Um insumo novo",
            line: "cadastra e volta para a nota",
            picked: false,
            pick: () => router.push(`${path}/insumo-novo`),
          },
          {
            label: "Não é insumo",
            line: "limpeza, descartáveis",
            picked: false,
            pick: onOther,
          },
        ]}
      />
    </Frame>
  );
}
