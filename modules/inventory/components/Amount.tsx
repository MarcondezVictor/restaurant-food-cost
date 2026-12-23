"use client";

// How much there is of one item, in one place.
import { useRef, useState } from "react";
import type { Back } from "@/components/ui/BackHeader";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Field } from "@/components/ui/Field";
import { Segmented } from "@/components/ui/Segmented";
import { TextLink } from "@/components/ui/TextLink";
import { Frame } from "@/modules/items/components/Frame";
import { Understood, useArmed } from "@/modules/items/components/questions";
import { lowerFirst } from "@/modules/items/text";
import type { LinkedItem, MeasureUnit } from "@/modules/items/types";
import { MAX_TYPED } from "@/modules/items/wizard";
import {
  AnswerForm,
  goTo,
  isTyping,
} from "@/modules/purchases/components/AnswerForm";
import { formatDay } from "@/modules/purchases/text";
import { answerFrom } from "../counting.ts";
import { checkAmount, FINISHED, LOOSE, outdatedPackages } from "../rules.ts";
import {
  answerText,
  closedLabel,
  looseLabel,
  outdatedPhrase,
  outsideIn,
  typedAs,
  understoodAnswer,
  unitsOf,
  unknownIn,
  unknownSize,
} from "../text.ts";
import type { CountAnswer, SavedLine } from "../types.ts";

const NOTHING = "Escreva quanto tem. Se não tem nada, toque em “Acabou”.";

export type Elsewhere = { name: string; answer: CountAnswer | null };

