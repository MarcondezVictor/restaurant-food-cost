import { WrongRolePage } from "@/lib/modules/AccessPages";
import { requireModule } from "@/lib/modules/guard";
import { isUuid } from "@/modules/core/rules";
import { ItemWizard } from "@/modules/items/components/ItemWizard";
import { getActiveNames } from "@/modules/items/queries";
import { SupplierGone } from "@/modules/suppliers/components/Gone";
import { getSupplier } from "@/modules/suppliers/queries";

export default async function NewItemOfSupplierPage({
  params,
}: {
  params: Promise<{ companyId: string; supplierId: string }>;
}) {
  const { companyId, supplierId } = await params;
  const access = await requireModule("suppliers.list", companyId);
  if (!access.allowed) return <WrongRolePage companyId={companyId} />;

  const supplier = isUuid(supplierId)
    ? await getSupplier(companyId, supplierId)
    : null;
  const list = `/empresa/${companyId}/compras/fornecedores`;
  if (!supplier || supplier.archived)
    return <SupplierGone listPath={list} supplier={supplier} />;

  const names = await getActiveNames(companyId);
  const add = `${list}/${supplierId}/colocar`;

  return (
    <ItemWizard
      companyId={companyId}
      userId={access.user.id}
      names={names}
      origin={{
        label: supplier.name,
        href: add,
        next: `${add}?insumo=`,
        draft: supplierId,
      }}
    />
  );
}
