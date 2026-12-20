"use client";

// Which day the stock is from, and the count opens.
import { useRouter } from "next/navigation";
import { useState } from "react";
import { StatusLine } from "@/components/ui/StatusLine";
import { TextLink } from "@/components/ui/TextLink";
import { useToast } from "@/components/ui/Toast";
import { Frame, Opening, useHydrated } from "@/modules/items/components/Frame";
import { OptionButtons } from "@/modules/items/components/questions";
import { newId } from "@/modules/items/draft";
import { dayBefore } from "@/modules/purchases/rules";
import { formatDay } from "@/modules/purchases/text";
import { startCount } from "../actions.ts";
import type { StartResult } from "../types.ts";

export function StartCount(props: {
  companyId: string;
  today: string;
  // The count that each day already has.
  taken: { today: string | null; yesterday: string | null };
}) {
  const { companyId, today, taken } = props;
  const list = `/empresa/${companyId}/estoque`;
  const back = { label: "Estoque", href: list };
  const router = useRouter();
  const toast = useToast();
  const [id] = useState(newId);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] =
    useState<Extract<StartResult, { status: "error" }>>();

  if (!useHydrated()) return <Opening back={back}>Abrindo…</Opening>;

  async function start(date: string) {
    if (busy) return;
    setBusy(true);
    setFailure(undefined);
    const result = await startCount({ companyId, id, date }).catch(
      (): StartResult => ({
        status: "error",
        message: "Sem internet. Tente de novo quando ela voltar.",
      }),
    );
    if (result.status === "error") {
      setFailure(result);
      setBusy(false);
      return;
    }
    if (result.message) toast({ message: result.message });
    router.replace(`${list}/${result.id}`);
  }

  const yesterday = dayBefore(today);
  const used = (
    [
      [yesterday, taken.yesterday],
      [today, taken.today],
    ] as const
  ).flatMap(([date, countId]) => (countId ? [{ date, countId }] : []));

  return (
    <Frame title="O estoque é do fim de qual dia?" back={back} screen="dia">
      <OptionButtons
        options={[
          {
            label: `Hoje, ${formatDay(today, today)}`,
            line: "A casa já fechou. O que chegou hoje já está na prateleira.",
            picked: false,
            off: taken.today !== null,
            pick: () => void start(today),
          },
          {
            label: `Ontem, ${formatDay(yesterday, today)}`,
            line: "Ainda não abriu, ou já passou da meia-noite. O que chegar hoje fica para depois.",
            picked: false,
            off: taken.yesterday !== null,
            pick: () => void start(yesterday),
          },
        ]}
      />
      {busy && (
        <p role="status" className="text-muted">
          Abrindo a contagem…
        </p>
      )}
      {failure && <StatusLine tone="danger">{failure.message}</StatusLine>}
      {failure?.id && (
        <TextLink href={`${list}/${failure.id}`}>Abrir essa contagem</TextLink>
      )}
      {!failure &&
        used.map(({ date, countId }) => (
          <div key={date}>
            <p>Já existe uma contagem do fim de {formatDay(date, today)}.</p>
            <TextLink href={`${list}/${countId}`}>Abrir essa contagem</TextLink>
          </div>
        ))}
      <p className="text-muted">
        Conte com a casa fechada: o que sai durante a contagem atrapalha o
        resultado.
      </p>
    </Frame>
  );
}
