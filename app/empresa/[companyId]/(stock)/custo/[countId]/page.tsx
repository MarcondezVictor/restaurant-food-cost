import { Screen } from "@/components/ui/Screen";
import { TextLink } from "@/components/ui/TextLink";
import { WrongRolePage } from "@/lib/modules/AccessPages";
import { requireModule } from "@/lib/modules/guard";
import { CostScreen } from "@/modules/cmv/components/CostScreen";
import { getFoodCost } from "@/modules/cmv/queries";
import { isUuid } from "@/modules/core/rules";
import { getCount } from "@/modules/inventory/queries";
import { dayOf } from "@/modules/purchases/rules";

export default async function FoodCostPage({
  params,
}: {
  params: Promise<{ companyId: string; countId: string }>;
}) {
  const { companyId, countId } = await params;
  const access = await requireModule("cmv.period", companyId);
  if (!access.allowed) return <WrongRolePage companyId={companyId} />;

  const count = isUuid(countId) ? await getCount(companyId, countId) : null;
  const cost = count && (await getFoodCost(companyId, count));
  const stock = `/empresa/${companyId}/estoque`;
  if (!cost)
    return (
      <Screen title="Food cost" back={{ label: "Stock", href: stock }}>
        <p>
          {!count
            ? "This link is not for a count in your list."
            : count.cancelled
              ? "This count is cancelled, so it closes no period."
              : !count.finished
                ? "This count is still open. The food cost shows when it is finished."
                : "This is the first count. The food cost shows from the next one, when the two can be compared."}
        </p>
        {count && (
          <TextLink href={`${stock}/${count.id}`}>See the count</TextLink>
        )}
      </Screen>
    );
  return (
    <CostScreen
      companyId={companyId}
      countId={count.id}
      today={dayOf(new Date())}
      cost={cost}
    />
  );
}
