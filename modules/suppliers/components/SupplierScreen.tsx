"use client";

// A supplier: what it sells, and the way to everything about it.
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { BottomBar } from "@/components/ui/BottomBar";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Row, Rows, RowTitle } from "@/components/ui/Rows";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { TextLink } from "@/components/ui/TextLink";
import { useToast } from "@/components/ui/Toast";
import { Frame } from "@/modules/items/components/Frame";
import { openStep } from "@/modules/items/components/openStep";
import { renameSupplier } from "../actions.ts";
import { productLine } from "../rules.ts";
import type { Product, Supplier } from "../types.ts";
import { Mark } from "./Mark.tsx";
import { NameForm } from "./NameForm.tsx";
import { NAME_HINT } from "./NewSupplier.tsx";
import { useArchiveSupplier } from "./useChange.ts";
import { useUndoName } from "./useUndoName.ts";

export function SupplierScreen({
  companyId,
  listPath,
  supplier,
  products,
}: {
  companyId: string;
  listPath: string;
  supplier: Supplier;
  // Only the ones in the list.
  products: Product[];
}) {
  const router = useRouter();
  const toast = useToast();
  const { archive } = useArchiveSupplier(companyId);
  const undoName = useUndoName(renameSupplier);
  const path = `${listPath}/${supplier.id}`;

  if (useSearchParams().get("passo") === "nome") {
    const fields = { companyId, id: supplier.id, seen: supplier.name };
    return (
      <Frame
        title="Que nome você dá para ele?"
        back={{ label: "Voltar", onClick: () => openStep(null) }}
        screen="nome"
      >
        <NameForm
          action={renameSupplier}
          fields={fields}
          label="Nome da empresa"
          hint={NAME_HINT}
          start={supplier.name}
          onSaved={({ message, name }) => {
            openStep(null);
            toast({
              message,
              undo:
                name === fields.seen ? undefined : () => undoName(fields, name),
            });
          }}
        />
      </Frame>
    );
  }

  return (
    <Frame
      title={supplier.name}
      back={{ label: "Fornecedores", href: listPath }}
      screen="fornecedor"
      question={false}
    >
      {products.length === 0 ? (
        <p className="text-muted">
          Nenhum produto ainda. Coloque o que ele mais entrega.
        </p>
      ) : (
        <Rows label="Produtos">
          {products.map((one) => (
            <Row
              key={one.id}
              href={`${path}/${one.id}`}
              end={
                one.missing && (
                  <Link
                    href={`/empresa/${companyId}/insumos/${one.itemId}?passo=peso`}
                    className="relative z-10 -my-1.5 inline-flex min-h-14 items-center px-2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand"
                  >
                    <StatusBadge status="missing" />
                    <span className="sr-only">
                      {one.missing.replace("Falta", "")}, {one.itemName}
                    </span>
                  </Link>
                )
              }
            >
              <RowTitle title={one.itemName} line={productLine(one)} />
              {one.mark && <Mark>{one.mark}</Mark>}
            </Row>
          ))}
        </Rows>
      )}
      <TextLink href={`${path}/saiu`}>Ver o que saiu da lista</TextLink>
      <div className="flex flex-wrap justify-between gap-x-4">
        <Button variant="link" onClick={() => openStep("nome")}>
          Mudar nome
        </Button>
        <Button
          variant="dangerLink"
          loadingLabel="Arquivando…"
          onClick={async () => {
            if (await archive(supplier.id)) router.replace(listPath);
          }}
        >
          Arquivar fornecedor
        </Button>
      </div>
      <BottomBar>
        <ButtonLink href={`${path}/colocar`}>Colocar produto</ButtonLink>
      </BottomBar>
    </Frame>
  );
}
