import { WrongRolePage } from "@/lib/modules/AccessPages";
import { requireModule } from "@/lib/modules/guard";
import { EntryScreen } from "@/modules/cmv/components/EntryScreen";
import { getChoices, getPeriod } from "@/modules/cmv/queries";
import { isUuid } from "@/modules/core/rules";
import { dayOf } from "@/modules/purchases/rules";

export default async function EnterOutflowPage({
  params,
  searchParams,
}: {
  params: Promise<{ companyId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { companyId } = await params;
  const access = await requireModule("cmv.period", companyId);
  if (!access.allowed) return <WrongRolePage companyId={companyId} />;

  const { de: countId } = await searchParams;
  const [items, period] = await Promise.all([
    getChoices(companyId),
    isUuid(countId) ? getPeriod(companyId, countId) : null,
  ]);
  return (
    <EntryScreen
      companyId={companyId}
      today={dayOf(new Date())}
      items={items}
      from={isUuid(countId) && period ? { countId, period } : null}
    />
  );
}
