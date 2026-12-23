import { WrongRolePage } from "@/lib/modules/AccessPages";
import { requireModule } from "@/lib/modules/guard";
import { OutflowsRow } from "@/modules/cmv/components/OutflowsRow";
import { Counts } from "@/modules/inventory/components/Counts";
import { getCounts, getOpenCount } from "@/modules/inventory/queries";
import { readPage } from "@/modules/purchases/components/PurchaseList";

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

  return (
    <Counts
      companyId={companyId}
      page={page}
      counts={counts}
      more={more}
      open={open}
      outflows={<OutflowsRow companyId={companyId} />}
    />
  );
}
