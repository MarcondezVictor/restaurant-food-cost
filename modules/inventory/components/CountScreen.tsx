"use client";

// A count, open or closed. Open: every place is already on the phone, so
// counting and walking between places need no internet. What was counted is
// kept on the phone at every answer, and sent when a place is done, on the way
// back to the places and before closing. The step is in the address
// (?passo=…), and `de` says which one opened it.
import { useRouter, useSearchParams } from "next/navigation";
import { useRef, useState } from "react";
import type { Back } from "@/components/ui/BackHeader";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Row, Rows, RowTitle } from "@/components/ui/Rows";
import { StatusLine } from "@/components/ui/StatusLine";
import { useToast } from "@/components/ui/Toast";
import { Frame, Opening, useHydrated } from "@/modules/items/components/Frame";
import { newId } from "@/modules/items/draft";
import type { LinkedItem } from "@/modules/items/types";
import { formatDay } from "@/modules/purchases/text";
import {
  archivePlace,
  changeDay,
  createPlace,
  finishCount,
  keepInPlace,
  orderPlaces,
  recalculateAmount,
  renamePlace,
  restorePlace,
  saveCount,
  undoCorrection,
} from "../actions.ts";
import {
  answerOf,
  countedItems,
  dropAnswer,
  groupsOf,
  isSameAnswer,
  isSameSpot,
  missingIn,
  nextMissing,
  NO_DRAFT,
  progressOf,
  putAnswer,
  settle,
  type Entry,
} from "../counting.ts";
import { isLeftOpen } from "../rules.ts";
import { keepCount, loadCount } from "../storage.ts";
import {
  answerText,
  correctionPhrase,
  itemsCount,
  NO_PLACE,
  progressLine,
} from "../text.ts";
import type {
  CorrectionResult,
  CountAnswer,
  CountConflict,
  CountData,
  CountDraft,
  FinishResult,
  FixReason,
  PendingCount,
  SavedLine,
  StockValue,
} from "../types.ts";
import { Amount } from "./Amount.tsx";
import { ArrangePlaces } from "./ArrangePlaces.tsx";
import { BeforeClosing } from "./BeforeClosing.tsx";
import { ChangeDay } from "./ChangeDay.tsx";
import { ClosedCount } from "./ClosedCount.tsx";
import { Closing } from "./Closing.tsx";
import { Conflict, type Resolution } from "./Conflict.tsx";
import { CountTable } from "./CountTable.tsx";
import { LeftOpen } from "./LeftOpen.tsx";
import { PlaceList } from "./PlaceList.tsx";
import { PlaceName } from "./PlaceName.tsx";
import { Places } from "./Places.tsx";
import { Reason } from "./Reason.tsx";
import { RecipeChange } from "./RecipeChange.tsx";
import { StockTotalCard } from "./StockTotalCard.tsx";
import { StockValues } from "./StockValues.tsx";
import { UsageItem } from "./UsageItem.tsx";
import { UsageList } from "./UsageList.tsx";
import {
  OFFLINE as NOTHING_CHANGED,
  useCancelCount,
  useChange,
  useCosts,
} from "./useChange.ts";

const OFFLINE =
  "Sem internet. O que você contou continua neste celular. Tente de novo quando ela voltar.";
const PLACE_HINT = "Como “Câmara fria” ou “Bar”.";
// An open count has no value yet (askStockValue): no money on its page.
const NO_VALUE_YET = "O valor do estoque sai quando a contagem terminar.";

type Props = {
  companyId: string;
  userId: string;
  today: string;
  data: CountData;
  // null: open or cancelled, it has no value.
  value: StockValue | null;
};

const stepOf = (itemId: string, placeId: string | null) =>
  `contar-${itemId}-${placeId ?? "sem"}`;
