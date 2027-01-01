// Module registry and access decision. Pure: no Next.js, no Supabase, only
// relative imports, so `node --test` loads it directly. The server side
// (session, membership, pages) is in guard.ts.
import type { MemberRole } from "../../modules/core/types.ts";

export type ModuleId =
  | "cmv.period"
  | "core.invites"
  | "inventory.counts"
  | "items.list"
  | "purchases.list"
  | "suppliers.list";

// Icons the tab bar knows how to draw (components/ui/TabBar.tsx).
export type TabIcon = "home" | "purchases" | "stock" | "items" | "team";

// Groups of the side menu on the computer (components/ui/SideMenu.tsx), in
// the order they are drawn. Each holds the modules of one tab of the bar.
export type MenuGroupId = "purchases" | "stock" | "menu" | "team";

export const MENU_GROUPS: Record<MenuGroupId, { label: string }> = {
  purchases: { label: "Purchases" },
  stock: { label: "Stock" },
  menu: { label: "Menu" },
  team: { label: "Team" },
};

export type ModuleEntry = {
  id: ModuleId;
  // What the screen of the module does, as its title.
  name: string;
  // Path under /empresa/[companyId]/.
  path: string;
  // Roles that may open it. Explicit, no hierarchy.
  roles: readonly MemberRole[];
  // Its tab in the bottom bar. null: it opens from inside another one.
  tab: { label: string; icon: TabIcon } | null;
  // Its line in the side menu: the group and the name there. null: it opens
  // from inside another one, like the tab.
  menu: { group: MenuGroupId; label: string } | null;
};

// Only modules that exist. No placeholders for future ones.
export const MODULES: readonly ModuleEntry[] = [
  {
    id: "purchases.list",
    name: "Purchases",
    path: "compras",
    roles: ["owner", "admin"],
    tab: { label: "Purchases", icon: "purchases" },
    menu: { group: "purchases", label: "Invoices" },
  },
  {
    id: "suppliers.list",
    name: "Suppliers",
    path: "compras/fornecedores",
    roles: ["owner", "admin"],
    tab: null,
    menu: { group: "purchases", label: "Suppliers" },
  },
  {
    id: "inventory.counts",
    name: "Stock",
    path: "estoque",
    roles: ["owner", "admin"],
    tab: { label: "Stock", icon: "stock" },
    menu: { group: "stock", label: "Stock counts" },
  },
  {
    id: "cmv.period",
    name: "Food cost",
    path: "custo",
    roles: ["owner", "admin"],
    tab: null,
    // Opens from a closed count (/custo/[countId]); /custo has no page.
    menu: null,
  },
  {
    id: "items.list",
    name: "Ingredients",
    path: "insumos",
    roles: ["owner", "admin"],
    tab: { label: "Ingredients", icon: "items" },
    menu: { group: "menu", label: "Ingredients" },
  },
  {
    id: "core.invites",
    name: "Invite someone",
    path: "convites",
    roles: ["owner", "admin"],
    tab: { label: "Team", icon: "team" },
    menu: { group: "team", label: "Invites" },
  },
];

export type AccessDecision = "allow" | "not-member" | "wrong-role";

export const ACCESS_MESSAGES: Record<
  Exclude<AccessDecision, "allow">,
  string
> = {
  "not-member": "This link is not for a company of yours.",
  "wrong-role": "Only the owner and admins can open this. Ask the owner.",
};

export function findModule(moduleId: string): ModuleEntry | undefined {
  return MODULES.find((entry) => entry.id === moduleId);
}

// `role` is the caller's role in the company, or null when they are not a
// member (or the company does not exist). An unknown module is refused.
export function decideAccess(
  role: MemberRole | null,
  moduleId: string,
): AccessDecision {
  if (role === null) return "not-member";
  const entry = findModule(moduleId);
  if (!entry || !entry.roles.includes(role)) return "wrong-role";
  return "allow";
}

// Modules a role may open, in registry order. Builds the home per role.
export function modulesFor(role: MemberRole): ModuleEntry[] {
  return MODULES.filter((entry) => entry.roles.includes(role));
}

export function moduleHref(entry: ModuleEntry, companyId: string): string {
  return `/empresa/${companyId}/${entry.path}`;
}

export type Tab = { label: string; icon: TabIcon; href: string };

// The bottom bar for a role: "Home" plus the modules it may open. A bar
// with one tab only says where you already are, so it is not shown: the
// result is empty below 2 tabs (today, manager and chef see no bar).
export function tabsFor(role: MemberRole, companyId: string): Tab[] {
  const tabs: Tab[] = [
    { label: "Home", icon: "home", href: `/empresa/${companyId}` },
    ...modulesFor(role).flatMap((entry) =>
      entry.tab ? [{ ...entry.tab, href: moduleHref(entry, companyId) }] : [],
    ),
  ];
  return tabs.length >= 2 ? tabs : [];
}

export type MenuGroup = {
  id: MenuGroupId;
  label: string;
  links: { label: string; href: string }[];
};

// The side menu for a role: the same modules as the tab bar, by group. The
// first link of each group is the tab of that group, so the two frames lead
// to the same screens. Shown only when the tab bar is (2 tabs or more).
export function menuFor(role: MemberRole, companyId: string): MenuGroup[] {
  if (tabsFor(role, companyId).length === 0) return [];
  const modules = modulesFor(role);
  return (Object.keys(MENU_GROUPS) as MenuGroupId[]).flatMap((id) => {
    const links = modules
      .filter((entry) => entry.menu?.group === id)
      // The one with a tab first.
      .sort((a, b) => Number(Boolean(b.tab)) - Number(Boolean(a.tab)))
      .flatMap((entry) =>
        entry.menu
          ? [{ label: entry.menu.label, href: moduleHref(entry, companyId) }]
          : [],
      );
    return links.length > 0
      ? [{ id, label: MENU_GROUPS[id].label, links }]
      : [];
  });
}

// The current tab (or menu link): the longest path that starts the current
// path, so /empresa/x/convites marks "Team", not "Home".
export function currentTab<T extends { href: string }>(
  tabs: readonly T[],
  pathname: string,
): T | null {
  const matches = tabs.filter(
    (tab) => pathname === tab.href || pathname.startsWith(`${tab.href}/`),
  );
  return matches.sort((a, b) => b.href.length - a.href.length)[0] ?? null;
}
