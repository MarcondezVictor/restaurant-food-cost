import { BottomBar } from "@/components/ui/BottomBar";
import { ButtonLink } from "@/components/ui/Button";
import { Screen } from "@/components/ui/Screen";
import { TextLink } from "@/components/ui/TextLink";
import { WrongRolePage } from "@/lib/modules/AccessPages";
import { requireModule } from "@/lib/modules/guard";
import { OutflowList } from "@/modules/cmv/components/OutflowList";
import { getRecentOutflows } from "@/modules/cmv/queries";
import { OUTFLOWS } from "@/modules/cmv/text";
import { dayOf } from "@/modules/purchases/rules";
import { formatDay } from "@/modules/purchases/text";

export default async function OutflowsPage({
  params,
}: {
  params: Promise<{ companyId: string }>;
}) {
  const { companyId } = await params;
  const access = await requireModule("cmv.period", companyId);
  if (!access.allowed) return <WrongRolePage companyId={companyId} />;

  const { last, outflows, more } = await getRecentOutflows(companyId);
  const today = dayOf(new Date());
  const base = `/empresa/${companyId}`;
  const day = last && formatDay(last.date, today);
  return (
    <Screen title={OUTFLOWS} back={{ label: "Stock", href: `${base}/estoque` }}>
      <p>
        What left the stock and was not sold. Add it on the day, and the next
        count has the right cost.
      </p>
      <h2 className="font-semibold">
        {day ? `Since the count of ${day}` : "What was added"}
      </h2>
      {outflows.length === 0 ? (
        <p className="text-muted">Nothing was added yet.</p>
      ) : (
        <OutflowList
          companyId={companyId}
          outflows={outflows}
          today={today}
          isClosed={false}
        />
      )}
      {more && (
        <p className="text-muted">
          Only the {outflows.length} newest show here. The others count the
          same.
        </p>
      )}
      {last?.hasCost && (
        <TextLink href={`${base}/custo/${last.id}`}>
          See the food cost up to {day}
        </TextLink>
      )}
      <BottomBar>
        <ButtonLink href={`${base}/custo/lancar`}>Add</ButtonLink>
      </BottomBar>
    </Screen>
  );
}