const COUNT_STEP = /^contar-([0-9a-f-]{36})-([0-9a-f-]{36}|sem)$/;
const PLACE_STEP = /^lugar-([0-9a-f-]{36}|sem)$/;
const NAME_STEP = /^nome-([0-9a-f-]{36})$/;
const ITEM_STEP = /^item-([0-9a-f-]{36})$/;
// What each item is worth, and what left the stock. A correction opened from
// there goes back to it, and so does one opened from the food cost, which is
// the screen of the count that ends the period.
const VALUE_STEP = "valor";
const USAGE_STEP = "saiu";
const USAGE_ITEM_STEP = /^saiu-([0-9a-f-]{36})$/;
const goesBack = (from: string | null) =>
  from !== null && (from === VALUE_STEP || USAGE_ITEM_STEP.test(from));
const FOOD_COST = /^custo-([0-9a-f-]{36})$/;
const RECIPE_STEP = /^receita-([0-9a-f-]{36})$/;
// The count before this one has an update to make.
const BEFORE_STEP = "antes";
// Why an answer of a closed count changed.
const FIX_STEP = "motivo";
const toPlaceId = (part: string) => (part === "sem" ? null : part);

export function CountScreen(props: Props) {
  const list = `/empresa/${props.companyId}/estoque`;
  if (!useHydrated())
    return (
      <Opening back={{ label: "Estoque", href: list }}>
        Abrindo a contagem…
      </Opening>
    );
  return <Editor key={props.data.count.id} {...props} />;
}

