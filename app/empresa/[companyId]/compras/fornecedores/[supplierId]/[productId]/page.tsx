import { Screen } from "@/components/ui/Screen";
import { TextLink } from "@/components/ui/TextLink";
import { WrongRolePage } from "@/lib/modules/AccessPages";
import { requireModule } from "@/lib/modules/guard";
import { isUuid } from "@/modules/core/rules";
import { SupplierGone } from "@/modules/suppliers/components/Gone";
import { ProductScreen } from "@/modules/suppliers/components/ProductScreen";
import { getProducts, getSupplier } from "@/modules/suppliers/queries";

export default async function ProductPage({
  params,
}: {
  params: Promise<{ companyId: string; supplierId: string; productId: string }>;
}) {
  const { companyId, supplierId, productId } = await params;
  const access = await requireModule("suppliers.list", companyId);
  if (!access.allowed) return <WrongRolePage companyId={companyId} />;

  const supplier = isUuid(supplierId)
    ? await getSupplier(companyId, supplierId)
    : null;
  const list = `/empresa/${companyId}/compras/fornecedores`;
  if (!supplier || supplier.archived)
    return <SupplierGone listPath={list} supplier={supplier} />;

  const products = await getProducts(companyId, supplierId);
  const product = products.find(({ id }) => id === productId);
  const path = `${list}/${supplierId}`;

  if (!product || product.archived)
    return (
      <Screen
        title={product?.itemName ?? "Produto não encontrado"}
        back={{ label: supplier.name, href: path }}
      >
        <p>
          {product
            ? "Este produto saiu da lista. Traga de volta para mexer nele."
            : "Esse link não é de um produto deste fornecedor."}
        </p>
        {product && (
          <TextLink href={`${path}/saiu`}>Ver o que saiu da lista</TextLink>
        )}
      </Screen>
    );

  return (
    <ProductScreen
      companyId={companyId}
      supplierPath={path}
      supplier={supplier}
      product={product}
    />
  );
}
