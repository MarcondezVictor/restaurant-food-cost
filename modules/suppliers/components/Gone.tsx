import { Screen } from "@/components/ui/Screen";
import { TextLink } from "@/components/ui/TextLink";
import type { Supplier } from "../types.ts";

// The address of a supplier that is archived, or that is not of this company.
export function SupplierGone({
  listPath,
  supplier,
}: {
  listPath: string;
  supplier: Supplier | null;
}) {
  return (
    <Screen
      title={supplier?.name ?? "Fornecedor não encontrado"}
      back={{ label: "Fornecedores", href: listPath }}
    >
      <p>
        {supplier
          ? "Este fornecedor está arquivado. Traga de volta para mexer na lista dele."
          : "Esse link não é de um fornecedor da sua lista."}
      </p>
      {supplier && (
        <TextLink href={`${listPath}/arquivados`}>Ver arquivados</TextLink>
      )}
    </Screen>
  );
}