function Editor({ companyId, userId, today, data, value }: Props) {
  const { count, places, items } = data;
  const countId = count.id;
  const listPath = `/empresa/${companyId}/estoque`;
  const router = useRouter();
  const toast = useToast();
  const change = useChange();
  const { cancel, restore } = useCancelCount(companyId);
  const storeCosts = useCosts(companyId);
  const params = useSearchParams();

  const where = { userId, companyId, countId };
  const [draft, setDraft] = useState(() => loadCount(where));
  const latest = useRef(draft);
  const keep = (next: CountDraft) => {
    latest.current = next;
    setDraft(next);
    keepCount(where, next);
  };

  // The lines of the page, or of the last answer of the server: the newest.
  const [server, setServer] = useState({ data, lines: data.lines });
  if (server.data !== data) setServer({ data, lines: data.lines });
  const lines = server.data === data ? server.lines : data.lines;

  const [conflicts, setConflicts] = useState<readonly CountConflict[]>([]);
  const waiting = useRef(conflicts);
  const keepConflicts = (next: readonly CountConflict[]) => {
    waiting.current = next;
    setConflicts(next);
  };
  const [notice, setNotice] = useState<string | null>(null);
  const [before, setBefore] = useState<
    (PendingCount & { isUpdated: boolean }) | null
  >(null);
  // A correction of a closed count, waiting for its reason.
  const [fixing, setFixing] = useState<{
    item: LinkedItem;
    placeId: string | null;
    answer: CountAnswer | null;
  } | null>(null);

  // --- addresses ------------------------------------------------------------

  const address = (step: string | null) =>
    step === null ? window.location.pathname : `?passo=${step}`;
  const open = (step: string, from?: string) =>
    window.history.pushState(
      null,
      "",
      address(step) + (from ? `&de=${from}` : ""),
    );
  // An answered question leaves the history of the browser. null: the start.
  const close = (to: string | null = null, from?: string | null) =>
    window.history.replaceState(
      null,
      "",
      address(to) + (from ? `&de=${from}` : ""),
    );
  const wanted = params.get("passo") ?? "";
  const from = params.get("de");

  const costOf = (id: string) => `/empresa/${companyId}/custo/${id}`;
  const costId = FOOD_COST.exec(from ?? "")?.[1];
  // Where a correction of a closed count was opened from.
  const comeBack = () =>
    costId
      ? router.replace(costOf(costId))
      : close(goesBack(from) ? from : null);

  // --- what is on the screen ------------------------------------------------

  const groups = groupsOf(data, lines, draft);
  const hasPlaces = places.length > 0;
  const progress = progressOf(groups);
  const nameOf = (placeId: string | null) =>
    placeId === null
      ? NO_PLACE
      : (places.find((one) => one.id === placeId)?.name ?? "Outro lugar");
  const entriesOf = (itemId: string) =>
    groups.flatMap((group) =>
      group.entries.filter((one) => one.item.id === itemId),
    );
  const toList: Back = { label: "Estoque", href: listPath };
  const toStart: Back = {
    label: !count.finished && hasPlaces ? "Lugares" : "Contagem",
    onClick: () => close(),
  };

  // --- saving ---------------------------------------------------------------

  // One at a time, so each one starts from what the other saved.
  const running = useRef<Promise<unknown>>(Promise.resolve());
  function send(): Promise<readonly SavedLine[] | null> {
    const next = running.current.then(sendNow);
    running.current = next.catch(() => {});
    return next;
  }

  // null: something was not saved, and the screen says what.
  async function sendNow(): Promise<readonly SavedLine[] | null> {
    const sent = latest.current.answers.filter(
      (one) => !waiting.current.some((other) => isSameSpot(one, other)),
    );
    const result = await saveCount({
      companyId,
      countId,
      answers: sent,
    }).catch(() => null);
    if (result?.status !== "ok") {
      setNotice(result?.message ?? OFFLINE);
      return null;
    }
    setNotice(null);
    keep(settle(latest.current, sent, result.conflicts));
    keepConflicts([...waiting.current, ...result.conflicts]);
    setServer((old) => ({ ...old, lines: result.lines }));
    if (result.finished && !count.finished)
      toast({
        message: `Outra pessoa terminou esta contagem.${sent.length > 0 ? " O que você contou entrou também." : ""}`,
      });
    return waiting.current.length > 0 ? null : result.lines;
  }

  // `isSure`: of what was not counted, and of the count before this one.
  async function finish(isSure: { missing?: boolean; before?: boolean } = {}) {
    const saved = await send();
    if (!saved) return;
    const now = groupsOf(data, saved, NO_DRAFT);
    if (now.every((group) => group.counted === 0))
      return setNotice("Conte pelo menos um insumo antes de terminar.");
    if (!isSure.missing && missingIn(now).length > 0) return open("terminar");
    const result = await finishCount({
      companyId,
      countId,
      isSure: isSure.before === true,
    }).catch((): FinishResult => ({
      status: "error",
      message: NOTHING_CHANGED,
    }));
    if (result.status === "before") {
      setBefore({ ...result.before, isUpdated: false });
      return (wanted === "terminar" ? close : open)(BEFORE_STEP);
    }
    if (await change(async () => result)) close();
  }

  function leavePlace() {
    close();
    void send();
  }

  // --- one answer -----------------------------------------------------------

  function goOn(next: CountDraft, itemId: string, placeId: string | null) {
    if (from === "mais") return close(`lugar-${placeId}`);
    if (from === "terminar") return close("terminar");
    const group = groupsOf(data, lines, next).find(
      (one) => one.placeId === placeId,
    );
    const following = group && nextMissing(group, itemId);
    if (following) return close(stepOf(following.item.id, placeId));
    leavePlace();
  }

  // The undo of a correction takes it out, and the one before is worth again.
  const undoFix = (lineId: string) =>
    change(() => undoCorrection({ companyId, countId, lineId }));

  async function answer(
    item: LinkedItem,
    placeId: string | null,
    typed: CountAnswer | null,
    fix: FixReason | null = null,
  ) {
    const spot = { itemId: item.id, placeId };
    const before = answerOf(lines.find((one) => isSameSpot(one, spot)));
    // A closed count is corrected one answer at a time, and over an answer it
    // asks why first. Where there was none, it just comes in.
    if (count.finished) {
      if (isSameAnswer(before, typed)) return comeBack();
      if (before !== null && !fix) {
        setFixing({ item, placeId, answer: typed });
        return close(FIX_STEP, from);
      }
    }
    const next = putAnswer(latest.current, lines, {
      ...spot,
      unit: item.baseUnit,
      answer: typed,
      fix,
    });
    keep(next);
    keepConflicts(waiting.current.filter((one) => !isSameSpot(one, spot)));
    if (!count.finished) return goOn(next, item.id, placeId);

    // From the food cost, only what was saved goes back: what was not is said
    // here.
    if (!costId) comeBack();
    else close();
    const saved = await send();
    const newest = saved?.find((one) => isSameSpot(one, spot));
    if (!newest) return;
    if (costId) router.replace(costOf(costId));
    toast({
      message: before ? "Contagem corrigida." : "Entrou na contagem.",
      undo:
        newest.corrections.length > 0
          ? () => void undoFix(newest.id)
          : undefined,
    });
  }

  // "Usar 1 L nesta contagem". Closed, it is a correction, with its undo.
  async function recalculate(
    spot: { itemId: string; placeId: string | null },
    packageId: string,
    now: string,
  ) {
    const result = await recalculateAmount({
      companyId,
      countId,
      ...spot,
      packageId,
      now,
    }).catch((): CorrectionResult => ({
      status: "error",
      message: NOTHING_CHANGED,
    }));
    if (result.status !== "ok")
      return toast({ tone: "danger", message: result.message });
    const { lineId } = result;
    toast({
      message: result.message,
      undo: lineId ? () => void undoFix(lineId) : undefined,
    });
  }

  // "Não fica mais aqui".
  async function leave(item: LinkedItem, placeId: string) {
    const spot = { itemId: item.id, placeId };
    const gone = latest.current.answers.filter((one) => isSameSpot(one, spot));
    const putBack = () => {
      const rest = dropAnswer(latest.current, spot);
      keep({ ...rest, answers: [...rest.answers, ...gone] });
    };
    const isSaved = [...data.placeItems, ...lines].some((one) =>
      isSameSpot(one, spot),
    );
    if (isSaved) {
      const call = (isHere: boolean) =>
        change(
          () => keepInPlace({ companyId, ...spot, isHere }),
          isHere
            ? undefined
            : () => void call(true).then((isBack) => isBack && putBack()),
        );
      if (!(await call(false))) return;
    } else
      toast({
        message: `${item.name} não fica mais em ${nameOf(placeId)}.`,
        undo: putBack,
      });
    const next = dropAnswer(latest.current, spot);
    keep(next);
    keepConflicts(waiting.current.filter((one) => !isSameSpot(one, spot)));
    goOn(next, item.id, placeId);
  }

  function resolve(conflict: CountConflict, resolution: Resolution) {
    const mine = latest.current.answers.find((one) =>
      isSameSpot(one, conflict),
    );
    let rest = dropAnswer(latest.current, conflict);
    if (resolution.keep === "mine" && mine) {
      const spot = { itemId: conflict.itemId, placeId: resolution.placeId };
      rest = dropAnswer(rest, spot);
      const moved = {
        ...mine,
        ...spot,
        seen: resolution.seen,
        fix: resolution.fix ?? mine.fix ?? null,
      };
      rest = { ...rest, answers: [...rest.answers, moved] };
    }
    keep(rest);
    keepConflicts(waiting.current.filter((one) => one !== conflict));
    if (waiting.current.length === 0) void send();
  }

  async function cancelThis() {
    if (await cancel(countId)) router.replace(listPath);
  }

  // --- questions ------------------------------------------------------------

  const problem = notice !== null && (
    <StatusLine tone="danger">{notice}</StatusLine>
  );
  // An item with a single answer, or with none, has no place to pick.
  const picked = ITEM_STEP.exec(wanted)?.[1];
  const spotsOf = picked ? entriesOf(picked) : [];
  const [, itemId, atPlace] =
    COUNT_STEP.exec(
      picked && count.finished && spotsOf.length < 2
        ? stepOf(
            picked,
            spotsOf[0]?.placeId ??
              data.placeItems.find((one) => one.itemId === picked)?.placeId ??
              null,
          )
        : wanted,
    ) ?? [];
  const counting = count.cancelled
    ? undefined
    : items.find((one) => one.id === itemId);

  // After the answer being typed, not over it.
  const conflict = counting ? undefined : conflicts.at(0);
  const disputed = items.find((one) => one.id === conflict?.itemId);
  if (conflict && disputed)
    return (
      <Conflict
        key={`${conflict.itemId} ${conflict.placeId} ${conflict.why}`}
        conflict={conflict}
        item={disputed}
        isCorrected={
          (lines.find((one) => isSameSpot(one, conflict))?.corrections.length ??
            0) > 0
        }
        mine={
          draft.answers.find((one) => isSameSpot(one, conflict))?.answer ?? null
        }
        places={places}
        placeItems={data.placeItems}
        back={toList}
        onAnswer={(resolution) => resolve(conflict, resolution)}
      />
    );

  const isOpen = !count.finished && !count.cancelled;
  if (
    isOpen &&
    isLeftOpen(count.date, today) &&
    draft.goOn !== today &&
    wanted !== "dia"
  )
    return (
      <LeftOpen
        date={count.date}
        today={today}
        progress={progressLine(progress.counted, progress.items)}
        back={toList}
        onGoOn={() => keep({ ...latest.current, goOn: today })}
        onChangeDay={() => open("dia")}
        onCancel={() => void cancelThis()}
      />
    );

  if (wanted === "dia" && !count.cancelled)
    return (
      <ChangeDay
        date={count.date}
        today={today}
        back={{ label: "Voltar", onClick: () => close() }}
        onAnswer={async (date) => {
          if (date === count.date) return close();
          const call = (to: string, seen: string) =>
            changeDay({ companyId, countId, date: to, seen });
          const isChanged = await change(
            () => call(date, count.date),
            () => void change(() => call(count.date, date)),
          );
          if (isChanged) close();
        }}
      />
    );

  const fixed =
    fixing &&
    lines.find((one) =>
      isSameSpot(one, {
        itemId: fixing.item.id,
        placeId: fixing.placeId,
      }),
    );
  if (wanted === FIX_STEP && fixing && !count.cancelled)
    return (
      <Reason
        item={fixing.item}
        before={answerOf(fixed ?? undefined)}
        after={fixing.answer}
        isCorrected={(fixed?.corrections.length ?? 0) > 0}
        back={{
          label: "Voltar",
          onClick: () => close(stepOf(fixing.item.id, fixing.placeId), from),
        }}
        onAnswer={(fix) => {
          setFixing(null);
          void answer(fixing.item, fixing.placeId, fixing.answer, fix);
        }}
      />
    );

  if (counting) {
    const placeId = toPlaceId(atPlace);
    const spot = { itemId: counting.id, placeId };
    const group = groups.find((one) => one.placeId === placeId);
    const spots = entriesOf(counting.id);
    const entry = spots.find((one) => one.placeId === placeId);
    const unplaced = spots.find((one) => one.placeId === null);
    const following = group && nextMissing(group, counting.id);
    const isWalking = isOpen && from === null;
    const lastAt = (at: string | null) =>
      data.last?.lines.find((one) =>
        isSameSpot(one, { itemId: counting.id, placeId: at }),
      );
    const lastHere = lastAt(placeId);
    const lastUnplaced = lastAt(null);
    const saved = count.finished
      ? lines.find((one) => isSameSpot(one, spot))
      : undefined;
    const newest = saved?.corrections.length ? saved : undefined;
    return (
      <Amount
        key={wanted}
        item={counting}
        itemPath={`/empresa/${companyId}/insumos/${counting.id}`}
        placeName={placeId && nameOf(placeId)}
        answer={entry?.answer ?? null}
        line={entry?.line ?? null}
        unplaced={placeId === null ? null : (unplaced?.answer ?? null)}
        elsewhere={spots
          .filter((one) => one.placeId !== null && one !== entry)
          .map((one) => ({ name: nameOf(one.placeId), answer: one.answer }))}
        last={
          data.last && {
            date: data.last.date,
            answer: answerOf(lastHere ?? lastUnplaced),
            isUnplaced: placeId !== null && !lastHere,
          }
        }
        today={today}
        label={
          !isOpen ? "Salvar" : isWalking && following ? "Próximo" : "Pronto"
        }
        back={{
          label: "Voltar",
          onClick: () =>
            count.finished
              ? comeBack()
              : close(
                  from === "terminar"
                    ? from
                    : hasPlaces
                      ? `lugar-${placeId ?? "sem"}`
                      : null,
                ),
        }}
        onDone={(typed) => answer(counting, placeId, typed)}
        onSkip={
          isWalking && following
            ? () => close(stepOf(following.item.id, placeId))
            : undefined
        }
        onLeave={
          isOpen && placeId !== null && entry
            ? () => leave(counting, placeId)
            : undefined
        }
        history={
          saved ? correctionPhrase(saved, counting, { today, userId }) : null
        }
        onUndo={newest && (() => undoFix(newest.id))}
        isUndoable={count.finished}
        onRecalculate={(packageId, now) => recalculate(spot, packageId, now)}
      />
    );
  }

  const openEntry = (entry: Entry, opened?: string) =>
    open(stepOf(entry.item.id, entry.placeId), opened);

  // --- closed or cancelled --------------------------------------------------

  if (!isOpen) {
    const spots = spotsOf;
    if (spots.length > 0 && !count.cancelled)
      return (
        <Frame
          title={spots[0].item.name}
          back={
            costId || goesBack(from)
              ? { label: "Voltar", onClick: comeBack }
              : toStart
          }
          screen={`item ${spots[0].item.id}`}
        >
          <p>Onde você quer corrigir?</p>
          <Rows label="Lugares">
            {spots.map((one) => (
              <Row
                key={one.placeId}
                onClick={() => close(stepOf(one.item.id, one.placeId), from)}
              >
                <RowTitle
                  title={nameOf(one.placeId)}
                  line={
                    one.answer
                      ? answerText(one.answer, one.item)
                      : "Não foi contado"
                  }
                />
              </Row>
            ))}
          </Rows>
        </Frame>
      );
    const costs = {
      dayOf: (date: string) => formatDay(date, today),
      listPath,
      onUpdate: () => storeCosts({ countId }),
    };
    if (wanted === VALUE_STEP && value)
      return (
        <StockValues
          value={value}
          items={items}
          groups={groupsOf(data, lines, NO_DRAFT)}
          nameOf={nameOf}
          itemsPath={`/empresa/${companyId}/insumos`}
          back={toStart}
          onCount={(entry) => openEntry(entry, VALUE_STEP)}
          onItem={(id) => open(`item-${id}`, VALUE_STEP)}
          onRecipe={(id) => open(`receita-${id}`)}
          {...costs}
        />
      );
    if (wanted === USAGE_STEP && value)
      return (
        <UsageList
          value={value}
          back={toStart}
          onOpen={(id) => open(`saiu-${id}`)}
          {...costs}
        />
      );
    const usedId = USAGE_ITEM_STEP.exec(wanted)?.[1];
    if (usedId && value) {
      return (
        <UsageItem
          value={value}
          itemId={usedId}
          base={`/empresa/${companyId}`}
          dayOf={costs.dayOf}
          back={{ label: "Voltar", onClick: () => close(USAGE_STEP) }}
          onCount={
            items.some((one) => one.id === usedId)
              ? () => open(`item-${usedId}`, wanted)
              : null
          }
          onUpdate={() => close(USAGE_STEP)}
        />
      );
    }
    const recipeOf = items.find(
      (one) => one.id === RECIPE_STEP.exec(wanted)?.[1],
    );
    if (recipeOf && value)
      return (
        <RecipeChange
          value={value}
          item={recipeOf}
          back={{ label: "Voltar", onClick: () => close(VALUE_STEP) }}
          onUse={() =>
            storeCosts({ countId, itemId: recipeOf.id }, (isStored) => {
              if (isStored) close(VALUE_STEP);
            })
          }
          onKeep={() => close(VALUE_STEP)}
        />
      );
    const ask = (go: () => void) => () =>
      count.cancelled
        ? toast({
            tone: "danger",
            message: "Traga a contagem de volta para corrigir.",
          })
        : go();
    return (
      <ClosedCount
        data={data}
        groups={groupsOf(data, lines, NO_DRAFT)}
        value={value}
        today={today}
        userId={userId}
        listPath={listPath}
        nameOf={nameOf}
        onCount={(entry) => ask(() => openEntry(entry))()}
        onItem={(id) => ask(() => open(`item-${id}`))()}
        onChangeDay={() => open("dia")}
        onCancel={cancelThis}
        onRestore={() => restore(countId)}
      >
        {value && (
          // As wide as a card on the computer, not as the page.
          <div className="lg:max-w-xl">
            <StockTotalCard
              value={value}
              day={formatDay(count.date, today)}
              onOpen={() => open(VALUE_STEP)}
              {...costs}
            />
          </div>
        )}
        {value && data.last && (
          // Side by side on the computer, as wide as their words.
          <div className="flex flex-col gap-2.5 lg:flex-row lg:[&>*]:w-auto">
            <ButtonLink variant="secondary" href={costOf(countId)}>
              Custo da comida desde {formatDay(data.last.date, today)}
            </ButtonLink>
            <Button variant="secondary" onClick={() => open(USAGE_STEP)}>
              O que saiu desde {formatDay(data.last.date, today)}
            </Button>
          </div>
        )}
        {problem}
        {draft.answers.length > 0 && !count.cancelled && (
          <div className="flex flex-col gap-3 rounded-card border border-simulated bg-surface p-4">
            <p>
              Você contou {itemsCount(draft.answers.length)} neste celular que
              ainda não entrou nesta contagem.
            </p>
            <Button
              variant="secondary"
              onClick={async () => {
                if (await send()) toast({ message: "Entrou na contagem." });
              }}
            >
              Colocar na contagem
            </Button>
          </div>
        )}
      </ClosedCount>
    );
  }

  // --- closing, and the places ----------------------------------------------

  if (wanted === "terminar")
    return (
      <Closing
        missing={missingIn(groups)}
        nameOf={nameOf}
        hasPlaces={hasPlaces}
        back={toStart}
        onCount={(entry) => openEntry(entry, "terminar")}
        onFinish={() => finish({ missing: true })}
        onBack={() => close()}
      >
        {problem}
      </Closing>
    );

  if (wanted === BEFORE_STEP && before)
    return (
      <BeforeClosing
        before={before}
        day={formatDay(before.date, today)}
        isUpdated={before.isUpdated}
        back={toStart}
        onUpdate={() =>
          storeCosts({ countId: before.id }, (isUpdated) =>
            setBefore({ ...before, isUpdated }),
          )
        }
        onFinish={() => finish({ missing: true, before: true })}
      >
        {problem}
      </BeforeClosing>
    );

  const active = places.filter((one) => !one.archived);
  const toArrange: Back = {
    label: "Voltar",
    onClick: () => close("arrumar"),
  };
  const renamed = active.find(({ id }) => id === NAME_STEP.exec(wanted)?.[1]);
  if (renamed)
    return (
      <PlaceName
        key={wanted}
        start={renamed.name}
        label="Salvar"
        hint={PLACE_HINT}
        back={toArrange}
        onAnswer={async (name) => {
          const call = (to: string, seen: string) =>
            renamePlace({ companyId, placeId: renamed.id, name: to, seen });
          if (name !== renamed.name) {
            const result = await call(name, renamed.name).catch(() => null);
            if (result?.status !== "ok")
              return (
                result?.message ??
                "Sem internet. Tente de novo quando ela voltar."
              );
            toast({
              message: result.message,
              undo: () => void change(() => call(renamed.name, name)),
            });
          }
          close("arrumar");
          return null;
        }}
      />
    );

  if (wanted === "lugar-novo")
    return (
      <PlaceName
        label="Criar lugar"
        hint={
          active.length > 0
            ? PLACE_HINT
            : `${PLACE_HINT} Depois é só contar dentro dele: o que você contar lá fica nesse lugar.`
        }
        back={{ label: "Voltar", onClick: () => close() }}
        onAnswer={async (name) => {
          const result = await createPlace({
            companyId,
            id: newId(),
            name,
          }).catch(() => null);
          if (result?.status !== "ok")
            return (
              result?.message ??
              "Sem internet. Para criar um lugar, espere ela voltar."
            );
          if (result.message) toast({ message: result.message });
          close(`lugar-${result.id}`);
          return null;
        }}
      />
    );

  if (wanted === "arrumar" && active.length > 0)
    return (
      <ArrangePlaces
        places={active}
        back={toStart}
        onOrder={(order) => change(() => orderPlaces({ companyId, order }))}
        onRename={(placeId) => open(`nome-${placeId}`)}
        onArchive={async (placeId) => {
          // What is on this phone goes first, so it stays in the total.
          if (latest.current.answers.length > 0 && !(await send()))
            return toast({ tone: "danger", message: OFFLINE });
          await change(
            () => archivePlace({ companyId, placeId }),
            () => void change(() => restorePlace({ companyId, placeId })),
          );
        }}
      />
    );

  const part = PLACE_STEP.exec(wanted)?.[1];
  const place =
    hasPlaces && part !== undefined
      ? groups.find((one) => one.placeId === toPlaceId(part))
      : undefined;
  if (place) {
    const whereIs = (item: LinkedItem) => {
      const spots = entriesOf(item.id);
      const unplaced = spots.find((one) => one.placeId === null);
      if (unplaced?.answer)
        return `Já contado sem lugar: ${answerText(unplaced.answer, item)}`;
      return (
        spots
          .filter((one) => one.placeId !== null)
          .map((one) =>
            one.answer
              ? `Já contado em ${nameOf(one.placeId)}: ${answerText(one.answer, item)}`
              : `Está em ${nameOf(one.placeId)}`,
          )
          .join(" · ") || NO_PLACE
      );
    };
    const isFixed = place.placeId === null || place.archived;
    return (
      <PlaceList
        key={wanted}
        title={nameOf(place.placeId)}
        group={place}
        more={
          isFixed
            ? []
            : items
                .filter(
                  (item) =>
                    !item.archived &&
                    !place.entries.some((one) => one.item.id === item.id),
                )
                .map((item) => ({ item, line: whereIs(item) }))
        }
        back={{ label: "Lugares", onClick: leavePlace }}
        onCount={(entry) => openEntry(entry)}
        onAdd={(item) => open(stepOf(item.id, place.placeId), "mais")}
        main={{ label: "Pronto", onClick: leavePlace }}
      >
        {place.archived && (
          <p className="text-simulated">
            Este lugar saiu da lista. O que foi contado aqui continua nesta
            contagem: não conte de novo em outro lugar.
          </p>
        )}
        {place.placeId === null && (
          <p className="text-muted">
            Para guardar um insumo num lugar, abra o lugar e conte lá.
          </p>
        )}
      </PlaceList>
    );
  }

  // --- the start ------------------------------------------------------------

  const tag = `Aberta · fim de ${formatDay(count.date, today)}`;
  // Leaving the count sends what is still on the phone.
  const out: Back =
    draft.answers.length === 0
      ? toList
      : {
          label: "Estoque",
          onClick: () => void send().finally(() => router.push(listPath)),
        };
  const cancelButton = (
    <Button
      variant="dangerLink"
      loadingLabel="Cancelando…"
      onClick={cancelThis}
    >
      Cancelar contagem
    </Button>
  );

  if (!hasPlaces)
    return (
      <PlaceList
        title="Contar estoque"
        group={groups[0]}
        more={null}
        back={out}
        tag={tag}
        explain={NO_VALUE_YET}
        onCount={(entry) => openEntry(entry)}
        main={{
          label: "Terminar contagem",
          loadingLabel: "Terminando…",
          onClick: () => finish(),
        }}
        end={
          <div className="flex flex-wrap justify-between gap-x-4">
            <Button variant="link" onClick={() => open("lugar-novo")}>
              Guarda em mais de um lugar? Separar por lugar
            </Button>
            {progress.counted > 0 && progress.counted < progress.items && (
              <Button
                variant="link"
                loadingLabel="Salvando…"
                onClick={() => finish()}
              >
                Terminar contagem
              </Button>
            )}
            {cancelButton}
          </div>
        }
      >
        {problem}
      </PlaceList>
    );

  const counted = countedItems(groups);
  return (
    <Places
      groups={groups}
      back={out}
      tag={tag}
      meaning={`${progressLine(progress.counted, progress.items)}. ${NO_VALUE_YET}`}
      open={open}
      onFinish={() => finish()}
      end={
        <>
          {counted.length > 0 && (
            <CountTable
              rows={counted}
              hasPlaces
              nameOf={nameOf}
              value={null}
              meaning="O que já foi contado de cada insumo, somando os lugares."
            />
          )}
          <div className="flex justify-end">{cancelButton}</div>
        </>
      }
    >
      {problem}
    </Places>
  );
}
