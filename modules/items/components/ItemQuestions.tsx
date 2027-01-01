"use client";

// Questions 1 to 5 of the wizard, also used one at a time to correct a saved
// item. They get the answers and hand back the changed ones.
import { useState } from "react";
import { ChoiceList } from "@/components/ui/ChoiceList";
import { Field } from "@/components/ui/Field";
import {
  BASE_OPTIONS,
  GROUPS,
  KIND_LABELS,
  levelOf,
  LOSS_UNKNOWN,
  LOOSE_LABELS,
  PRODUCT_ITSELF,
  quantityHint,
  RECIPE_LABELS,
  RESALE,
} from "../summary.ts";
import { otherSize, otherSizes } from "../changes.ts";
import { isSameName, PACKAGE_OPTIONS, understoodPair } from "../text.ts";
import type { BaseUnit, ItemGroup, ItemKind } from "../types.ts";
import {
  answerBaseUnit,
  answerInside,
  answerKind,
  answerLoss,
  answerPackage,
  answerQuantity,
  answerResale,
  checkItemName,
  checkPackageName,
  checkPercent,
  checkQuantity,
  checkWeighing,
  MAX_LEVELS,
  MAX_TYPED,
  quantityUnits,
  SIZE_UNITS,
  type Answers,
  type Step,
} from "../wizard.ts";
import {
  NumberQuestion,
  OptionButtons,
  PackageNameQuestion,
  TypedQuestion,
  Understood,
  type Option,
} from "./questions.tsx";

// What the questions need to move on. `to` opens a step other than the next
// open question.
export type Go = (answers: Answers, to?: Step) => void;

export type QuestionProps = {
  step: Step;
  answers: Answers;
  go: Go;
  keepTyping: (answers: Answers) => void;
};

