"use client";

// Bottom bar of a company, on the phone (the computer has the side menu,
// SideMenu.tsx): up to 5 tabs, icon and label, the current one in
// the brand color (it marks where you are). The tabs come from the
// module registry per role (lib/modules/access.ts, tabsFor); there is no
// generic menu. With fewer than 2 tabs, nothing is drawn.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { currentTab, type Tab, type TabIcon } from "@/lib/modules/access";

const ICONS: Record<TabIcon, React.ReactNode> = {
  home: <path d="M3 11.5 12 4l9 7.5M5.5 10v9.5h5v-6h3v6h5V10" />,
  purchases: (
    <>
      <path d="M5.5 17.5H3v-11h11v11H9.5M14 10h4l3 3.75v3.75h-1.5M15.5 17.5H14" />
      <circle cx="7.5" cy="17.5" r="2" />
      <circle cx="17.5" cy="17.5" r="2" />
    </>
  ),
  // A list being ticked.
  stock: (
    <path d="M9 5H6v15.5h12V5h-3M9 3.5h6v3H9zM8.75 12.5l1.5 1.5 2.5-3M8.75 17h6.5M15 12.5h.25" />
  ),
  items: <path d="M12 3.5 4 7.5v9l8 4 8-4v-9zM4 7.5l8 4 8-4M12 11.5v9" />,
  team: (
    <>
      <circle cx="9" cy="8" r="3.25" />
      <path d="M3 19.5c.6-3.3 3-5.25 6-5.25s5.4 1.95 6 5.25" />
      <circle cx="17" cy="9" r="2.5" />
      <path d="M16.5 14.4c2.4.2 4 1.9 4.5 4.6" />
    </>
  ),
};

// The icon of a tab, also used by the side menu when it is collapsed.
export function TabGlyph({ icon }: { icon: TabIcon }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="24"
      height="24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="shrink-0"
    >
      {ICONS[icon]}
    </svg>
  );
}

export function TabBar({ tabs }: { tabs: readonly Tab[] }) {
  const pathname = usePathname();
  if (tabs.length < 2) return null;
  const current = currentTab(tabs, pathname);

  return (
    <nav
      aria-label="Screens"
      data-tab-bar
      className="fixed inset-x-0 bottom-0 z-10 h-16 border-t border-border bg-bg lg:hidden"
    >
      <ul className="mx-auto flex h-full w-full max-w-md">
        {tabs.slice(0, 5).map((tab) => {
          const active = tab === current;
          return (
            <li key={tab.href} className="flex-1">
              <Link
                href={tab.href}
                aria-current={active ? "page" : undefined}
                className={`flex h-full min-h-tap flex-col items-center justify-center gap-0.5 text-caption focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand ${
                  active ? "font-semibold text-brand-text" : "text-muted"
                }`}
              >
                <TabGlyph icon={tab.icon} />
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
