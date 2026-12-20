"use client";

// Registers one item, one question per screen. The questions, their order and
// what each answer changes are in wizard.ts; this file only shows them.
//
// The steps run on the phone and need no connection; only saving does. Each
// answer is kept in the phone's storage, and the step is in the address
// (?passo=…), so the browser's back button goes to the question before.
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { BottomBar } from "@/components/ui/BottomBar";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Row, RowAnswer, Rows } from "@/components/ui/Rows";
import { StatusLine } from "@/components/ui/StatusLine";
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
  // Opened from another screen: "‹" goes back to `href`. Its draft is kept
  // apart, under `draft`, and the item is always a bought one. `save` saves it
  // and, when that is "ok", opens the next screen; `next` + the id of the item
  // is where it goes on if it had been saved before.
  origin?: {
    label: string;
    href: string;
    draft: string;
    next: string;
    save: (answers: Answers) => Promise<SaveItemResult>;
  };
};

const placeOf = ({ companyId, origin }: Props) =>
  origin
    ? { label: origin.label, href: origin.href }
    : { label: "Insumos", href: `/empresa/${companyId}/insumos` };

// The draft is on the phone, so the server cannot draw the first question.
// Until the page can answer, it says so instead of showing dead buttons.
export function ItemWizard(props: Props) {
  if (!useHydrated())
    return <Opening back={placeOf(props)}>Abrindo o cadastro…</Opening>;
  return <Wizard {...props} />;
}

function Wizard(props: Props) {
  const { companyId, userId, names, origin } = props;
  const place = placeOf(props);
  const toast = useToast();
  const params = useSearchParams();
  const wanted = params.get("passo");
  // What was searched for before coming here.
  const [searched] = useState(params.get("nome") ?? "");
  const [draft] = useState(() => loadDraft(userId, companyId, origin?.draft));
  const [answers, setAnswers] = useState(() => draft ?? newDraft(searched));
  // Shown until the first answer of this visit.
  const [resumed, setResumed] = useState(draft !== null && draft.name !== "");
  const [result, setResult] = useState<SaveItemResult | null>(null);

  const step = openStep(answers, wanted);
  const correcting = wanted === "corrigir" && nextStep(answers) === "conferir";
  const screen = correcting ? "corrigir" : step;

  function open(to: Step | "corrigir") {
    window.history.pushState(null, "", `?passo=${to}`);
  }

  // Half an answer: kept, with nothing else on the screen changing.
  function keepTyping(next: Answers) {
    setAnswers(next);
    saveDraft(userId, companyId, next, origin?.draft);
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
    go(newDraft(searched), "nome");
    toast({ message: "Cadastro novo.", undo: () => go(old) });
  }

  async function save() {
    let saved: SaveItemResult;
    try {
      saved = await (origin
        ? origin.save(answers)
        : saveItem({ companyId, answers }));
    } catch {
      saved = { status: "error", message: OFFLINE };
    }
    setResult(saved);
    // Saved, now or before: the draft has done its job.
    if (saved.status === "ok" || saved.status === "already-saved")
      saveDraft(userId, companyId, null, origin?.draft);
  }

  if (result?.status === "ok" && origin)
    return <Opening back={place}>Salvo. Abrindo…</Opening>;

  if (result?.status === "ok" || result?.status === "already-saved") {
    const different = result.status === "already-saved";
    return (
      <Frame
        title={different ? "Esse já estava salvo" : "Pronto"}
        back={place}
        screen={result.status}
      >
        <StatusLine tone={different ? "danger" : "ok"}>
          {result.message}
        </StatusLine>
        {different && (
          <>
            <p>O que ficou salvo:</p>
            <Sentences large sentences={result.saved} />
            <p>
              Se não estiver certo, arquive esse insumo na lista e cadastre de
              novo.
            </p>
          </>
        )}
        <BottomBar>
          {origin ? (
            <ButtonLink href={origin.next + answers.id}>Continuar</ButtonLink>
          ) : answers.kind === "prepared" && !different ? (
            <>
              <ButtonLink href={`${place.href}/${answers.id}/receita`}>
                Montar a receita
              </ButtonLink>
              <Button variant="secondary" onClick={() => go(newDraft())}>
                Cadastrar outro
              </Button>
            </>
          ) : (
            <>
              <Button onClick={() => go(newDraft())}>Cadastrar outro</Button>
              <ButtonLink href={place.href} variant="secondary">
                Ver a lista
              </ButtonLink>
            </>
          )}
        </BottomBar>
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
      back={back ? { label: "Voltar", onClick: () => open(back) } : place}
      step={correcting ? 6 : stepNumber(step)}
      screen={screen}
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
          nameOnly={origin !== undefined}
          resale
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
        <Sentences large sentences={itemSentences(item.value)} />
      ) : (
        <StatusLine tone="danger">{item.message}</StatusLine>
      )}
      <BottomBar>
        {result && result.status !== "ok" && (
          <StatusLine tone="danger">{result.message}</StatusLine>
        )}
        {result?.status === "unusable" ? (
          <Button onClick={onStartOver}>Começar de novo</Button>
        ) : (
          <Button disabled={!armed} onClick={onSave}>
            Está certo
          </Button>
        )}
        <Button variant="secondary" onClick={onCorrect}>
          Corrigir
        </Button>
      </BottomBar>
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
    <Rows label="Respostas">
      {answerLines(answers).map((line) => (
        <Row key={line.step} onClick={() => open(line.step)}>
          <RowAnswer label={line.question} answer={line.answer} />
        </Row>
      ))}
    </Rows>
  );
}