// `nameOnly`: the kind is not asked. `resale`: "I sell it as it arrives" is
// offered; it answers the loss too, so it is only for a new item.
export function Question(
  props: QuestionProps & {
    taken: string[];
    nameOnly?: boolean;
    resale?: boolean;
  },
) {
  const { step, answers, go } = props;
  const bought = answers.kind === "purchased";

  if (step === "nome") return <NameQuestion {...props} />;

  if (step === "grupo") {
    return (
      <>
        <p className="text-muted">If both, pick where you use it most.</p>
        <OptionButtons
          options={(Object.keys(GROUPS) as ItemGroup[]).map((group) => ({
            ...GROUPS[group],
            picked: answers.group === group,
            pick: () => go({ ...answers, group }),
          }))}
        />
      </>
    );
  }

  if (step === "receita") {
    return (
      <OptionButtons
        options={[
          ...(Object.keys(RECIPE_LABELS) as BaseUnit[]).map((unit) => ({
            label: RECIPE_LABELS[unit],
            picked: answers.baseUnit === unit && !answers.resale,
            pick: () => go(answerBaseUnit(answers, unit)),
          })),
          ...(props.resale && bought
            ? [
                {
                  ...RESALE,
                  picked: answers.resale,
                  pick: () => go(answerResale(answers)),
                },
              ]
            : []),
        ]}
      />
    );
  }

  if (step === "peso") {
    return (
      <NumberQuestion
        label="Weight or volume of 1 unit"
        hint={
          bought
            ? "Check the package or weigh one. It is used when you buy it by the kilo."
            : "Weigh one."
        }
        units={SIZE_UNITS}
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
        {step === "chegada" && bought && !answers.resale && (
          <p className="text-muted">
            Does the weight change every time, like a bunch, a cut or a box of
            meat? Pick Loose.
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
        label="Quantity"
        hint={quantityHint(answers.kind, units[0])}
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
        label="Percentage (%)"
        hint="For example, 10 when 1 kilo gives 900 g."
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
  nameOnly = false,
  go,
}: QuestionProps & { taken: string[]; nameOnly?: boolean }) {
  const [name, setName] = useState(answers.name);
  const [kind, setKind] = useState<ItemKind>(answers.kind);
  const [error, setError] = useState<string>();

  function answer() {
    const checked = checkItemName(name, taken);
    if (checked.ok) go({ ...answerKind(answers, kind), name: checked.value });
    else setError(checked.message);
  }

  return (
    <TypedQuestion onAnswer={answer}>
      <Field
        label="Name"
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
      {!nameOnly && (
        <ChoiceList
          label="Where it comes from"
          name="kind"
          options={(Object.keys(KIND_LABELS) as ItemKind[]).map((value) => ({
            value,
            label: KIND_LABELS[value],
          }))}
          value={kind}
          onChange={(value) => setKind(value as ItemKind)}
        />
      )}
    </TypedQuestion>
  );
}

// How it arrives (the outer package), or what is inside a package. The
// packages of this item already in use are not offered again.
function PackageQuestion({ step, answers, go }: QuestionProps) {
  const arrives = step === "chegada";
  const at = arrives ? -1 : levelOf(step);
  const current = answers.levels.at(at + 1)?.name ?? null;
  const answer = (name: string | null) =>
    go(
      arrives ? answerPackage(answers, name) : answerInside(answers, at, name),
    );

  return (
    <PackagePicker
      kind={answers.kind}
      used={answers.levels
        .filter((_, i) => (arrives ? i > 0 : i <= at))
        .map((level) => level.name)}
      current={current}
      first={{
        label: arrives ? LOOSE_LABELS[answers.kind] : PRODUCT_ITSELF,
        picked: arrives
          ? answers.packaged === false
          : current === null && answers.closed,
        pick: () => answer(null),
      }}
      full={at + 1 >= MAX_LEVELS}
      onPick={answer}
    />
  );
}

// The packages the app knows, and "Other…" to type another name. The ones in
// use are left out, or offered as another size when `onOtherSize` is there.
export function PackagePicker({
  kind,
  used,
  current = null,
  first,
  full = false,
  onPick,
  onOtherSize,
}: {
  kind: ItemKind;
  used: readonly string[];
  current?: string | null;
  // The answer that is not a package.
  first?: Option;
  // No room for one more package inside: only `first` is left.
  full?: boolean;
  onPick: (name: string) => void;
  onOtherSize?: (base: string) => void;
}) {
  const [typing, setTyping] = useState(false);
  const sizes = onOtherSize ? otherSizes(used) : [];
  const listed = PACKAGE_OPTIONS[kind].filter(
    (name) => ![...used, ...sizes].some((one) => isSameName(one, name)),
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
        onAnswer={onPick}
      />
    );
  }

  const options: Option[] = first ? [first] : [];
  if (!full) {
    for (const base of sizes) {
      options.push({
        label: otherSize(base),
        picked: false,
        pick: () => onOtherSize?.(base),
      });
    }
    for (const name of listed) {
      options.push({
        label: name,
        picked: current !== null && isSameName(current, name),
        pick: () => onPick(name),
      });
    }
    options.push({
      label: custom ? `Other: ${custom}` : "Other…",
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
          ? "Peel, stem, bone, water in the pack."
          : "What evaporates on the stove does not count here. Do not count trimming the cut: it goes in the yield."}
      </p>
      <OptionButtons
        options={[
          {
            label: "No, all of it is used",
            picked: how === "none",
            pick: () => go(answerLoss(answers, "none")),
          },
          {
            label: "Yes, I know the percentage",
            picked: how === "percent",
            pick: () => go(answerLoss(answers, "percent"), "perda-porcentagem"),
          },
          {
            label: "I will weigh before and after",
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
      label: "Whole weight",
      hint: "Use the same measure in both: g or kg.",
      value: before,
      set: (text: string) => type({ before: text }),
    },
    {
      name: "after",
      label: "Clean weight",
      value: after,
      set: (text: string) => type({ after: text }),
    },
  ];

  return (
    <TypedQuestion onAnswer={answer}>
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
    </TypedQuestion>
  );
}
