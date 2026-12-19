import { Screen } from "@/components/ui/Screen";
import { TextLink } from "@/components/ui/TextLink";

// The address of an invoice that cannot be opened here.
export function PurchaseGone({
  path,
  cancelled = false,
}: {
  path: string;
  cancelled?: boolean;
}) {
  return (
    <Screen
      title={cancelled ? "Nota cancelada" : "Nota não encontrada"}
      back={{ label: "Compras", href: path }}
    >
      <p>
        {cancelled
          ? "Traga a nota de volta para corrigir."
          : "Esse link não é de uma nota da sua lista."}
      </p>
      {cancelled && (
        <TextLink href={`${path}/canceladas`}>Ver canceladas</TextLink>
      )}
    </Screen>
  );
}
