import { Screen } from "@/components/ui/Screen";
import { TextLink } from "@/components/ui/TextLink";
import { modulesFor } from "@/lib/modules/access";
import { requireMember } from "@/lib/modules/guard";
import { SignOutButton } from "@/modules/core/components/SignOutButton";
import { getMyMemberships } from "@/modules/core/queries";
import { youAre } from "@/modules/core/rules";

// Home of a company. The modules are in the tab bar (layout.tsx), so the
// home does not repeat them as buttons.
export default async function CompanyHome({
  params,
}: {
  params: Promise<{ companyId: string }>;
}) {
  const { companyId } = await params;
  const { user, membership } = await requireMember(companyId);

  const hasModules = modulesFor(membership.role).length > 0;
  const hasOtherCompanies = (await getMyMemberships(user.id)).length > 1;

  return (
    <Screen title="Início">
      <p className="text-subtitle">{youAre(membership.role)}</p>
      {!hasModules && (
        <p>Por enquanto o app é só do dono e do administrador.</p>
      )}
      {hasOtherCompanies && <TextLink href="/">Trocar de empresa</TextLink>}
      <SignOutButton />
    </Screen>
  );
}
