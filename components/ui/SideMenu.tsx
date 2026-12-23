"use client";

// Side menu of a company on the computer (from 1024 px, #85). The phone keeps
// the tab bar (TabBar.tsx); both come from the module registry per role
// (lib/modules/access.ts: tabsFor and menuFor), so no screen is built twice.
//
// Open (264 px): the logo, the company, Início and the groups of screens,
// each one opens and closes (<details>, so the keyboard and screen readers
// get it for free, also before hydration), the current screen in pumpkin,
// who you are and "Sair da conta" at the bottom. Collapsed (64 px): the
// symbol and one icon per tab. The choice is kept in a cookie that the
// layout reads, so the first paint already has the right width; the button
// is a form, so it works before the page hydrates too.
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import {
  currentTab,
  type MenuGroup,
  type MenuGroupId,
  type Tab,
} from "@/lib/modules/access";
import { menuCookie } from "./rules.ts";
import { TabGlyph } from "./TabBar.tsx";
import { Logo } from "./Logo.tsx";

const FOCUS =
  "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand";

const LINK = `flex min-h-tap items-center gap-3 rounded-control px-3 text-body ${FOCUS}`;
const CURRENT =
  "bg-brand-50 font-semibold text-fg shadow-[inset_3px_0_0_var(--color-brand)]";
const OTHER = "text-fg hover:bg-hover";

export function SideMenu({
  tabs,
  groups,
  companyName,
  roleLabel,
  collapsed: collapsedAtFirst,
  setCollapsed: saveCollapsed,
  signOut,
}: {
  // The tab bar of the role: Início first, then one tab per group.
  tabs: readonly Tab[];
  groups: readonly MenuGroup[];
  companyName: string;
  roleLabel: string;
  collapsed: boolean;
  // Server action that keeps the choice: the path before hydration.
  setCollapsed: (formData: FormData) => Promise<void>;
  signOut: () => Promise<void>;
}) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(collapsedAtFirst);
  const [closed, setClosed] = useState<ReadonlySet<MenuGroupId>>(new Set());
  const [seenPath, setSeenPath] = useState(pathname);

  const home: Tab | undefined = tabs[0];
  const links = groups.flatMap((group) => group.links);
  const current = currentTab(home ? [home, ...links] : links, pathname);
  const currentGroup = groups.find((group) =>
    group.links.some((link) => link === current),
  );

  // Going to a screen opens its group, if it was closed.
  if (seenPath !== pathname) {
    setSeenPath(pathname);
    if (currentGroup && closed.has(currentGroup.id)) {
      setClosed(without(closed, currentGroup.id));
    }
  }

  if (!home || groups.length === 0) return null;

  function toggleMenu() {
    const next = !collapsed;
    setCollapsed(next);
    document.cookie = menuCookie(next);
  }

  function toggleGroup(id: MenuGroupId, open: boolean) {
    setClosed((old) => {
      if (open === !old.has(id)) return old;
      return open ? without(old, id) : new Set([...old, id]);
    });
  }

  // Collapsed, the current icon is the tab of the current group.
  const currentIcon =
    current === home
      ? home
      : (tabs.find((tab) => tab.href === currentGroup?.links[0]?.href) ?? null);

  return (
    <div
      data-side-menu
      data-collapsed={collapsed || undefined}
      className="sticky top-0 hidden h-dvh w-(--menu) shrink-0 flex-col gap-4 overflow-y-auto border-r border-border bg-sidebar px-3 py-4 lg:flex"
    >
      <div
        className={`flex items-center gap-2 ${collapsed ? "flex-col" : "justify-between pl-2"}`}
      >
        {collapsed ? (
          <Image
            src="/brand/pumpkin-simbolo.svg"
            alt="Pumpkin"
            width={32}
            height={32}
          />
        ) : (
          <Logo height={28} />
        )}
        <form
          action={saveCollapsed}
          onSubmit={(event) => {
            event.preventDefault();
            toggleMenu();
          }}
        >
          <input type="hidden" name="collapsed" value={String(!collapsed)} />
          <button
            type="submit"
            className={`inline-flex size-tap shrink-0 items-center justify-center rounded-control border border-fg text-fg hover:bg-hover ${FOCUS}`}
          >
            <svg
              viewBox="0 0 24 24"
              width="20"
              height="20"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <rect x="3" y="4" width="18" height="16" rx="2" />
              <path d="M9 4v16" />
            </svg>
            <span className="sr-only">
              {collapsed ? "Abrir menu" : "Recolher menu"}
            </span>
          </button>
        </form>
      </div>

      {!collapsed && (
        <p className="truncate px-3 text-body font-semibold">{companyName}</p>
      )}

      <nav aria-label="Menu" className="flex flex-col gap-1">
        {collapsed ? (
          tabs.map((tab) => (
            <Link
              key={tab.href}
              href={tab.href}
              title={tab.label}
              aria-current={tab === currentIcon ? "page" : undefined}
              className={`${LINK} justify-center px-0 ${tab === currentIcon ? CURRENT : OTHER}`}
            >
              <TabGlyph icon={tab.icon} />
              <span className="sr-only">{tab.label}</span>
            </Link>
          ))
        ) : (
          <>
            <Link
              href={home.href}
              aria-current={current === home ? "page" : undefined}
              className={`${LINK} ${current === home ? CURRENT : OTHER}`}
            >
              {home.label}
            </Link>
            {groups.map((group) => (
              <details
                key={group.id}
                open={!closed.has(group.id)}
                onToggle={(event) =>
                  toggleGroup(group.id, event.currentTarget.open)
                }
                className="group mt-2"
              >
                <summary
                  className={`flex min-h-tap cursor-pointer list-none items-center gap-2 rounded-control px-3 text-label font-semibold text-muted hover:bg-hover [&::-webkit-details-marker]:hidden ${FOCUS}`}
                >
                  <svg
                    viewBox="0 0 24 24"
                    width="16"
                    height="16"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                    className="shrink-0 group-open:rotate-90"
                  >
                    <path d="m9 6 6 6-6 6" />
                  </svg>
                  {group.label}
                </summary>
                <ul className="ml-5 flex flex-col gap-1 border-l border-border pl-2">
                  {group.links.map((link) => (
                    <li key={link.href}>
                      <Link
                        href={link.href}
                        aria-current={link === current ? "page" : undefined}
                        className={`${LINK} ${link === current ? CURRENT : OTHER}`}
                      >
                        {link.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </details>
            ))}
          </>
        )}
      </nav>

      <div
        className={`mt-auto flex items-center gap-2 border-t border-border pt-3 ${collapsed ? "flex-col" : "justify-between pl-3"}`}
      >
        {!collapsed && (
          <p className="min-w-0 truncate text-caption text-muted">
            {roleLabel}
          </p>
        )}
        <form action={signOut}>
          <button
            type="submit"
            className={`inline-flex min-h-tap items-center gap-2 rounded-control px-3 text-body text-fg underline hover:bg-hover ${FOCUS}`}
          >
            {collapsed ? (
              <>
                <svg
                  viewBox="0 0 24 24"
                  width="20"
                  height="20"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M14 4h4.5v16H14M10 8l-4 4 4 4M6 12h10" />
                </svg>
                <span className="sr-only">Sair da conta</span>
              </>
            ) : (
              "Sair da conta"
            )}
          </button>
        </form>
      </div>
    </div>
  );
}

function without(
  set: ReadonlySet<MenuGroupId>,
  id: MenuGroupId,
): Set<MenuGroupId> {
  const next = new Set(set);
  next.delete(id);
  return next;
}
