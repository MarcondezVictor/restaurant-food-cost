"use client";

// The sales of a period (issue 113): the total, whether to split it, and the food.
// One question on each step, kept in the address, so the back button of the
// phone goes one question back. Saving goes back to the period, with the undo.
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import type { Back } from "@/components/ui/BackHeader";
import { Button } from "@/components/ui/Button";
import { StatusLine } from "@/components/ui/StatusLine";
import { useToast } from "@/components/ui/Toast";
import { OFFLINE, useChange } from "@/modules/inventory/components/useChange";
import { Frame, Opening, useHydrated } from "@/modules/items/components/Frame";
import { OptionButtons } from "@/modules/items/components/questions";
import { AnswerForm, goTo } from "@/modules/purchases/components/AnswerForm";
import { MoneyField } from "@/modules/purchases/components/MoneyField";
import { typedMoney } from "@/modules/purchases/text";
import { saveSales, undoSales } from "../actions.ts";
import {
  beverageOf,
  checkFood,
  checkSales,
  isAboveSales,
  percentOf,
} from "../rules.ts";
import {
  aboveSalesPhrase,
  FOOD_QUESTION,
  restLine,
  SALES_OUT,
  salesQuestion,
  SPLIT_QUESTION,
} from "../text.ts";
import type { SalesForm, SalesResult } from "../types.ts";

const SPLIT = "separar";
const FOOD = "comida";

type Props = {
  companyId: string;
  countId: string;
  today: string;
  form: SalesForm;
};

export function SalesScreen(props: Props) {
  const origin: Back & { href: string } = {
    label: "Custo da comida",
    href: `/empresa/${props.companyId}/custo/${props.countId}`,
  };
  if (!useHydrated()) return <Opening back={origin}>Abrindo…</Opening>;
  return <Steps {...props} origin={origin} />;
}

function Steps({
  companyId,
  countId,
  today,
  form,
  origin,
}: Props & { origin: Back & { href: string } }) {
  const router = useRouter();
  const toast = useToast();
  const change = useChange();
  const { period, sales, sold, canSplit } = form;
  // Correcting: the numbers of this period, never of another one.
  const [total, setTotal] = useState(sales ? typedMoney(sales.total) : "");
  const [food, setFood] = useState(sales?.food ? typedMoney(sales.food) : "");
  // The total that was read, once "Continuar" was tapped.
  const [read, setRead] = useState<string | null>(null);
  // The total that "Está certo" answered for.
  const [isSure, setSure] = useState<string | null>(null);
  const [error, setError] = useState<string>();
  const [failure, setFailure] = useState<string>();
  const [busy, setBusy] = useState(false);

  const wanted = useSearchParams().get("passo");
  // Opened again in the middle: the total is asked first.
  const step = read === null || !canSplit ? null : wanted;
  const go = (passo: string | null, replace = false) =>
    window.history[replace ? "replaceState" : "pushState"](
      null,
      "",
      passo === null ? window.location.pathname : `?passo=${passo}`,
    );
  const back: Back =
    step === null
      ? origin
      : {
          label: "Voltar",
          onClick: () => go(step === FOOD ? SPLIT : null, true),
        };

  async function save(value: { total: string; food: string | null }) {
    if (busy) return;
    setBusy(true);
    setFailure(undefined);
    const result = await saveSales({
      companyId,
      countId,
      ...value,
      // The days on the screen: refused if the period has other days now.
      opening: period.opening,
      closing: period.closing,
    }).catch((): SalesResult => ({ status: "error", message: OFFLINE }));
    if (result.status === "error") {
      setBusy(false);
      setFailure(result.message);
      return;
    }
    const { id, message } = result;
    toast({
      message,
      undo: () => void change(() => undoSales({ companyId, id })),
    });
    router.replace(origin.href);
  }

  const failed = failure && <StatusLine tone="danger">{failure}</StatusLine>;

  if (step === SPLIT)
    return (
      <Frame title={SPLIT_QUESTION} back={back} screen="separar">
        <OptionButtons
          options={[
            {
              label: "Só o total",
              picked: !!sales && sales.food === null,
              pick: () => void save({ total: read!, food: null }),
            },
            {
              label: "Separar",
              picked: !!sales?.food,
              pick: () => go(FOOD),
            },
          ]}
        />
        {busy && (
          <p role="status" className="text-muted">
            Salvando…
          </p>
        )}
        {failed}
      </Frame>
    );

  if (step === FOOD) {
    const checked = checkFood(food, read!);
    return (
      <Frame title={FOOD_QUESTION} back={back} screen="comida">
        <AnswerForm
          label="Salvar"
          loading={busy}
          loadingLabel="Salvando…"
          onAnswer={async (form) => {
            if (!checked.ok) {
              setError(checked.message);
              return goTo(form, "food");
            }
            await save({ total: read!, food: checked.value });
          }}
        >
          <MoneyField
            label="Comida"
            name="food"
            autoFocus
            value={food}
            onChange={(next) => {
              setFood(next);
              setError(undefined);
            }}
            error={error}
          />
          {checked.ok && <p>{restLine(beverageOf(read!, checked.value))}</p>}
          {failed}
        </AnswerForm>
      </Frame>
    );
  }

  const checkedTotal = checkSales(total);
  const isAbove =
    checkedTotal.ok &&
    isAboveSales(sold, checkedTotal.value) &&
    isSure !== checkedTotal.value;
  // Only after "Continuar": while typing, every number is below the cost.
  const isAsked = isAbove && read === checkedTotal.value;
  const next = (value: string) => {
    if (!canSplit) return void save({ total: value, food: null });
    setRead(value);
    go(SPLIT);
  };
  return (
    <Frame title={salesQuestion(period, today)} back={back} screen="total">
      <AnswerForm
        label="Continuar"
        loading={busy}
        loadingLabel="Salvando…"
        onAnswer={(form) => {
          if (!checkedTotal.ok) {
            setError(checkedTotal.message);
            return goTo(form, "total");
          }
          if (isAbove) return setRead(checkedTotal.value);
          next(checkedTotal.value);
        }}
      >
        <MoneyField
          label="Vendas"
          hint={SALES_OUT}
          name="total"
          autoFocus
          value={total}
          onChange={(value) => {
            setTotal(value);
            setRead(null);
            setError(undefined);
          }}
          error={error}
        />
        {isAsked && (
          <div className="flex flex-col gap-2 rounded-card border border-simulated bg-surface p-4">
            <p>{aboveSalesPhrase(percentOf(sold!, checkedTotal.value))}</p>
            <div>
              <Button
                variant="secondary"
                onClick={() => {
                  setSure(checkedTotal.value);
                  next(checkedTotal.value);
                }}
              >
                Está certo
              </Button>
            </div>
          </div>
        )}
        {failed}
      </AnswerForm>
    </Frame>
  );
}
