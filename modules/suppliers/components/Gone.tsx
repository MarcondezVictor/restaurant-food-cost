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
      title={supplier?.name ?? "Supplier not found"}
      back={{ label: "Suppliers", href: listPath }}
    >
      <p>
        {supplier
          ? "This supplier is archived. Bring it back to change its list."
          : "This link is not for a supplier in your list."}
      </p>
      {supplier && (
        <TextLink href={`${listPath}/arquivados`}>See archived</TextLink>
      )}
    </Screen>
  );
}
