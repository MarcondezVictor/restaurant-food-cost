"use client";

// Registers one item, one question per screen. The questions, their order and
// what each answer changes are in wizard.ts; this file only shows them.
//
// The steps run on the phone and need no connection; only saving does. Each
// answer is kept in the phone's storage, and the step is in the address
// (?passo=…), so the browser's back button goes to the question before.
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Button, ButtonLink } from "@/components/ui/Button";
import { ChoiceList } from "@/components/ui/ChoiceList";
import { Field } from "@/components/ui/Field";
import { StatusLine } from "@/components/ui/StatusLine";
import { TextLink } from "@/components/ui/TextLink";
import { useToast } from "@/components/ui/Toast";
import { saveItem } from "../actions.ts";
import { loadDraft, newDraft, saveDraft } from "../draft.ts";
import {
  answerLines,
  BASE_OPTIONS,
  itemSentences,
  KIND_LABELS,
  levelOf,
  LOSS_UNKNOWN,
  LOOSE_LABELS,
  PRODUCT_ITSELF,
  questionOf,
  RECIPE_LABELS,
} from "../summary.ts";
import { isSameName, PACKAGE_OPTIONS, understoodPair } from "../text.ts";
import type { BaseUnit, ItemKind, SaveItemResult } from "../types.ts";
import {
  answerBaseUnit,
  answerInside,
  answerKind,
  answerLoss,
  answerPackage,
  answerQuantity,
  checkItemName,
  checkPackageName,
  checkPercent,
  checkQuantity,
  checkWeighing,
  MAX_LEVELS,
  MAX_TYPED,
  nextStep,
  openStep,
  previousStep,
  quantityUnits,
  stepNumber,
  toNewItem,
  type Answers,
  type Step,
} from "../wizard.ts";
import {
  NumberQuestion,
  OptionButtons,
  PackageNameQuestion,
  Understood,
  useArmed,
  type Option,
} from "./questions.tsx";

const OFFLINE =
  "Sem internet. Suas respostas estão guardadas neste celular. Toque em “Está certo” de novo quando ela voltar.";

type Props = {
  companyId: string;
  userId: string;
  // Active items, to warn about a repeated name at the first question.
  names: { id: string; name: string }[];
};

const never = () => () => {};

// The draft is on the phone, so the server cannot draw the first question.
// Until the page can answer, it says so instead of showing dead buttons.
export function ItemWizard(props: Props) {
  const ready = useSyncExternalStore(
    never,
    () => true,
    () => false,
  );
  if (!ready) {
    return (
      <main
        aria-busy="true"
        className="mx-auto flex w-full max-w-md flex-col gap-6 px-gutter py-6"
      >
        <p role="status" className="text-muted">
          Abrindo o cadastro…
        </p>
      </main>
    );
  }
  return <Wizard {...props} />;
}

// What the questions need to move on. `to` opens a step other than the next
// open question.
type Go = (answers: Answers, to?: Step) => void;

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

// Title, progress and "Voltar". `screen` changes with each question: the page
// goes back to the top, and the title takes the focus when nothing else has
// it, so a screen reader reads the new question.
function Frame({
  title,
  progress,
  screen,
  footer,
  children,
}: {
  title: string;
  progress?: string;
  screen: string;
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    window.scrollTo(0, 0);
    if (document.activeElement === document.body)
      heading.current?.focus({ preventScroll: true });
  }, [screen]);

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-6 px-gutter py-6">
      <div className="flex flex-col gap-1">
        {progress && <p className="text-body text-muted">{progress}</p>}
        <h1
          ref={heading}
          tabIndex={-1}
          className="text-title font-semibold break-words outline-none"
        >
          {title}
        </h1>
      </div>
      <div key={screen} className="flex flex-col gap-6">
        {children}
      </div>
      {footer}
    </main>
  );
}

