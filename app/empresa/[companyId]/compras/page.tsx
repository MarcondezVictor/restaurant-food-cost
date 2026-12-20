import { BottomBar } from "@/components/ui/BottomBar";
import { ButtonLink } from "@/components/ui/Button";
import { Row, Rows, RowTitle } from "@/components/ui/Rows";
import { Screen } from "@/components/ui/Screen";
import { TextLink } from "@/components/ui/TextLink";
import { WrongRolePage } from "@/lib/modules/AccessPages";
import { requireModule } from "@/lib/modules/guard";
import {
  PurchaseList,
  readPage,
} from "@/modules/purchases/components/PurchaseList";
import { StartedInvoices } from "@/modules/purchases/components/Started";
import { getPurchases } from "@/modules/purchases/queries";
import { dayOf } from "@/modules/purchases/rules";
import { getSuppliers } from "@/modules/suppliers/queries";

export default async function PurchasesPage({
  params,
  searchParams,
}: {
  params: Promise<{ companyId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { companyId } = await params;
  const access = await requireModule("purchases.list", companyId);
  if (!access.allowed) return <WrongRolePage companyId={companyId} />;

  const { pagina, mostrar } = await searchParams;
  const page = readPage(pagina);
  const onlyToCheck = mostrar === "conferir";
  const [{ purchases, more }, suppliers] = await Promise.all([
    getPurchases(companyId, { page, onlyToCheck }),
    getSuppliers(companyId),
  ]);
  const path = `/empresa/${companyId}/compras`;

  return (
    <Screen title={onlyToCheck ? "Notas para conferir" : "Compras"}>
      {onlyToCheck ? (
        <TextLink href={path}>Mostrar todas</TextLink>
      ) : (
        <>
          <Rows label="Cadastro">
            <Row href={`${path}/fornecedores`}>
              <RowTitle title="Fornecedores" />
            </Row>
          </Rows>
          <StartedInvoices
            companyId={companyId}
            userId={access.user.id}
            suppliers={suppliers}
          />
        </>
      )}
      <PurchaseList
        path={path}
        listPath={`${path}?${onlyToCheck ? "mostrar=conferir&" : ""}`}
        purchases={purchases}
        today={dayOf(new Date())}
        page={page}
        more={more}
        empty={
          onlyToCheck
            ? "Nenhuma nota para conferir."
            : "Nenhuma nota ainda. Comece pela última que chegou."
        }
      />
      <TextLink href={`${path}/canceladas`}>Ver canceladas</TextLink>
      <BottomBar>
        <ButtonLink href={`${path}/lancar`}>Lançar nota</ButtonLink>
      </BottomBar>
    </Screen>
  );
}
