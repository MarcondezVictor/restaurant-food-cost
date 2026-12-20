"use client";

// One product that came: how much, and what the line cost.
import { useRef, useState } from "react";
import type { Back } from "@/components/ui/BackHeader";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Segmented } from "@/components/ui/Segmented";
import { Frame } from "@/modules/items/components/Frame";
import { Understood, useArmed } from "@/modules/items/components/questions";
import { divide, toFraction } from "@/modules/items/fraction";
import { MEASURES } from "@/modules/items/rules";
import { lowerFirst, understood } from "@/modules/items/text";
import type { BaseUnit, MeasureUnit } from "@/modules/items/types";
import { MAX_TYPED } from "@/modules/items/wizard";
import {
  checkLineDiscount,
  checkLineQuantity,
  checkLineValue,
  netTotal,
  plain,
} from "../rules.ts";
import {
  formatMoney,
  lastTime,
  quantityLabel,
  quantityOf,
  typedMoney,
  understoodPrice,
} from "../text.ts";
import type { DraftLine, InvoiceProduct, ProductHistory } from "../types.ts";
import { AnswerForm, goTo, isTyping } from "./AnswerForm.tsx";
import { MoneyField } from "./MoneyField.tsx";

// The first one is the one people say.
const UNITS: Record<BaseUnit, MeasureUnit[]> = {
  g: ["kg", "g"],
  ml: ["L", "ml"],
  un: ["un"],
};

// "1500" g as it would be typed: "1,5" kg. `unit` is null for packages.
function typedAs(quantity: string | null, units: readonly MeasureUnit[]) {
  const [unit = null] = units;
  const value = quantity === null ? null : toFraction(quantity);
  if (!value) return { text: "", unit };
  const text = plain(divide(value, MEASURES[unit ?? "un"].factor));
  return { text: text.replace(".", ","), unit };
}

type Errors = { quantity?: string; value?: string; discount?: string };

export function ProductLine({
  line,
  product,
  last,
  back,
  onDone,
  onRemove,
  onAnother,
}: {
  // undefined: it was not in the invoice yet.
  line?: DraftLine;
  product: InvoiceProduct;
  last: ProductHistory["paid"];
  back: Back;
  onDone: (typed: {
    quantity: string;
    value: string;
    discount: string;
  }) => void;
  onRemove?: () => void;
  onAnother?: () => void;
}) {
  const armed = useArmed();
  const form = useRef<HTMLFormElement>(null);
  const units = product.looseUnit ? UNITS[product.looseUnit] : [];
  const [quantity, setQuantity] = useState(() =>
    typedAs(line?.quantity ?? null, units),
  );
  const [value, setValue] = useState(typedMoney(line?.value ?? ""));
  // null: nobody said that it had one.
  const [discount, setDiscount] = useState(
    line && line.discount !== "0.00" ? typedMoney(line.discount) : null,
  );
  const [errors, setErrors] = useState<Errors>({});
  const clear = (field: keyof Errors) =>
    setErrors((old) => ({ ...old, [field]: undefined }));

  const much = checkLineQuantity(quantity.text, quantity.unit);
  const cost = checkLineValue(value);
  const off = checkLineDiscount(discount ?? "", cost.ok ? cost.value : "0.00");
  const net =
    cost.ok && off.ok
      ? netTotal({ value: cost.value, discount: off.value })
      : null;

  function answer(sent: HTMLFormElement) {
    // "Next" on the keyboard, with the value still to type.
    if (much.ok && value.trim() === "" && isTyping(sent, "quantity"))
      return goTo(sent, "value");
    if (much.ok && cost.ok && off.ok)
      return onDone({
        quantity: much.value,
        value: cost.value,
        discount: off.value,
      });
    setErrors({
      quantity: much.ok ? undefined : much.message,
      value: cost.ok ? undefined : cost.message,
      // Without a value there is nothing to compare it with yet.
      discount: !cost.ok || off.ok ? undefined : off.message,
    });
  }

  return (
    <Frame
      title={`Quanto veio de ${lowerFirst(product.itemName)}?`}
      back={back}
      note={product.title}
      screen={`linha ${line?.id ?? product.id}`}
    >
      <AnswerForm ref={form} label="Pronto" onAnswer={answer}>
        {last && (
          <p className="text-muted">
            {lastTime(product, { quantities: [], paid: last })}
          </p>
        )}
        <Field
          label={quantityLabel(product)}
          name="quantity"
          inputMode="decimal"
          autoComplete="off"
          autoFocus
          maxLength={MAX_TYPED}
          value={quantity.text}
          onChange={(text) => {
            setQuantity({ ...quantity, text });
            clear("quantity");
          }}
          error={errors.quantity}
          beside={
            units.length > 1 && (
              <Segmented
                label="Medida"
                name="unit"
                options={units.map((one) => ({ value: one, label: one }))}
                value={quantity.unit!}
                onChange={(unit) =>
                  setQuantity({ ...quantity, unit: unit as MeasureUnit })
                }
              />
            )
          }
        />
        {units.length > 1 && (
          <Understood text={understood(quantity.text, quantity.unit!)} />
        )}
        {last && !line && (
          <Button
            variant="secondary"
            // The tap that opened this screen does not answer it.
            disabled={!armed}
            onClick={() => {
              setQuantity(typedAs(last.quantity, units));
              clear("quantity");
              goTo(form.current, "value");
            }}
          >
            {quantityOf(product, last.quantity)}, como da última vez
          </Button>
        )}
        <MoneyField
          label="Valor da linha"
          name="value"
          hint={`O valor de tudo junto, não de ${product.packageName === null ? "um só" : "cada embalagem"}. Se veio de graça, 0.`}
          value={value}
          onChange={(text) => {
            setValue(text);
            clear("value");
          }}
          error={errors.value}
        />
        {discount !== null && (
          <MoneyField
            label="Desconto da linha"
            name="discount"
            value={discount}
            onChange={(text) => {
              setDiscount(text);
              clear("discount");
            }}
            error={errors.discount}
          />
        )}
        <Understood
          text={[
            discount !== null && net ? `Fica ${formatMoney(net)}.` : "",
            understoodPrice(product, much.ok ? much.value : null, net),
          ]
            .filter(Boolean)
            .join(" ")}
        />
        <div className="flex flex-wrap justify-between gap-x-4">
          {discount === null && (
            <Button variant="link" onClick={() => setDiscount("")}>
              Teve desconto nesta linha
            </Button>
          )}
          {onAnother && (
            <Button variant="link" onClick={onAnother}>
              Outra linha deste produto
            </Button>
          )}
          {onRemove && (
            <Button variant="dangerLink" onClick={onRemove}>
              Não veio
            </Button>
          )}
        </div>
      </AnswerForm>
    </Frame>
  );
}