function Sentences({ sentences }: { sentences: readonly string[] }) {
  return (
    <ul className="flex flex-col gap-2 text-subtitle">
      {sentences.map((sentence) => (
        <li key={sentence} className="break-words">
          {sentence}
        </li>
      ))}
    </ul>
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

// ---------------------------------------------------------------------------
// 1 to 5. The questions
// ---------------------------------------------------------------------------

type QuestionProps = {
  step: Step;
  answers: Answers;
  go: Go;
  keepTyping: (answers: Answers) => void;
};

function Question(props: QuestionProps & { taken: string[] }) {
  const { step, answers, go } = props;
  const bought = answers.kind === "purchased";

  if (step === "nome") return <NameQuestion {...props} />;

  if (step === "receita") {
    return (
      <OptionButtons
        options={(Object.keys(RECIPE_LABELS) as BaseUnit[]).map((unit) => ({
          label: RECIPE_LABELS[unit],
          picked: answers.baseUnit === unit,
          pick: () => go(answerBaseUnit(answers, unit)),
        }))}
      />
    );
  }

  if (step === "peso") {
    return (
      <NumberQuestion
        label="Peso ou volume de 1 unidade"
        hint={
          bought
            ? "Olhe na embalagem ou pese uma. Serve para quando você compra por quilo."
            : "Pese uma."
        }
        units={["g", "kg", "ml", "L"]}
        before={answers.unitSize}
        check={checkQuantity}
        onAnswer={(typed) =>
          go({ ...answers, unitSize: { known: true, ...typed } })
        }
        onUnknown={() => go({ ...answers, unitSize: { known: false } })}
      />
    );
  }

  if (step === "chegada" || step.startsWith("dentro-"))
    return (
      <>
        {step === "chegada" && bought && (
          <p className="text-muted">
            O peso muda toda vez, como cacho, peça ou caixa de carne? Escolha
            Solto.
          </p>
        )}
        <PackageQuestion {...props} />
      </>
    );

  if (step.startsWith("quanto-")) {
    const at = levelOf(step);
    const units = quantityUnits(answers, at);
    return (
      <NumberQuestion
        label="Quantidade"
        hint={
          units[0] === "un"
            ? "Olhe na embalagem ou conte."
            : bought
              ? "Olhe na embalagem. Se muda toda vez, volte e escolha Solto."
              : "Pese ou meça um cheio."
        }
        units={units}
        before={answers.levels[at].quantity}
        check={checkQuantity}
        onAnswer={(typed) =>
          go(answerQuantity(answers, at, { known: true, ...typed }))
        }
        onUnknown={() => go(answerQuantity(answers, at, { known: false }))}
      />
    );
  }

  if (step === "contagem") {
    const options: Option[] = answers.levels.map((level, at) => ({
      label: level.name,
      picked: answers.count === at,
      pick: () => go({ ...answers, count: at }),
    }));
    options.push({
      label: BASE_OPTIONS[answers.baseUnit ?? "un"],
      picked: answers.count === "base",
      pick: () => go({ ...answers, count: "base" }),
    });
    return <OptionButtons options={options} />;
  }

  if (step === "perda-porcentagem") {
    const loss = answers.loss?.how === "percent" ? answers.loss : null;
    return (
      <NumberQuestion
        label="Porcentagem (%)"
        hint="Por exemplo, 10 quando 1 quilo rende 900 g."
        units={["un"]}
        percent
        before={
          loss?.text
            ? { known: true, text: loss.text, unit: "un", guess: loss.guess }
            : null
        }
        check={checkPercent}
        onAnswer={({ text, guess }) =>
          go({ ...answers, loss: { how: "percent", text, guess } })
        }
      />
    );
  }

  if (step === "perda-pesar") return <WeighQuestion {...props} />;

  return <LossQuestion {...props} />;
}

function NameQuestion({
  answers,
  taken,
  go,
}: QuestionProps & { taken: string[] }) {
  const [name, setName] = useState(answers.name);
  const [kind, setKind] = useState<ItemKind>(answers.kind);
  const [error, setError] = useState<string>();

  function answer() {
    const checked = checkItemName(name, taken);
    if (checked.ok) go({ ...answerKind(answers, kind), name: checked.value });
    else setError(checked.message);
  }

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        answer();
      }}
      className="flex flex-col gap-4"
    >
      <Field
        label="Nome"
        name="name"
        autoComplete="off"
        autoCapitalize="sentences"
        autoFocus
        value={name}
        onChange={(value) => {
          setName(value);
          setError(undefined);
        }}
        error={error}
      />
      <ChoiceList
        label="De onde vem"
        name="kind"
        options={(Object.keys(KIND_LABELS) as ItemKind[]).map((value) => ({
          value,
          label: KIND_LABELS[value],
        }))}
        value={kind}
        onChange={(value) => setKind(value as ItemKind)}
      />
      <Button onClick={answer}>Continuar</Button>
    </form>
  );
}

