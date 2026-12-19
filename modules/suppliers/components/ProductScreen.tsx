"use client";

// One product of a supplier: how it arrives and its name on the invoice.
import { useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Row, RowAnswer, Rows } from "@/components/ui/Rows";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { TextLink } from "@/components/ui/TextLink";
import { useToast } from "@/components/ui/Toast";
import { Frame } from "@/modules/items/components/Frame";
import { openStep } from "@/modules/items/components/openStep";
import { nameOnInvoice } from "../actions.ts";
import type { Product, Supplier } from "../types.ts";
import { Mark } from "./Mark.tsx";
import { NameForm } from "./NameForm.tsx";
import { useRemoveProduct } from "./useChange.ts";
import { useUndoName } from "./useUndoName.ts";

export function ProductScreen({
  companyId,
  supplierPath,
  supplier,
  product,
}: {
  companyId: string;
  supplierPath: string;
  supplier: Supplier;
  product: Product;
}) {
  const router = useRouter();
  const toast = useToast();
  const { remove } = useRemoveProduct(companyId, supplier.id);
  const undoName = useUndoName(nameOnInvoice);
  const itemPath = `/empresa/${companyId}/insumos/${product.itemId}`;

  if (useSearchParams().get("passo") === "nota") {
    const seen = product.invoiceName ?? "";
    const fields = { companyId, id: product.id, seen };
    return (
      <Frame
        title="Como ele aparece na nota?"
        back={{ label: "Voltar", onClick: () => openStep(null) }}
        note={product.itemName}
        screen="nota"
      >
        <NameForm
          action={nameOnInvoice}
          fields={fields}
          label="Nome na nota"
          hint="Copie igual à nota, como “OVO BCO CX 360”. Se não souber, deixe em branco."
          start={seen}
          capitalize="characters"
          onSaved={({ message, name }) => {
            openStep(null);
            toast({
              message,
              undo: name === seen ? undefined : () => undoName(fields, name),
            });
          }}
        />
      </Frame>
    );
  }

  return (
    <Frame
      title={product.itemName}
      back={{ label: supplier.name, href: supplierPath }}
      screen="produto"
      question={false}
    >
      {product.mark && <Mark>{product.mark}</Mark>}
      <div className="flex min-h-14 flex-col justify-center rounded-card border border-border bg-surface px-4 py-1.5">
        <RowAnswer label="Chega em" answer={product.wayLabel} />
      </div>
      <Rows label="Respostas">
        {product.missing && (
          <Row
            href={`${itemPath}?passo=peso`}
            end={<StatusBadge status="missing" />}
          >
            <RowAnswer
              label="Sem isso não dá para saber o custo"
              answer={product.missing}
            />
          </Row>
        )}
        <Row onClick={() => openStep("nota")}>
          <RowAnswer
            label="Nome na nota"
            answer={product.invoiceName ?? "Ainda sem nome"}
          />
        </Row>
      </Rows>
      <div className="flex flex-wrap justify-between gap-x-4">
        <TextLink href={itemPath}>Abrir o insumo</TextLink>
        <Button
          variant="dangerLink"
          loadingLabel="Tirando…"
          onClick={async () => {
            if (await remove(product.id)) router.replace(supplierPath);
          }}
        >
          Tirar da lista
        </Button>
      </div>
    </Frame>
  );
}
