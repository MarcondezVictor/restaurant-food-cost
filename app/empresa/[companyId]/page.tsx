import { Screen } from "@/components/ui/Screen";
import { TextLink } from "@/components/ui/TextLink";
import { decideAccess, modulesFor } from "@/lib/modules/access";
import { requireMember } from "@/lib/modules/guard";
import { SignOutButton } from "@/modules/core/components/SignOutButton";
import { getMyMemberships } from "@/modules/core/queries";
import { youAre } from "@/modules/core/rules";
import { ItemsToDo } from "@/modules/items/components/ItemsToDo";
import { getItems } from "@/modules/items/queries";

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
  const [memberships, items] = await Promise.all([
    getMyMemberships(user.id),
    hasItems ? getItems(companyId) : null,
  ]);

  return (
    <Screen title={hasModules ? "O que fazer agora" : "Início"}>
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
      <SignOutButton />
    </Screen>
  );
}