// How it arrives (the outer package), or what is inside a package. The
// packages of this item already in use are not offered again.
function PackageQuestion({ step, answers, go }: QuestionProps) {
  const [typing, setTyping] = useState(false);
  const arrives = step === "chegada";
  const at = arrives ? -1 : levelOf(step);
  const current = answers.levels.at(at + 1)?.name ?? null;
  const used = answers.levels
    .filter((_, i) => (arrives ? i > 0 : i <= at))
    .map((level) => level.name);

  const answer = (name: string | null) =>
    go(
      arrives ? answerPackage(answers, name) : answerInside(answers, at, name),
    );

  const listed = PACKAGE_OPTIONS[answers.kind].filter(
    (name) => !used.some((one) => isSameName(one, name)),
  );
  const custom =
    current !== null && !listed.some((name) => isSameName(name, current))
      ? current
      : null;

  if (typing) {
    return (
      <PackageNameQuestion
        before={custom ?? ""}
        check={(text) => checkPackageName(text, used)}
        onAnswer={answer}
      />
    );
  }

  const options: Option[] = [
    {
      label: arrives ? LOOSE_LABELS[answers.kind] : PRODUCT_ITSELF,
      picked: arrives
        ? answers.packaged === false
        : current === null && answers.closed,
      pick: () => answer(null),
    },
  ];
  if (at + 1 < MAX_LEVELS) {
    for (const name of listed) {
      options.push({
        label: name,
        picked: current !== null && isSameName(current, name),
        pick: () => answer(name),
      });
    }
    options.push({
      label: custom ? `Outra: ${custom}` : "Outra…",
      picked: custom !== null,
      pick: () => setTyping(true),
    });
  }
  return <OptionButtons options={options} />;
}

function LossQuestion({ answers, go }: QuestionProps) {
  const how = answers.loss?.how;
  return (
    <>
      <p className="text-muted">
        {answers.kind === "purchased"
          ? "Casca, talo, osso, água do pacote."
          : "O que evapora no fogo não conta aqui."}
      </p>
      <OptionButtons
        options={[
          {
            label: "Não, usa tudo",
            picked: how === "none",
            pick: () => go(answerLoss(answers, "none")),
          },
          {
            label: "Sim, sei a porcentagem",
            picked: how === "percent",
            pick: () => go(answerLoss(answers, "percent"), "perda-porcentagem"),
          },
          {
            label: "Vou pesar antes e depois",
            picked: how === "weigh",
            pick: () => go(answerLoss(answers, "weigh"), "perda-pesar"),
          },
          {
            label: LOSS_UNKNOWN,
            picked: how === "unknown",
            pick: () => go(answerLoss(answers, "unknown")),
          },
        ]}
      />
    </>
  );
}

// Between the two weights the person cleans the product, maybe with the phone
// put away: each one is kept in the draft as it is typed.
function WeighQuestion({ answers, go, keepTyping }: QuestionProps) {
  const weighed = answers.loss?.how === "weigh" ? answers.loss : null;
  const before = weighed?.before ?? "";
  const after = weighed?.after ?? "";
  const understood = understoodPair(before, after);
  const [error, setError] = useState<{ field: string; message: string }>();

  function answer() {
    const checked = checkWeighing(before, after);
    if (checked.ok)
      go({
        ...answers,
        loss: {
          how: "weigh",
          before: before.trim(),
          after: after.trim(),
          done: true,
        },
      });
    else setError(checked);
  }

  const type = (typed: { before?: string; after?: string }) =>
    keepTyping({
      ...answers,
      loss: { how: "weigh", before, after, ...typed, done: false },
    });

  const fields = [
    {
      name: "before",
      label: "Peso inteiro",
      hint: "Use a mesma medida nos dois: g ou kg.",
      value: before,
      set: (text: string) => type({ before: text }),
    },
    {
      name: "after",
      label: "Peso limpo",
      value: after,
      set: (text: string) => type({ after: text }),
    },
  ];

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        answer();
      }}
      className="flex flex-col gap-4"
    >
      {fields.map((field, i) => (
        <div key={field.name} className="flex flex-col gap-2">
          <Field
            label={field.label}
            hint={field.hint}
            name={field.name}
            inputMode="decimal"
            autoComplete="off"
            autoFocus={i === 0}
            maxLength={MAX_TYPED}
            value={field.value}
            onChange={(value) => {
              field.set(value);
              setError(undefined);
            }}
            error={error?.field === field.name ? error.message : undefined}
          />
          <Understood text={understood[i]} />
        </div>
      ))}
      <Button onClick={answer}>Continuar</Button>
    </form>
  );
}