export function Amount({
  item,
  itemPath,
  placeName,
  answer,
  line,
  unplaced,
  elsewhere,
  last,
  today,
  label,
  back,
  onDone,
  onSkip,
  onLeave,
  onRecalculate,
  history = null,
  onUndo,
  isUndoable = false,
}: {
  item: LinkedItem;
  itemPath: string;
  // null: in no place.
  placeName: string | null;
  // What was answered here before.
  answer: CountAnswer | null;
  // As it is saved, when that is what is on the screen.
  line: SavedLine | null;
  // Counted with no place before: it moves here.
  unplaced: CountAnswer | null;
  // The other places of this item.
  elsewhere: readonly Elsewhere[];
  // The last count. `answer` null: it was not counted here.
  last: {
    date: string;
    answer: CountAnswer | null;
    // It had no place then.
    isUnplaced: boolean;
  } | null;
  today: string;
  label: string;
  back: Back;
  onDone: (answer: CountAnswer | null) => unknown;
  onSkip?: () => void;
  onLeave?: () => Promise<unknown>;
  onRecalculate: (packageId: string, now: string) => Promise<unknown>;
  // A closed count: what changed in it after closing.
  history?: string | null;
  // Takes out the newest correction.
  onUndo?: () => Promise<unknown>;
  // A closed count: the package of today is a correction, with its undo, and
  // needs no question first.
  isUndoable?: boolean;
}) {
  const armed = useArmed();
  const form = useRef<HTMLFormElement>(null);
  const before = answer ?? unplaced;
  const isShown = (id: string) =>
    id === item.countPackageId ||
    (before !== null && Object.hasOwn(before, id));
  const [shown, setShown] = useState(() =>
    item.packages.filter((one) => isShown(one.id)).map((one) => one.id),
  );
  const fields = outsideIn(item.packages).filter((one) =>
    shown.includes(one.id),
  );
  const others = item.packages.filter(
    (one) => !one.archived && !shown.includes(one.id),
  );
  const units = unitsOf(item.baseUnit, fields.length > 0);
  const [closed, setClosed] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      Object.entries(before ?? {}).filter(([key]) => key !== LOOSE),
    ),
  );
  const [loose, setLoose] = useState(() => typedAs(before?.[LOOSE], units));
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [asking, setAsking] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);

  const typed = [
    ...fields.map((one) => ({
      key: one.id,
      checked: checkAmount(closed[one.id] ?? "", null),
    })),
    { key: LOOSE, checked: checkAmount(loose.text, loose.unit) },
  ];
  const isRight = typed.every(({ checked }) => checked.ok);
  const now = isRight
    ? answerFrom(
        Object.fromEntries(
          typed.map(({ key, checked }) => [
            key,
            checked.ok ? checked.value : null,
          ]),
        ),
      )
    : null;
  const unknown = now && unknownIn(now, item.packages);
  const outdated = line ? outdatedPackages(line.amounts, item.packages) : [];

  function type(key: string, change: () => void) {
    change();
    setTouched(true);
    setErrors((old) => ({ ...old, [key]: undefined }));
  }

  function submit(sent: HTMLFormElement) {
    if (!isRight)
      return setErrors(
        Object.fromEntries(
          typed.map(({ key, checked }) => [
            key,
            checked.ok ? undefined : checked.message,
          ]),
        ),
      );
    // "Next" on the keyboard goes to the next empty field.
    const at = typed.findIndex(({ key }) => isTyping(sent, key));
    const next = typed[at + 1];
    if (
      at !== -1 &&
      next &&
      next.checked.ok &&
      next.checked.value === null &&
      now
    )
      return goTo(sent, next.key);
    if (!now) return setErrors({ [typed[0].key]: NOTHING });
    return onDone(now);
  }

  return (
    <Frame
      title={`Quanto tem de ${lowerFirst(item.name)}?`}
      back={back}
      screen={`contar ${item.id}`}
    >
      <AnswerForm ref={form} label={label} onAnswer={submit}>
        {history && (
          <div>
            <p className="text-muted">{history}</p>
            {onUndo && (
              <Button
                variant="link"
                disabled={!armed}
                loadingLabel="Desfazendo…"
                onClick={onUndo}
              >
                Desfazer a última correção
              </Button>
            )}
          </div>
        )}
        {unplaced && !answer && (
          <p className="text-simulated">
            Já contado sem lugar: {answerText(unplaced, item)}. Se você
            continuar, isso passa para {placeName} e não soma duas vezes.
          </p>
        )}
        {elsewhere.map((other) => (
          <p key={other.name} className="text-simulated">
            {other.answer
              ? `Já contado em ${other.name}: ${answerText(other.answer, item)}. `
              : `Também está em ${other.name}. `}
            Conte só o que está aqui.
          </p>
        ))}
        {last && (
          <p className="text-muted">
            {last.answer
              ? `Última vez: ${answerText(last.answer, item)}${last.isUnplaced ? ", sem lugar" : ""}, em ${formatDay(last.date, today)}.`
              : `Na última contagem, em ${formatDay(last.date, today)}, não foi contado aqui.`}
          </p>
        )}
        {fields.map((one, at) => (
          <Field
            key={one.id}
            label={closedLabel(one.name)}
            name={one.id}
            inputMode="numeric"
            autoComplete="off"
            autoFocus={at === 0}
            maxLength={MAX_TYPED}
            value={closed[one.id] ?? ""}
            onChange={(text) =>
              type(one.id, () => setClosed({ ...closed, [one.id]: text }))
            }
            error={errors[one.id]}
          />
        ))}
        <Field
          label={looseLabel(loose.unit, fields.length > 0)}
          name={LOOSE}
          inputMode="decimal"
          autoComplete="off"
          autoFocus={fields.length === 0}
          maxLength={MAX_TYPED}
          value={loose.text}
          onChange={(text) => type(LOOSE, () => setLoose({ ...loose, text }))}
          error={errors[LOOSE]}
          beside={
            units.length > 1 && (
              <Segmented
                label="Medida"
                name="unit"
                options={units.map((one) => ({ value: one, label: one }))}
                value={loose.unit}
                onChange={(unit) =>
                  type(LOOSE, () =>
                    setLoose({ ...loose, unit: unit as MeasureUnit }),
                  )
                }
              />
            )
          }
        />
        {(touched || outdated.length === 0) && (
          <Understood text={now ? understoodAnswer(now, item, loose) : ""} />
        )}
        {unknown && (
          <div>
            <p className="text-simulated">
              {unknownSize(unknown.name)} Pode contar assim mesmo e responder
              depois.
            </p>
            {line && (
              <TextLink href={`${itemPath}?passo=quanto-${unknown.id}`}>
                Responder
              </TextLink>
            )}
          </div>
        )}
        {!touched &&
          outdated.map((one) => {
            const said = outdatedPhrase(one, item);
            return (
              <div key={one.packageId}>
                <p className="text-simulated">
                  Foi contado quando 1 {said.name} tinha {said.then}. Hoje tem{" "}
                  {said.now}.
                </p>
                <Button
                  variant="link"
                  disabled={!armed}
                  loadingLabel="Corrigindo…"
                  onClick={() =>
                    isUndoable
                      ? onRecalculate(one.packageId, one.now)
                      : setAsking(one.packageId)
                  }
                >
                  Usar {said.now} nesta contagem
                </Button>
                <Dialog
                  open={asking === one.packageId}
                  title={`Usar ${said.now} por ${said.name}?`}
                  message={`Só mude se ${said.then} estava errado no dia da contagem. Não dá para desfazer.`}
                  confirmLabel={`Usar ${said.now}`}
                  onCancel={() => setAsking(null)}
                  onConfirm={async () => {
                    await onRecalculate(one.packageId, one.now);
                    setAsking(null);
                  }}
                />
              </div>
            );
          })}
        <Button
          variant="secondary"
          // The tap that opened this screen does not answer it.
          disabled={!armed}
          onClick={() => onDone(FINISHED)}
        >
          Acabou
        </Button>
        <div className="flex flex-wrap justify-between gap-x-4">
          {others.length > 0 && (
            <Button
              variant="link"
              onClick={() => setShown([...shown, outsideIn(others)[0].id])}
            >
              {fields.length > 0
                ? "Tem em outra embalagem"
                : "Tem embalagem fechada"}
            </Button>
          )}
          {onSkip && (
            <Button variant="link" disabled={!armed} onClick={onSkip}>
              Pular
            </Button>
          )}
          {answer && (
            <Button
              variant="link"
              disabled={!armed}
              onClick={() => onDone(null)}
            >
              Deixar sem contar
            </Button>
          )}
          {onLeave && (
            <Button
              variant="dangerLink"
              disabled={!armed}
              loadingLabel="Tirando…"
              onClick={onLeave}
            >
              Não fica mais aqui
            </Button>
          )}
        </div>
      </AnswerForm>
    </Frame>
  );
}
