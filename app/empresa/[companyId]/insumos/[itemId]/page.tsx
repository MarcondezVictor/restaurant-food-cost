import { Screen } from "@/components/ui/Screen";
import { TextLink } from "@/components/ui/TextLink";
import { ToastProvider } from "@/components/ui/Toast";
import { WrongRolePage } from "@/lib/modules/AccessPages";
import { requireModule } from "@/lib/modules/guard";
import { isUuid } from "@/modules/core/rules";
import { ItemScreen } from "@/modules/items/components/ItemScreen";
import { getItem } from "@/modules/items/queries";

export default async function ItemPage({
  params,
}: {
  params: Promise<{ companyId: string; itemId: string }>;
}) {
  const { companyId, itemId } = await params;
  const access = await requireModule("items.list", companyId);
  if (!access.allowed) return <WrongRolePage companyId={companyId} />;

  const item = isUuid(itemId) ? await getItem(companyId, itemId) : null;
  const list = `/empresa/${companyId}/insumos`;

  if (!item || item.archived) {
    return (
      <Screen title={item?.name ?? "Insumo não encontrado"}>
        <p>
          {item
            ? "Este insumo está arquivado. Traga de volta para mudar uma resposta."
            : "Esse link não é de um insumo da sua lista."}
        </p>
        {item && (
          <TextLink href={`${list}/arquivados`}>Ver arquivados</TextLink>
        )}
        <TextLink href={list}>Voltar para a lista</TextLink>
      </Screen>
    );
  }

  return (
    <ToastProvider>
      <ItemScreen companyId={companyId} userId={access.user.id} item={item} />
    </ToastProvider>
  );
}
