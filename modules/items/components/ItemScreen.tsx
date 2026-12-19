"use client";

// A saved item: its answers, one per line, each opening its question alone.
// Every answer is saved on its own, as soon as it is given. The question is
// in the address (?passo=…), so the list can open one directly.
import { useSearchParams } from "next/navigation";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { StatusLine } from "@/components/ui/StatusLine";
import { TextLink } from "@/components/ui/TextLink";
import { useToast } from "@/components/ui/Toast";
import { changeAnswer, removePackage, undoAnswer } from "../actions.ts";
import {
  answerFor,
  currentColumns,
  missingOf,
  questionFor,
  targetsOf,
} from "../changes.ts";
import { saveWeights } from "../draft.ts";
import type { StoredItem } from "../stored.ts";
import { itemSentences, KIND_LABELS } from "../summary.ts";
import type { AddPackageResult, ChangeResult } from "../types.ts";
import { AnotherPackage, PACKAGE_STEPS } from "./AnotherPackage.tsx";
import { AnswerScreen } from "./AnswerScreen.tsx";
import { Frame, Opening, Sentences, useHydrated } from "./Frame.tsx";
import { openStep } from "./openStep.ts";

const OFFLINE =
  "Sem internet. Sua resposta não foi salva. Responda de novo quando ela voltar.";
const UNDO_OFFLINE =
  "Sem resposta da internet. Atualize a tela e confira se a resposta de antes voltou.";

type Saved = { status: ChangeResult["status"]; message: string };

export function ItemScreen({
  companyId,
  userId,
  item,
}: {
  companyId: string;
  userId: string;
  item: StoredItem;
}) {
  const params = useSearchParams();
  const ready = useHydrated();
  const toast = useToast();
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
        onSave={(add) =>
          save<AddPackageResult>(add, (saved) =>
            saved.status === "ok"
              ? () => removePackage({ ...ids, packageId: saved.packageId })
              : undefined,
          )
        }
      />
    );
  }

  if (target) {
    // What is weighed lives on the phone.
    if (!ready) return <Opening>Abrindo a pergunta…</Opening>;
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
            () => changeAnswer({ ...ids, target, seen, answer }),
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

  const missing = missingOf(item).map((one) => one.target);
  return (
    <Frame
      title={item.name}
      // At the top: the toast with the result covers the end of the screen.
      above={
        <TextLink
          href={`/empresa/${companyId}/insumos${fromMissing ? "?mostrar=falta" : ""}`}
        >
          Voltar para a lista
        </TextLink>
      }
      progress={KIND_LABELS[item.kind]}
      screen="insumo"
      // Room to scroll the last button out from under the toast.
      footer={<div aria-hidden className="h-20" />}
    >
      <Sentences sentences={itemSentences(item)} />
      <p className="text-muted">Toque numa resposta para mudar.</p>
      <ul aria-label="Respostas" className="flex flex-col gap-3">
        {targets.map((one) => (
          <li key={one}>
            <button
              type="button"
              onClick={() => openStep(one)}
              className="flex min-h-tap w-full flex-col items-start gap-1 rounded-control border border-control px-4 py-2 text-left text-body focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fg"
            >
              <span className="break-words text-muted">
                {questionFor(item, one)}
              </span>
              <span className="flex flex-wrap items-center gap-2 font-semibold break-words">
                {missing.includes(one) && <StatusBadge status="missing" />}
                {answerFor(item, one)}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <Button variant="secondary" onClick={() => openStep("embalagem")}>
        {item.packages.length > 0
          ? "Cadastrar outra embalagem"
          : "Cadastrar embalagem"}
      </Button>
    </Frame>
  );
}
