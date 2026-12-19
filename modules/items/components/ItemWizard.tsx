"use client";

// Registers one item, one question per screen. The questions, their order and
// what each answer changes are in wizard.ts; this file only shows them.
//
// The steps run on the phone and need no connection; only saving does. Each
// answer is kept in the phone's storage, and the step is in the address
// (?passo=…), so the browser's back button goes to the question before.
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { Button, ButtonLink } from "@/components/ui/Button";
import { StatusLine } from "@/components/ui/StatusLine";
import { TextLink } from "@/components/ui/TextLink";
import { useToast } from "@/components/ui/Toast";
import { saveItem } from "../actions.ts";
import { loadDraft, newDraft, saveDraft } from "../draft.ts";
import { answerLines, itemSentences, questionOf } from "../summary.ts";
import type { SaveItemResult } from "../types.ts";
import {
  nextStep,
  openStep,
  previousStep,
  stepNumber,
  toNewItem,
  type Answers,
  type Step,
} from "../wizard.ts";
import { Frame, Opening, Sentences, useHydrated } from "./Frame.tsx";
import { Question, type Go } from "./ItemQuestions.tsx";
import { useArmed } from "./questions.tsx";

const OFFLINE =
  "Sem internet. Suas respostas estão guardadas neste celular. Toque em “Está certo” de novo quando ela voltar.";

type Props = {
  companyId: string;
  userId: string;
  // Active items, to warn about a repeated name at the first question.
  names: { id: string; name: string }[];
};

// The draft is on the phone, so the server cannot draw the first question.
// Until the page can answer, it says so instead of showing dead buttons.
export function ItemWizard(props: Props) {
  if (!useHydrated()) return <Opening>Abrindo o cadastro…</Opening>;
  return <Wizard {...props} />;
}

function Wizard({ companyId, userId, names }: Props) {
  const toast = useToast();
  const wanted = useSearchParams().get("passo");
  const [answers, setAnswers] = useState(
    () => loadDraft(userId, companyId) ?? newDraft(),
  );
  // Shown until the first answer of this visit.
  const [resumed, setResumed] = useState(answers.name !== "");
  const [result, setResult] = useState<SaveItemResult | null>(null);

  const listHref = `/empresa/${companyId}/insumos`;
  const step = openStep(answers, wanted);
  const correcting = wanted === "corrigir" && nextStep(answers) === "conferir";
  const screen = correcting ? "corrigir" : step;

  function open(to: Step | "corrigir") {
    window.history.pushState(null, "", `?passo=${to}`);
  }

  // Half an answer: kept, with nothing else on the screen changing.
  function keepTyping(next: Answers) {
    setAnswers(next);
    saveDraft(userId, companyId, next);
  }

  function keep(next: Answers) {
    keepTyping(next);
    setResult(null);
    setResumed(false);
  }

  const go: Go = (next, to = nextStep(next)) => {
    keep(next);
    open(to);
  };

  function startOver() {
    const old = answers;
    go(newDraft());
    toast({ message: "Cadastro novo.", undo: () => go(old) });
  }

  async function save() {
    let saved: SaveItemResult;
    try {
      saved = await saveItem({ companyId, answers });
    } catch {
      saved = { status: "error", message: OFFLINE };
    }
    setResult(saved);
    // Saved, now or before: the draft has done its job.
    if (saved.status === "ok" || saved.status === "already-saved")
      saveDraft(userId, companyId, null);
  }

  if (result?.status === "ok" || result?.status === "already-saved") {
    const different = result.status === "already-saved";
    return (
      <Frame
        title={different ? "Esse já estava salvo" : "Pronto"}
        screen={result.status}
      >
        <StatusLine tone={different ? "danger" : "ok"}>
          {result.message}
        </StatusLine>
        {different && (
          <>
            <p>O que ficou salvo:</p>
            <Sentences sentences={result.saved} />
            <p>
              Se não estiver certo, arquive esse insumo na lista e cadastre de
              novo.
            </p>
          </>
        )}
        <Button onClick={() => go(newDraft())}>Cadastrar outro</Button>
        <ButtonLink href={listHref} variant="secondary">
          Ver a lista
        </ButtonLink>
      </Frame>
    );
  }

  const back = correcting ? "conferir" : previousStep(answers, step);
  // The same draft may already be in the list, if the answer to the first
  // save was lost on the way.
  const taken = names
    .filter((one) => one.id !== answers.id)
    .map((one) => one.name);

  return (
    <Frame
      title={
        correcting ? "O que você quer corrigir?" : questionOf(answers, step)
      }
      progress={`Novo insumo · ${correcting ? 6 : stepNumber(step)} de 6`}
      screen={screen}
      footer={
        back ? (
          <Button variant="secondary" onClick={() => open(back)}>
            Voltar
          </Button>
        ) : (
          <TextLink href={listHref}>Voltar para a lista</TextLink>
        )
      }
    >
      {resumed && (
        <div className="flex flex-col gap-3 rounded-card border border-border bg-surface p-4">
          <p>Continuando o cadastro de “{answers.name}”.</p>
          <Button variant="secondary" onClick={startOver}>
            Começar de novo
          </Button>
        </div>
      )}
      {correcting ? (
        <Corrections answers={answers} open={open} />
      ) : step === "conferir" ? (
        <Check
          answers={answers}
          result={result}
          onSave={save}
          onCorrect={() => open("corrigir")}
          onStartOver={startOver}
        />
      ) : (
        <Question
          step={step}
          answers={answers}
          taken={taken}
          go={go}
          keepTyping={keepTyping}
        />
      )}
    </Frame>
  );
}

// ---------------------------------------------------------------------------
// 6. The check, and "Corrigir"
// ---------------------------------------------------------------------------

function Check({
  answers,
  result,
  onSave,
  onCorrect,
  onStartOver,
}: {
  answers: Answers;
  result: SaveItemResult | null;
  onSave: () => Promise<void>;
  onCorrect: () => void;
  onStartOver: () => void;
}) {
  const armed = useArmed();
  const item = toNewItem(answers);
  return (
    <>
      {item.ok ? (
        <Sentences sentences={itemSentences(item.value)} />
      ) : (
        <StatusLine tone="danger">{item.message}</StatusLine>
      )}
      {result?.status === "unusable" ? (
        <Button onClick={onStartOver}>Começar de novo</Button>
      ) : (
        <Button disabled={!armed} onClick={onSave}>
          Está certo
        </Button>
      )}
      {result && result.status !== "ok" && (
        <StatusLine tone="danger">{result.message}</StatusLine>
      )}
      <Button variant="secondary" onClick={onCorrect}>
        Corrigir
      </Button>
    </>
  );
}

function Corrections({
  answers,
  open,
}: {
  answers: Answers;
  open: (step: Step) => void;
}) {
  return (
    <ul className="flex flex-col gap-3">
      {answerLines(answers).map((line) => (
        <li key={line.step}>
          <button
            type="button"
            onClick={() => open(line.step)}
            className="flex min-h-tap w-full flex-col items-start rounded-control border border-control px-4 py-2 text-left text-body focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fg"
          >
            <span className="break-words text-muted">{line.question}</span>
            <span className="font-semibold break-words">{line.answer}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
