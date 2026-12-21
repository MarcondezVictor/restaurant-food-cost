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
};

// Only modules that exist. No placeholders for future ones.
export const MODULES: readonly ModuleEntry[] = [
  {
    id: "purchases.list",
    name: "Compras",
    path: "compras",
    roles: ["owner", "admin"],
    tab: { label: "Compras", icon: "purchases" },
  },
  {
    id: "suppliers.list",
    name: "Fornecedores",
    path: "compras/fornecedores",
    roles: ["owner", "admin"],
    tab: null,
  },
  {
    id: "inventory.counts",
    name: "Estoque",
    path: "estoque",
    roles: ["owner", "admin"],
    tab: { label: "Estoque", icon: "stock" },
  },
  {
    id: "cmv.period",
    name: "Custo da comida",
    path: "custo",
    roles: ["owner", "admin"],
    tab: null,
  },
  {
    id: "items.list",
    name: "Insumos",
    path: "insumos",
    roles: ["owner", "admin"],
    tab: { label: "Insumos", icon: "items" },
  },
  {
    id: "core.invites",
    name: "Convidar pessoa",
    path: "convites",
    roles: ["owner", "admin"],
    tab: { label: "Equipe", icon: "team" },
  },
];

export type AccessDecision = "allow" | "not-member" | "wrong-role";

export const ACCESS_MESSAGES: Record<
  Exclude<AccessDecision, "allow">,
  string
> = {
  "not-member": "Esse link não é de uma empresa sua. Volte para o início.",
  "wrong-role":
    "Essa tela é do dono e do administrador. Se precisar dela, fale com o dono.",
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

// The bottom bar for a role: "Início" plus the modules it may open. A bar
// with one tab only says where you already are, so it is not shown: the
// result is empty below 2 tabs (today, manager and chef see no bar).
export function tabsFor(role: MemberRole, companyId: string): Tab[] {
  const tabs: Tab[] = [
    { label: "Início", icon: "home", href: `/empresa/${companyId}` },
    ...modulesFor(role).flatMap((entry) =>
      entry.tab ? [{ ...entry.tab, href: moduleHref(entry, companyId) }] : [],
    ),
  ];
  return tabs.length >= 2 ? tabs : [];
}

// The current tab: the longest tab path that starts the current path, so
// /empresa/x/convites marks "Equipe", not "Início".
export function currentTab(tabs: readonly Tab[], pathname: string): Tab | null {
  const matches = tabs.filter(
    (tab) => pathname === tab.href || pathname.startsWith(`${tab.href}/`),
  );
  return matches.sort((a, b) => b.href.length - a.href.length)[0] ?? null;
}
