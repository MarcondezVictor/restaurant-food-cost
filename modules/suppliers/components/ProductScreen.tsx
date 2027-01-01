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
import { NO_INVOICE_NAME } from "../rules.ts";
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
        title="How is it written on the invoice?"
        back={{ label: "Back", onClick: () => openStep(null) }}
        note={product.itemName}
        screen="nota"
      >
        <NameForm
          action={nameOnInvoice}
          fields={fields}
          label="Name on the invoice"
          hint="Copy it as it is on the invoice, like “WHITE EGGS BOX 360”. If you do not know it, leave it blank."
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
        <RowAnswer label="Arrives in" answer={product.wayLabel} />
      </div>
      <Rows label="Answers">
        {product.missing && (
          <Row
            href={`${itemPath}?passo=peso`}
            end={<StatusBadge status="missing" />}
          >
            <RowAnswer label="Needed for the cost" answer={product.missing} />
          </Row>
        )}
        <Row onClick={() => openStep("nota")}>
          <RowAnswer
            label="Name on the invoice"
            answer={product.invoiceName ?? NO_INVOICE_NAME}
          />
        </Row>
      </Rows>
      <div className="flex flex-wrap justify-between gap-x-4">
        <TextLink href={itemPath}>Open the ingredient</TextLink>
        <Button
          variant="dangerLink"
          loadingLabel="Removing…"
          onClick={async () => {
            if (await remove(product.id)) router.replace(supplierPath);
          }}
        >
          Remove from the list
        </Button>
      </div>
    </Frame>
  );
}
