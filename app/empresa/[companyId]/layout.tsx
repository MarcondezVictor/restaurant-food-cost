import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { AppHeader } from "@/components/ui/AppHeader";
import { isMenuCollapsed, MENU_COOKIE } from "@/components/ui/rules";
import { SideMenu } from "@/components/ui/SideMenu";
import { TabBar } from "@/components/ui/TabBar";
import { requireUser } from "@/lib/auth";
import { menuFor, tabsFor } from "@/lib/modules/access";
import { setMenuCollapsed, signOut } from "@/modules/core/actions";
import { getMyMembership } from "@/modules/core/queries";
import { isUuid } from "@/modules/core/rules";
import { ROLE_LABELS } from "@/modules/core/types";

// The frame of a company, and the membership check. On the phone: the header
// and the tab bar. On the computer (from 1024 px): the side menu, with the
// company, the same screens by group, and the way out.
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
  const roleLabel = ROLE_LABELS[membership.role];
  const collapsed = isMenuCollapsed((await cookies()).get(MENU_COOKIE)?.value);
  return (
    <div className="flex flex-1">
      <SideMenu
        tabs={tabs}
        groups={menuFor(membership.role, companyId)}
        companyName={membership.companyName}
        roleLabel={roleLabel}
        collapsed={collapsed}
        setCollapsed={setMenuCollapsed}
        signOut={signOut}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <AppHeader
          companyName={membership.companyName}
          roleLabel={roleLabel}
          // Without tabs there is no side menu: the header stays.
          phoneOnly={tabs.length > 0}
        />
        <div className="flex flex-1 flex-col pb-(--tab-bar)">{children}</div>
        <TabBar tabs={tabs} />
      </div>
    </div>
  );
}
