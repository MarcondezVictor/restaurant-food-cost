import { Page } from "@/components/ui/Page";
import { Screen } from "@/components/ui/Screen";
import { TextLink } from "@/components/ui/TextLink";
import { decideAccess, modulesFor, tabsFor } from "@/lib/modules/access";
import { requireMember } from "@/lib/modules/guard";
import {
  CostCard,
  CostToDo,
  TopItems,
} from "@/modules/cmv/components/HomeCost";
import { getHomeCost } from "@/modules/cmv/queries";
import { SignOutButton } from "@/modules/core/components/SignOutButton";
import { getMyMemberships } from "@/modules/core/queries";
import { youAre } from "@/modules/core/rules";
import { OpenCount } from "@/modules/inventory/components/OpenCount";
import { getOpenCount } from "@/modules/inventory/queries";
import { ItemsToDo } from "@/modules/items/components/ItemsToDo";
import { PurchasesToDo } from "@/modules/purchases/components/PurchasesToDo";
import { countToCheck } from "@/modules/purchases/queries";
import { dayOf } from "@/modules/purchases/rules";
import { getItemsWithGaps } from "@/modules/recipes/queries";

// Home of a company (issue 107): the food cost of the last two closed counts,
// what to do now beside it, and the ingredients that weighed most. The same
// on the phone, in one column, so nothing is fetched to be hidden. The
// modules are in the menu (layout.tsx), so the home does not repeat them.
export default async function CompanyHome({
  params,
}: {
  params: Promise<{ companyId: string }>;
}) {
  const { companyId } = await params;
  const { user, membership } = await requireMember(companyId);

  const can = (id: Parameters<typeof decideAccess>[1]) =>
    decideAccess(membership.role, id) === "allow";
  const hasModules = modulesFor(membership.role).length > 0;
  const [memberships, items, toCheck, openCount, cost] = await Promise.all([
    getMyMemberships(user.id),
    can("items.list") ? getItemsWithGaps(companyId) : null,
    can("purchases.list") ? countToCheck(companyId) : null,
    can("inventory.counts") ? getOpenCount(companyId) : null,
    can("cmv.period") ? getHomeCost(companyId) : null,
  ]);
  const today = dayOf(new Date());
  const end = (
    <>
      {memberships.length > 1 && (
        <TextLink href="/">Trocar de empresa</TextLink>
      )}
      {/* On the computer the side menu has it, when there is one. */}
      <SignOutButton
        phoneOnly={tabsFor(membership.role, companyId).length > 0}
      />
    </>
  );

  if (!hasModules)
    return (
      <Screen title="Início">
        <p className="text-subtitle">{youAre(membership.role)}</p>
        <p>Por enquanto o app é só do dono e do administrador.</p>
        {end}
      </Screen>
    );

  const props = cost && { companyId, home: cost, today };
  return (
    <Page
      title="Início"
      meaning={
        props
          ? "O custo da comida entre as duas últimas contagens fechadas, o que está esperando por você e os insumos que mais pesaram."
          : "O que está esperando por você."
      }
    >
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 lg:items-start">
        {props && (
          <section
            aria-label="Custo da comida"
            className="flex min-w-0 flex-col gap-4"
          >
            <CostCard {...props} />
          </section>
        )}
        <section
          aria-labelledby="to-do"
          className="flex min-w-0 flex-col gap-4"
        >
          <h2 id="to-do" className="text-subtitle font-semibold">
            Fazer agora
          </h2>
          {props && <CostToDo {...props} />}
          {openCount && (
            <OpenCount companyId={companyId} count={openCount} today={today} />
          )}
          {toCheck !== null && (
            <PurchasesToDo companyId={companyId} toCheck={toCheck} />
          )}
          {items && <ItemsToDo companyId={companyId} items={items} />}
        </section>
      </div>
      {props && <TopItems {...props} />}
      {end}
    </Page>
  );
}
