import { WrongRolePage } from "@/lib/modules/AccessPages";
import { requireModule } from "@/lib/modules/guard";
import {
  Purchases,
  readListSearch,
} from "@/modules/purchases/components/Purchases";
import { getPurchases } from "@/modules/purchases/queries";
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

  const search = readListSearch(await searchParams);
  const [{ purchases, more }, suppliers] = await Promise.all([
    getPurchases(companyId, search),
    getSuppliers(companyId),
  ]);

  return (
    <Purchases
      companyId={companyId}
      userId={access.user.id}
      search={search}
      purchases={purchases}
      more={more}
      suppliers={suppliers}
    />
  );
}
