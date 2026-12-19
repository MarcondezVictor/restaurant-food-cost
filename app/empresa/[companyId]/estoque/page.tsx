import { BottomBar } from "@/components/ui/BottomBar";
import { ButtonLink } from "@/components/ui/Button";
import { Screen } from "@/components/ui/Screen";
import { TextLink } from "@/components/ui/TextLink";
import { WrongRolePage } from "@/lib/modules/AccessPages";
import { requireModule } from "@/lib/modules/guard";
import { CountList } from "@/modules/inventory/components/CountList";
import { OpenCount } from "@/modules/inventory/components/OpenCount";
import { getCounts, getOpenCount } from "@/modules/inventory/queries";
import { readPage } from "@/modules/purchases/components/PurchaseList";
import { dayOf } from "@/modules/purchases/rules";

export default async function StockPage({
  params,
  searchParams,
}: {
  params: Promise<{ companyId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { companyId } = await params;
  const access = await requireModule("inventory.counts", companyId);
  if (!access.allowed) return <WrongRolePage companyId={companyId} />;

  const page = readPage((await searchParams).pagina);
  const [{ counts, more }, open] = await Promise.all([
    getCounts(companyId, { page }),
    getOpenCount(companyId),
  ]);
  const path = `/empresa/${companyId}/estoque`;
  const today = dayOf(new Date());

  return (
    <Screen title="Estoque">
      {open && <OpenCount companyId={companyId} count={open} today={today} />}
      <CountList
        path={path}
        listPath={`${path}?`}
        counts={counts}
        today={today}
        page={page}
        more={more}
        empty={
          open
            ? "Nenhuma contagem terminada ainda."
            : "Nenhuma contagem ainda. Duas contagens e as compras entre elas mostram o custo da comida."
        }
      />
      <TextLink href={`${path}/canceladas`}>Ver canceladas</TextLink>
      <BottomBar>
        <ButtonLink href={open ? `${path}/${open.id}` : `${path}/contar`}>
          {open ? "Continuar contagem" : "Contar estoque"}
        </ButtonLink>
      </BottomBar>
    </Screen>
  );
}
