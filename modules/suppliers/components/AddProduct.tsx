"use client";

// Puts a product in the list of a supplier: which item, and how it arrives.
// Both questions run on the phone; the item is in the address (?insumo=…), so
// the wizard of a new item can come back with it already picked.
import { useRouter, useSearchParams } from "next/navigation";
import { useRef, useState } from "react";
import { BottomBar } from "@/components/ui/BottomBar";
import { ButtonLink } from "@/components/ui/Button";
import { Row, Rows, RowTitle } from "@/components/ui/Rows";
import { StatusLine } from "@/components/ui/StatusLine";
import { useToast } from "@/components/ui/Toast";
import { removePackages } from "@/modules/items/actions";
import {
  AnotherPackage,
  PACKAGE_STEPS,
} from "@/modules/items/components/AnotherPackage";
import { Frame } from "@/modules/items/components/Frame";
import type { OpenStep } from "@/modules/items/components/openStep";
import { OptionButtons } from "@/modules/items/components/questions";
import { SearchField } from "@/modules/items/components/SearchField";
import type { StoredItem } from "@/modules/items/stored";
import { cleanName, searchKey } from "@/modules/items/text";
import { addProduct, removeProduct } from "../actions.ts";
import { waysOf } from "../rules.ts";
import type { AddProductResult, Product, Supplier, Way } from "../types.ts";
import { OFFLINE, useChange } from "./useChange.ts";

export function AddProduct({
  companyId,
  supplierPath,
  back = supplierPath,
  opens,
  supplier,
  items,
  products,
}: {
  companyId: string;
  // "colocar" and "insumo-novo" are under it.
  supplierPath: string;
  // Opened from an invoice: where "‹" goes, and what opens after the product
  // is in, with its id at the end. Without them, the supplier.
  back?: string;
  opens?: string;
  supplier: Supplier;
  // What can be bought.
  items: StoredItem[];
  products: Product[];
}) {
  const router = useRouter();
  const params = useSearchParams();
  const toast = useToast();
  const change = useChange();
  const saving = useRef(false);
  // About one item: another one starts with no message.
  const [error, setError] = useState<{ itemId: string; message: string }>();

  const item = items.find(({ id }) => id === params.get("insumo"));
  const step = params.get("passo") ?? "";

  if (!item)
    return <WhichItem supplierPath={supplierPath} back={back} items={items} />;

  // true when it is in. `made`: a package made here, so the undo takes it too.
  async function save(
    call: () => Promise<AddProductResult>,
    made?: string,
  ): Promise<boolean> {
    const result = await call().catch((): AddProductResult => ({
      status: "error",
      message: OFFLINE,
    }));
    if (result.status === "error") {
      setError({ itemId: item!.id, message: result.message });
      return false;
    }
    const { message, productId } = result;
    toast({
      message,
      undo: () =>
        void change(async () => {
          const ids = { companyId, supplierId: supplier.id, productId };
          const removed = await removeProduct(ids);
          return removed.status === "error" || made === undefined
            ? removed
            : await removePackages({
                companyId,
                itemId: item!.id,
                packageIds: [made],
              });
        }),
    });
    router.replace(opens ? opens + productId : supplierPath);
    return true;
  }

  // One at a time, and nothing more after the product is in: the screen of
  // the supplier is opening.
  async function once(work: () => Promise<boolean>) {
    if (saving.current) return true;
    saving.current = true;
    setError(undefined);
    saving.current = await work();
    return saving.current;
  }

  const add = (way: Way) =>
    addProduct({
      companyId,
      supplierId: supplier.id,
      itemId: item.id,
      ...way,
      baseUnit: item.baseUnit,
    });

  const address = `?insumo=${item.id}`;
  const openStep: OpenStep = (to) =>
    to
      ? window.history.pushState(null, "", `${address}&passo=${to}`)
      : window.history.replaceState(null, "", address);

  const message = error?.itemId === item.id && (
    <StatusLine tone="danger">{error.message}</StatusLine>
  );

  if (PACKAGE_STEPS.includes(step))
    return (
      <AnotherPackage
        ids={{ companyId, itemId: item.id }}
        item={item}
        step={step}
        message={message}
        openStep={openStep}
        onSave={async (addPackage) => {
          await once(async () => {
            const made = await addPackage().catch(
              () => ({ status: "error", message: OFFLINE }) as const,
            );
            if (made.status !== "ok") {
              setError({ itemId: item.id, message: made.message });
              // The question is not about what is stored any more.
              if (made.status === "conflict") openStep(null);
              return false;
            }
            // The package is in. If the product fails, it is offered in the
            // question before, with the reason.
            const { packageId } = made;
            const added = await save(
              () => add({ packageId, looseUnit: null }),
              packageId,
            );
            if (!added) openStep(null);
            return added;
          });
        }}
      />
    );

  return (
    <Frame
      title="Como ele chega?"
      back={{ label: "Voltar", href: `${supplierPath}/colocar` }}
      note={item.name}
      screen={`chega ${item.id}`}
      message={message}
    >
      <Ways
        item={item}
        products={products}
        onPick={(way) => once(() => save(() => add(way)))}
        onOther={() => openStep(PACKAGE_STEPS[0])}
      />
    </Frame>
  );
}

