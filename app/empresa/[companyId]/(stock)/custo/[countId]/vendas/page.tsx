import { Screen } from "@/components/ui/Screen";
import { TextLink } from "@/components/ui/TextLink";
import { WrongRolePage } from "@/lib/modules/AccessPages";
import { requireModule } from "@/lib/modules/guard";
import { SalesScreen } from "@/modules/cmv/components/SalesScreen";
import { getSalesForm } from "@/modules/cmv/queries";
import { isUuid } from "@/modules/core/rules";
import { dayOf } from "@/modules/purchases/rules";

export default async function SalesPage({
  params,
}: {
  params: Promise<{ companyId: string; countId: string }>;
}) {
  const { companyId, countId } = await params;
  const access = await requireModule("cmv.period", companyId);
  if (!access.allowed) return <WrongRolePage companyId={companyId} />;

  const form = isUuid(countId) ? await getSalesForm(companyId, countId) : null;
  const cost = `/empresa/${companyId}/custo/${countId}`;
  if (!form)
    return (
      <Screen title="Sales of the period" back={{ label: "Back", href: cost }}>
        <p>
          This count does not close a period, so there are no sales to type.
        </p>
        <TextLink href={cost}>See the food cost</TextLink>
      </Screen>
    );
  return (
    <SalesScreen
      companyId={companyId}
      countId={countId}
      today={dayOf(new Date())}
      form={form}
    />
  );
}
