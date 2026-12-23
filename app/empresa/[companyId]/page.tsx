import { Screen } from "@/components/ui/Screen";
import { TextLink } from "@/components/ui/TextLink";
import { decideAccess, modulesFor, tabsFor } from "@/lib/modules/access";
import { requireMember } from "@/lib/modules/guard";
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

// Home of a company: what to do now. The modules are in the tab bar
// (layout.tsx), so the home does not repeat them.
export default async function CompanyHome({
  params,
}: {
  params: Promise<{ companyId: string }>;
}) {
  const { companyId } = await params;
  const { user, membership } = await requireMember(companyId);

  const hasModules = modulesFor(membership.role).length > 0;
  const hasItems = decideAccess(membership.role, "items.list") === "allow";
  const hasPurchases =
    decideAccess(membership.role, "purchases.list") === "allow";
  const hasStock =
    decideAccess(membership.role, "inventory.counts") === "allow";
  const [memberships, items, toCheck, openCount] = await Promise.all([
    getMyMemberships(user.id),
    hasItems ? getItemsWithGaps(companyId) : null,
    hasPurchases ? countToCheck(companyId) : null,
    hasStock ? getOpenCount(companyId) : null,
  ]);

  return (
    <Screen title={hasModules ? "O que fazer agora" : "Início"}>
      {openCount && (
        <OpenCount
          companyId={companyId}
          count={openCount}
          today={dayOf(new Date())}
        />
      )}
      {toCheck !== null && (
        <PurchasesToDo companyId={companyId} toCheck={toCheck} />
      )}
      {items && <ItemsToDo companyId={companyId} items={items} />}
      {!hasModules && (
        <>
          <p className="text-subtitle">{youAre(membership.role)}</p>
          <p>Por enquanto o app é só do dono e do administrador.</p>
        </>
      )}
      {memberships.length > 1 && (
        <TextLink href="/">Trocar de empresa</TextLink>
      )}
      {/* On the computer the side menu has it, when there is one. */}
      <SignOutButton
        phoneOnly={tabsFor(membership.role, companyId).length > 0}
      />
    </Screen>
  );
}
