import { Screen } from "@/components/ui/Screen";
import { TextLink } from "@/components/ui/TextLink";
import { ToastProvider } from "@/components/ui/Toast";
import { WrongRolePage } from "@/lib/modules/AccessPages";
import { requireModule } from "@/lib/modules/guard";
import { isUuid } from "@/modules/core/rules";
import { isCounted } from "@/modules/inventory/queries";
import { ItemScreen } from "@/modules/items/components/ItemScreen";
import { getItem } from "@/modules/items/queries";
import { LastPriceCard } from "@/modules/purchases/components/LastPriceCard";
import { getLastPrice } from "@/modules/purchases/queries";
import { dayOf } from "@/modules/purchases/rules";
import { Sellers } from "@/modules/suppliers/components/Sellers";
import { getSellers } from "@/modules/suppliers/queries";
import { soldInNotes } from "@/modules/suppliers/rules";

export default async function ItemPage({
  params,
}: {
  params: Promise<{ companyId: string; itemId: string }>;
}) {
  const { companyId, itemId } = await params;
  const access = await requireModule("items.list", companyId);
  if (!access.allowed) return <WrongRolePage companyId={companyId} />;

  const item = isUuid(itemId) ? await getItem(companyId, itemId) : null;
  const [{ sellers, inCatalog }, last, counted] = item
    ? await Promise.all([
        getSellers(companyId, item.id),
        getLastPrice(companyId, item.id),
        isCounted(companyId, item.id),
      ])
    : [{ sellers: [], inCatalog: false }, null, false];
  const list = `/empresa/${companyId}/insumos`;

  // One ToastProvider around both: archiving the item turns one into the
  // other, and the toast with "Desfazer" stays.
  return (
    <ToastProvider>
      {item && !item.archived ? (
        <ItemScreen
          companyId={companyId}
          userId={access.user.id}
          item={{
            ...item,
            unitLocked: item.unitLocked || inCatalog || counted,
          }}
          packageNotes={soldInNotes(sellers)}
        >
          {item.kind === "purchased" && (
            <>
              <LastPriceCard
                purchasesPath={`/empresa/${companyId}/compras`}
                itemPath={`${list}/${item.id}`}
                baseUnit={item.baseUnit}
                hasLoss={
                  item.loss.value !== null && Number(item.loss.value) > 0
                }
                today={dayOf(new Date())}
                price={last?.price ?? null}
                waiting={last?.waiting ?? null}
              />
              <Sellers
                listPath={`/empresa/${companyId}/compras/fornecedores`}
                sellers={sellers}
              />
            </>
          )}
        </ItemScreen>
      ) : (
        <Screen
          title={item?.name ?? "Insumo não encontrado"}
          back={{ label: "Insumos", href: list }}
        >
          <p>
            {item
              ? "Este insumo está arquivado. Traga de volta para mudar uma resposta."
              : "Esse link não é de um insumo da sua lista."}
          </p>
          {item && (
            <TextLink href={`${list}/arquivados`}>Ver arquivados</TextLink>
          )}
        </Screen>
      )}
    </ToastProvider>
  );
}
