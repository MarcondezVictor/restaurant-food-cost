import { redirect } from "next/navigation";
import { WrongRolePage } from "@/lib/modules/AccessPages";
import { requireModule } from "@/lib/modules/guard";
import { StartCount } from "@/modules/inventory/components/StartCount";
import { getCountOfDay, getOpenCount } from "@/modules/inventory/queries";
import { dayBefore, dayOf } from "@/modules/purchases/rules";

export default async function StartCountPage({
  params,
}: {
  params: Promise<{ companyId: string }>;
}) {
  const { companyId } = await params;
  const access = await requireModule("inventory.counts", companyId);
  if (!access.allowed) return <WrongRolePage companyId={companyId} />;

  const today = dayOf(new Date());
  const [open, ofToday, ofYesterday] = await Promise.all([
    getOpenCount(companyId),
    getCountOfDay(companyId, today),
    getCountOfDay(companyId, dayBefore(today)),
  ]);
  // Everyone counts in the same one.
  if (open) redirect(`/empresa/${companyId}/estoque/${open.id}`);

  return (
    <StartCount
      companyId={companyId}
      today={today}
      taken={{ today: ofToday, yesterday: ofYesterday }}
    />
  );
}
