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
import { changeAnswer, removePackage, undoAnswer } from "../actions.ts";
import { currentColumns, missingOf, rowOf, targetsOf } from "../changes.ts";
import { saveWeights } from "../draft.ts";
import type { StoredItem } from "../stored.ts";
import { KIND_LABELS, packageSentences } from "../summary.ts";
import type { AddPackageResult, ChangeResult } from "../types.ts";
import { AnotherPackage, PACKAGE_STEPS } from "./AnotherPackage.tsx";
import { AnswerScreen, BACK_TO_ITEM } from "./AnswerScreen.tsx";
import { Frame, Opening, Sentences, useHydrated } from "./Frame.tsx";
import { openStep } from "./openStep.ts";
import { useArchive } from "./useArchive.ts";

const OFFLINE =
  "Sem internet. Sua resposta não foi salva. Responda de novo quando ela voltar.";
const UNDO_OFFLINE =
  "Sem resposta da internet. Atualize a tela e confira se a resposta de antes voltou.";

type Saved = { status: ChangeResult["status"]; message: string };

export function ItemScreen({
  companyId,
  userId,
  item,
  children,
}: {
  companyId: string;
  userId: string;
  item: StoredItem;
  // What other modules know about it, after the answers.
  children?: React.ReactNode;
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
              ? () => removePackage({ ...ids, packageId: saved.packageId })
              : undefined,
          )
        }
      />
    );
  }

  if (target) {
    // What is weighed lives on the phone.
    if (!ready)
      return <Opening back={BACK_TO_ITEM}>Abrindo a pergunta…</Opening>;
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
      back={{
        label: "Insumos",
        href: `/empresa/${companyId}/insumos${fromMissing ? "?mostrar=falta" : ""}`,
      }}
      note={KIND_LABELS[item.kind]}
      screen="insumo"
      question={false}
    >
      {item.packages.length > 0 && (
        <Sentences sentences={packageSentences(item)} />
      )}
      <Rows label="Respostas">
        {targets.map((one) => (
          <Row
            key={one}
            onClick={() => openStep(one)}
            end={missing.includes(one) && <StatusBadge status="missing" />}
          >
            <RowAnswer {...rowOf(item, one)} />
          </Row>
        ))}
      </Rows>
      {children}
      <div className="flex flex-wrap justify-between gap-x-4">
        <Button variant="link" onClick={() => openStep("embalagem")}>
          {item.packages.length > 0 ? "Outra embalagem" : "Cadastrar embalagem"}
        </Button>
        <Button
          variant="dangerLink"
          loadingLabel="Arquivando…"
          onClick={() => archive(item.id)}
        >
          Arquivar insumo
        </Button>
      </div>
    </Frame>
  );
}
