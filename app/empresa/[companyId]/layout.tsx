import { notFound } from "next/navigation";
import { AppHeader } from "@/components/ui/AppHeader";
import { TabBar } from "@/components/ui/TabBar";
import { requireUser } from "@/lib/auth";
import { tabsFor } from "@/lib/modules/access";
import { getMyMembership } from "@/modules/core/queries";
import { isUuid } from "@/modules/core/rules";
import { ROLE_LABELS } from "@/modules/core/types";

// Header and tab bar of a company, and the membership check.
//
// The check is here, before anything is sent: this segment has a
// loading.tsx, and once its fallback starts streaming the status is already
// 200, so a notFound() thrown later by a page would answer 200. Here, a
// signed-out person is sent to sign-in and a non-member (or a company that
// does not exist, or a broken id) gets a real 404 with the page in
// app/empresa/not-found.tsx, which shows no company data. The pages keep
// their own checks (requireMember, requireModule) as well.
export default async function CompanyLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ companyId: string }>;
}) {
  const { companyId } = await params;
  const user = await requireUser();
  if (!isUuid(companyId)) notFound();
  const membership = await getMyMembership(user.id, companyId);
  if (!membership) notFound();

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
