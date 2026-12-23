"use client";

// Side menu of a company on the computer (from 1024 px, #85). The phone keeps
// the tab bar (TabBar.tsx); both come from the module registry per role
// (lib/modules/access.ts: tabsFor and menuFor), so no screen is built twice.
//
// Open (264 px): the logo, the company, Início and the groups of screens,
// each with its icon, opening and closing, the current screen in pumpkin,
// who you are and "Sair da conta" at the bottom. Collapsed (64 px): only the
// icons, each one a link to the first screen of its group. The choice is kept
// in a cookie that the layout reads, so the first paint already has the right
// width; the button is a form, so it works before the page hydrates too.
//
// Open and collapsed are the same rows, so nothing jumps: the width moves,
// the labels and the logo fade where they are, and the icons stay in place.
// A group closes by its height. With reduced motion it all just changes.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  currentTab,
  type MenuGroup,
  type MenuGroupId,
  type Tab,
} from "@/lib/modules/access";
import { menuCookie } from "./rules.ts";
import { TabGlyph } from "./TabBar.tsx";
import { Logo } from "./Logo.tsx";

// The time of the width, in step with the duration-200 below.
const MOTION_MS = 200;
const MOTION = "duration-200 ease-out motion-reduce:transition-none";

const FOCUS =
  "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand";

// The icon 20 px from the edge: centered when the menu is 64 px wide.
const ROW = `flex min-h-tap w-full items-center gap-3 overflow-hidden rounded-control px-3 text-left text-body whitespace-nowrap ${FOCUS}`;
const CURRENT =
  "bg-brand-50 font-semibold text-fg shadow-[inset_3px_0_0_var(--color-brand)]";
const OTHER = "text-fg hover:bg-hover";

// What fades when the menu collapses. Hidden at the end, so it leaves the
// page for screen readers and tests too; the collapsed links have names.
const fade = (hidden: boolean) =>
  `transition-[opacity,visibility] ${MOTION} ${hidden ? "invisible opacity-0" : "visible opacity-100"}`;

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
  // The group titles become links only once the width has closed, so the
  // labels fade instead of vanishing at the first frame.
  const [asLinks, setAsLinks] = useState(collapsedAtFirst);
  const timer = useRef<number | undefined>(undefined);
  const [closed, setClosed] = useState<ReadonlySet<MenuGroupId>>(new Set());
  const [seenPath, setSeenPath] = useState(pathname);

  useEffect(() => () => window.clearTimeout(timer.current), []);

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
    window.clearTimeout(timer.current);
    if (next)
      timer.current = window.setTimeout(() => setAsLinks(true), MOTION_MS);
    else setAsLinks(false);
  }

  function toggleGroup(id: MenuGroupId) {
    setClosed((old) =>
      old.has(id) ? without(old, id) : new Set([...old, id]),
    );
  }

  return (
    <div
      data-side-menu
      data-collapsed={collapsed || undefined}
      className={`sticky top-0 hidden h-dvh w-(--menu) shrink-0 flex-col gap-4 overflow-x-hidden overflow-y-auto border-r border-border bg-sidebar px-2 py-4 transition-[width] ${MOTION} lg:flex`}
    >
      <div className="flex items-center">
        <div className={`min-w-0 flex-1 overflow-hidden ${fade(collapsed)}`}>
          <div className="pl-3">
            <Logo height={28} />
          </div>
        </div>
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
            title={collapsed ? "Abrir menu" : "Recolher menu"}
            className={`inline-flex size-tap shrink-0 items-center justify-center rounded-control text-muted hover:bg-hover hover:text-fg ${FOCUS}`}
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
              {/* Points where the menu goes. */}
              <path
                d="m16 10-2 2 2 2"
                className={`origin-[15px_12px] transition-transform ${MOTION} ${collapsed ? "rotate-180" : ""}`}
              />
            </svg>
            <span className="sr-only">
              {collapsed ? "Abrir menu" : "Recolher menu"}
            </span>
          </button>
        </form>
      </div>

      <p className={`truncate px-3 text-body font-semibold ${fade(collapsed)}`}>
        {companyName}
      </p>

      <nav aria-label="Menu" className="flex flex-col gap-1">
        <Link
          href={home.href}
          title={collapsed ? home.label : undefined}
          aria-label={collapsed ? home.label : undefined}
          aria-current={current === home ? "page" : undefined}
          className={`${ROW} ${current === home ? CURRENT : OTHER}`}
        >
          <TabGlyph icon={home.icon} />
          <span className={`min-w-0 truncate ${fade(collapsed)}`}>
            {home.label}
          </span>
        </Link>
        {groups.map((group) => {
          // The icon and the collapsed name are those of the group's tab.
          const tab = tabs.find(({ href }) => href === group.links[0]?.href);
          if (!tab) return null;
          const isOpen = !collapsed && !closed.has(group.id);
          const isCurrent = group === currentGroup;
          const region = `menu-${group.id}`;
          return (
            <div key={group.id} className="mt-2 flex flex-col">
              {asLinks ? (
                <Link
                  href={tab.href}
                  title={tab.label}
                  aria-label={tab.label}
                  aria-current={isCurrent ? "page" : undefined}
                  className={`${ROW} ${isCurrent ? CURRENT : OTHER}`}
                >
                  <TabGlyph icon={tab.icon} />
                  <span className={`min-w-0 truncate ${fade(true)}`}>
                    {group.label}
                  </span>
                </Link>
              ) : (
                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={region}
                  onClick={() => toggleGroup(group.id)}
                  className={`${ROW} ${OTHER}`}
                >
                  <TabGlyph icon={tab.icon} />
                  <span
                    className={`min-w-0 flex-1 truncate ${fade(collapsed)}`}
                  >
                    {group.label}
                  </span>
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
                    className={`shrink-0 text-muted transition-transform ${MOTION} ${isOpen ? "rotate-90" : ""} ${fade(collapsed)}`}
                  >
                    <path d="m9 6 6 6-6 6" />
                  </svg>
                </button>
              )}
              {/* Its height goes to 0 and back; hidden once closed. */}
              <div
                id={region}
                inert={!isOpen}
                className={`grid transition-[grid-template-rows,visibility] ${MOTION} ${isOpen ? "visible grid-rows-[1fr]" : "invisible grid-rows-[0fr]"}`}
              >
                <ul className="ml-6 flex min-h-0 flex-col gap-1 overflow-hidden border-l border-border pl-2">
                  {group.links.map((link, index) => (
                    <li key={link.href} className={index === 0 ? "pt-1" : ""}>
                      <Link
                        href={link.href}
                        aria-current={link === current ? "page" : undefined}
                        className={`${ROW} ${link === current ? CURRENT : OTHER}`}
                      >
                        {link.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          );
        })}
      </nav>

      <div className="mt-auto flex flex-col gap-1 border-t border-border pt-3">
        <p
          className={`truncate px-3 text-caption text-muted ${fade(collapsed)}`}
        >
          {roleLabel}
        </p>
        <form action={signOut}>
          <button
            type="submit"
            title={collapsed ? "Sair da conta" : undefined}
            aria-label={collapsed ? "Sair da conta" : undefined}
            className={`${ROW} ${OTHER}`}
          >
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
              <path d="M14 4h4.5v16H14M10 8l-4 4 4 4M6 12h10" />
            </svg>
            <span className={`min-w-0 truncate ${fade(collapsed)}`}>
              Sair da conta
            </span>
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
