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
      title={cancelled ? "Invoice cancelled" : "Invoice not found"}
      back={{ label: "Purchases", href: path }}
    >
      <p>
        {cancelled
          ? "Bring the invoice back to correct it."
          : "This link is not to an invoice on your list."}
      </p>
      {cancelled && (
        <TextLink href={`${path}/canceladas`}>See cancelled</TextLink>
      )}
    </Screen>
  );
}
