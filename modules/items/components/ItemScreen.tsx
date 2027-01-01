"use client";

// A saved item: its answers, one per line, each opening its question alone.
// Every answer is saved on its own, as soon as it is given. The question is
// in the address (?passo=…), so the list can open one directly.
import { useSearchParams } from "next/navigation";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Row, RowAnswer, Rows } from "@/components/ui/Rows";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { StatusLine } from "@/components/ui/StatusLine";
import { useToast } from "@/components/ui/Toast";
import { changeAnswer, removePackages, undoAnswer } from "../actions.ts";
import {
  currentColumns,
  missingOf,
  packageOf,
  rowOf,
  targetsOf,
  type Target,
} from "../changes.ts";
import { saveWeights } from "../draft.ts";
import type { StoredItem } from "../stored.ts";
import { KIND_LABELS, packageSentences } from "../summary.ts";
import type { AddPackageResult, ChangeResult, Undo } from "../types.ts";
import { AnotherPackage, PACKAGE_STEPS } from "./AnotherPackage.tsx";
import { AnswerScreen, BACK_TO_ITEM } from "./AnswerScreen.tsx";
import { Frame, Opening, Sentences, useHydrated } from "./Frame.tsx";
import { openStep } from "./openStep.ts";
import {
  InUse,
  Packages,
  Removed,
  REMOVED_STEP,
  usedPackage,
} from "./Packages.tsx";
import { useArchive } from "./useArchive.ts";

const OFFLINE =
  "No internet. Your answer was not saved. Answer again when it is back.";
const UNDO_OFFLINE =
  "No answer from the internet. Refresh the page and check if the answer from before is back.";

type Saved = { status: ChangeResult["status"]; message: string };

export function ItemScreen({
  companyId,
  userId,
  item,
  packageNotes,
  top,
  noteAfter,
  children,
}: {
  companyId: string;
  userId: string;
  item: StoredItem;
  // What happens elsewhere if a package is taken out, by package.
  packageNotes: Record<string, string>;
  // What other modules know about it, before and after the answers.
  top?: React.ReactNode;
  children?: React.ReactNode;
  // What a saved answer changes elsewhere, said with "Saved.".
  noteAfter?: (change: Undo) => string | null;
}) {
  const params = useSearchParams();
  const ready = useHydrated();
  const toast = useToast();
  const { archive } = useArchive(companyId);
  // Came from the list of what is missing: goes back to it.
  const [fromMissing] = useState(params.get("de") === "falta");
  const [error, setError] = useState<{ step: string; message: string }>();
  const saving = useRef(false);

  const step = params.get("passo") ?? "";
  const targets = targetsOf(item);
  const target = step.startsWith("perda-")
    ? "perda"
    : targets.find((one) => one === step);
  const ids = { companyId, itemId: item.id };

  // One save at a time. After it the person is back at the item, with the
  // result in a toast; an error stays under the question, with the answer.
  async function save<T extends Saved>(
    call: () => Promise<T | { status: "error"; message: string }>,
    undoOf: (saved: T) => (() => Promise<Saved>) | undefined,
  ) {
    if (saving.current) return;
    saving.current = true;
    setError(undefined);
    let saved: T | { status: "error"; message: string };
    try {
      saved = await call();
    } catch {
      saved = { status: "error", message: OFFLINE };
    }
    saving.current = false;
    if (saved.status === "error") {
      setError({ step, message: saved.message });
      return;
    }
    openStep(null);
    if (saved.status === "conflict") {
      toast({ tone: "danger", message: saved.message });
      return;
    }
    const back = undoOf(saved as T);
    toast({ message: saved.message, undo: back && (() => void undo(back)) });
  }

  async function undo(call: () => Promise<Saved>) {
    const undone = await call().catch((): Saved => ({
      status: "error",
      message: UNDO_OFFLINE,
    }));
    toast({
      message: undone.message,
      tone: undone.status === "ok" ? "ok" : "danger",
    });
  }

  const message = error?.step === step && (
    <StatusLine tone="danger">{error.message}</StatusLine>
  );

  if (PACKAGE_STEPS.includes(step)) {
    return (
      <AnotherPackage
        ids={ids}
        item={item}
        step={step}
        message={message}
        openStep={openStep}
        onSave={(add) =>
          save<AddPackageResult>(add, (saved) =>
            saved.status === "ok"
              ? () => removePackages({ ...ids, packageIds: [saved.packageId] })
              : undefined,
          )
        }
      />
    );
  }

  if (target) {
    // What is weighed lives on the phone.
    if (!ready)
      return <Opening back={BACK_TO_ITEM}>Opening the question…</Opening>;
    const seen = currentColumns(item, target);
    return (
      <AnswerScreen
        // Another stored answer is another question to open: the answer on
        // the screen is always the one the change is compared with.
        key={`${target} ${JSON.stringify(seen)}`}
        item={item}
        userId={userId}
        target={target}
        step={step}
        message={message}
        onSave={(answer) =>
          save<ChangeResult>(
            async () => {
              const saved = await changeAnswer({
                ...ids,
                target,
                seen,
                answer,
              });
              const note =
                saved.status === "ok" && saved.undo && noteAfter?.(saved.undo);
              return note
                ? { ...saved, message: `${saved.message} ${note}` }
                : saved;
            },
            (saved) => {
              if (target === "perda") saveWeights(userId, item.id, null);
              const change = saved.status === "ok" ? saved.undo : undefined;
              return change && (() => undoAnswer({ ...ids, ...change }));
            },
          )
        }
      />
    );
  }

  if (step === REMOVED_STEP) return <Removed ids={ids} item={item} />;
  const used = usedPackage(item, step);
  if (used)
    return <InUse ids={ids} item={item} used={used} notes={packageNotes} />;

  const missing = missingOf(item).map((one) => one.target);
  const answer = (one: Target) => (
    <Row
      key={one}
      onClick={() => openStep(one)}
      end={missing.includes(one) && <StatusBadge status="missing" />}
    >
      <RowAnswer {...rowOf(item, one)} />
    </Row>
  );
  return (
    <Frame
      title={item.name}
      back={{
        label: "Ingredients",
        href: `/empresa/${companyId}/insumos${fromMissing ? "?mostrar=falta" : ""}`,
      }}
      note={KIND_LABELS[item.kind]}
      screen="insumo"
      question={false}
    >
      {top}
      {item.packages.length > 0 && (
        <Sentences sentences={packageSentences(item)} />
      )}
      <Rows label="Answers">
        {targets.filter((one) => !packageOf(one)).map(answer)}
      </Rows>
      <Packages
        ids={ids}
        item={item}
        notes={packageNotes}
        row={(id) => answer(`quanto-${id}`)}
      />
      {children}
      <div className="flex justify-end">
        <Button
          variant="dangerLink"
          loadingLabel="Archiving…"
          onClick={() => archive(item.id)}
        >
          Archive ingredient
        </Button>
      </div>
    </Frame>
  );
}
