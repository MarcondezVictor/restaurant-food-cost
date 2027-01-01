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
        title={product?.itemName ?? "Product not found"}
        back={{ label: supplier.name, href: path }}
      >
        <p>
          {product
            ? "This product left the list. Bring it back to change it."
            : "This link is not for a product of this supplier."}
        </p>
        {product && (
          <TextLink href={`${path}/saiu`}>See what left the list</TextLink>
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
