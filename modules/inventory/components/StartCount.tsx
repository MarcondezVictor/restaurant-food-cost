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
  const back = { label: "Stock", href: list };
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
        message: "No internet. Try again when it is back.",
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
    <Frame
      title="The stock is for the end of which day?"
      back={back}
      screen="dia"
    >
      <OptionButtons
        options={[
          {
            label: `Today, ${formatDay(today, today)}`,
            line: "The house is closed. What came today is on the shelf.",
            picked: false,
            off: taken.today !== null,
            pick: () => void start(today),
          },
          {
            label: `Yesterday, ${formatDay(yesterday, today)}`,
            line: "Not open yet, or it is past midnight. What comes today is for later.",
            picked: false,
            off: taken.yesterday !== null,
            pick: () => void start(yesterday),
          },
        ]}
      />
      {busy && (
        <p role="status" className="text-muted">
          Opening the count…
        </p>
      )}
      {failure && <StatusLine tone="danger">{failure.message}</StatusLine>}
      {failure?.id && (
        <TextLink href={`${list}/${failure.id}`}>Open that count</TextLink>
      )}
      {!failure &&
        used.map(({ date, countId }) => (
          <div key={date}>
            <p>
              There is already a count for the end of {formatDay(date, today)}.
            </p>
            <TextLink href={`${list}/${countId}`}>Open that count</TextLink>
          </div>
        ))}
      <p className="text-muted">
        Count with the house closed: what goes out during the count spoils the
        result.
      </p>
    </Frame>
  );
}
