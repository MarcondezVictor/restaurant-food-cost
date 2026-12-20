import { BottomBar } from "@/components/ui/BottomBar";
import { ButtonLink } from "@/components/ui/Button";
import { Screen } from "@/components/ui/Screen";
import { TextLink } from "@/components/ui/TextLink";
import { WrongRolePage } from "@/lib/modules/AccessPages";
import { requireModule } from "@/lib/modules/guard";
import { SupplierList } from "@/modules/suppliers/components/SupplierList";
import { getSuppliers } from "@/modules/suppliers/queries";

export default async function SuppliersPage({
  params,
}: {
  params: Promise<{ companyId: string }>;
}) {
  const { companyId } = await params;
  const access = await requireModule("suppliers.list", companyId);
  if (!access.allowed) return <WrongRolePage companyId={companyId} />;

  const suppliers = await getSuppliers(companyId);
  const list = `/empresa/${companyId}/compras/fornecedores`;

  return (
    <Screen
      title="Fornecedores"
      back={{ label: "Compras", href: `/empresa/${companyId}/compras` }}
    >
      <SupplierList listPath={list} suppliers={suppliers} />
      <TextLink href={`${list}/arquivados`}>Ver arquivados</TextLink>
      <BottomBar>
        <ButtonLink href={`${list}/novo`}>Cadastrar fornecedor</ButtonLink>
      </BottomBar>
    </Screen>
  );
}
