import { AppHeader } from "@/components/ui/AppHeader";
import { TabBar } from "@/components/ui/TabBar";
import { getCurrentUser } from "@/lib/auth";
import { tabsFor } from "@/lib/modules/access";
import { getMyMembership } from "@/modules/core/queries";
import { isUuid } from "@/modules/core/rules";
import { ROLE_LABELS } from "@/modules/core/types";

// Header and tab bar of a company. This layout never calls notFound() or
// redirects: a notFound() here would skip the company's not-found.tsx and
// show Next's generic 404. The pages still decide (requireMember,
// requireModule); for a non-member this layout draws nothing around them,
// so the refusal page shows no company data.
export default async function CompanyLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ companyId: string }>;
}) {
  const { companyId } = await params;
  const user = await getCurrentUser();
  const membership =
    user && isUuid(companyId)
      ? await getMyMembership(user.id, companyId)
      : null;

  if (!membership) return <>{children}</>;

  const tabs = tabsFor(membership.role, companyId);
  return (
    <>
      <AppHeader
        companyName={membership.companyName}
        roleLabel={ROLE_LABELS[membership.role]}
      />
      <div className={tabs.length > 0 ? "pb-20" : undefined}>{children}</div>
      <TabBar tabs={tabs} />
    </>
  );
}
