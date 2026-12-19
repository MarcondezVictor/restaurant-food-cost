import { BottomBar } from "@/components/ui/BottomBar";
import { ButtonLink } from "@/components/ui/Button";
import { WrongRolePage } from "@/lib/modules/AccessPages";
import { requireModule } from "@/lib/modules/guard";
import { Frame } from "@/modules/items/components/Frame";
import { WhoseInvoice } from "@/modules/purchases/components/Started";
import { getSuppliers } from "@/modules/suppliers/queries";

export default async function WhoseInvoicePage({
  params,
}: {
  params: Promise<{ companyId: string }>;
}) {
  const { companyId } = await params;
  const access = await requireModule("purchases.list", companyId);
  if (!access.allowed) return <WrongRolePage companyId={companyId} />;

  const suppliers = await getSuppliers(companyId);
  const path = `/empresa/${companyId}/compras`;

  return (
    <Frame
      title="De quem é a nota?"
      back={{ label: "Compras", href: path }}
      screen="fornecedor"
    >
      <WhoseInvoice
        companyId={companyId}
        userId={access.user.id}
        suppliers={suppliers}
      />
      <BottomBar>
        <ButtonLink href={`${path}/fornecedores/novo`} variant="secondary">
          Cadastrar fornecedor novo
        </ButtonLink>
      </BottomBar>
    </Frame>
  );
}