function WhichItem({
  supplierPath,
  back,
  items,
}: {
  supplierPath: string;
  back: string;
  items: StoredItem[];
}) {
  const [search, setSearch] = useState("");
  const wanted = searchKey(search);
  const found = items.filter((one) => searchKey(one.name).includes(wanted));
  const unknown = wanted !== "" && found.length === 0;
  const name = cleanName(search);
  return (
    <Frame
      title="Qual insumo?"
      back={{ label: "Voltar", href: back }}
      screen="insumo"
    >
      <p className="text-muted">Toque no insumo que esse fornecedor vende.</p>
      {items.length > 0 && <SearchField value={search} onChange={setSearch} />}
      {unknown && (
        <p role="status" className="text-muted">
          Nenhum insumo com esse nome.
        </p>
      )}
      {found.length > 0 && (
        <Rows label="Insumos">
          {found.map((one) => (
            <Row
              key={one.id}
              onClick={() =>
                window.history.pushState(null, "", `?insumo=${one.id}`)
              }
            >
              <RowTitle title={one.name} />
            </Row>
          ))}
        </Rows>
      )}
      <BottomBar>
        {/* The name goes along to the first question of the wizard. */}
        <ButtonLink
          variant="secondary"
          href={`${supplierPath}/insumo-novo${unknown ? `?passo=nome&nome=${encodeURIComponent(name)}` : ""}`}
        >
          {unknown ? `Cadastrar “${name}”` : "Cadastrar insumo novo"}
        </ButtonLink>
      </BottomBar>
    </Frame>
  );
}

function Ways({
  item,
  products,
  onPick,
  onOther,
}: {
  item: StoredItem;
  products: Product[];
  onPick: (way: Way) => Promise<boolean>;
  onOther: () => void;
}) {
  const [busy, setBusy] = useState(false);
  async function pick(way: Way) {
    setBusy(true);
    setBusy(await onPick(way));
  }
  return (
    <>
      <OptionButtons
        options={[
          ...waysOf(item, products).map(({ way, label, line, sold }) => ({
            label,
            line: sold ? "Já está na lista" : line,
            off: sold,
            picked: false,
            pick: () => void pick(way),
          })),
          {
            label:
              item.packages.length > 0
                ? "Outra embalagem"
                : "Cadastrar embalagem",
            picked: false,
            pick: onOther,
          },
        ]}
      />
      <p role="status" className="min-h-6 text-muted">
        {busy && "Colocando na lista…"}
      </p>
    </>
  );
}
