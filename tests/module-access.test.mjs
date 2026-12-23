import assert from "node:assert/strict";
import test from "node:test";
import {
  ACCESS_MESSAGES,
  decideAccess,
  MODULES,
  currentTab,
  MENU_GROUPS,
  menuFor,
  moduleHref,
  modulesFor,
  tabsFor,
} from "../lib/modules/access.ts";
import { MEMBER_ROLES } from "../modules/core/types.ts";

// Who may open what. Written out by hand on purpose, so a change in the
// registry has to be reflected here too.
const EXPECTED = {
  "purchases.list": {
    owner: "allow",
    admin: "allow",
    manager: "wrong-role",
    chef: "wrong-role",
  },
  "suppliers.list": {
    owner: "allow",
    admin: "allow",
    manager: "wrong-role",
    chef: "wrong-role",
  },
  "inventory.counts": {
    owner: "allow",
    admin: "allow",
    manager: "wrong-role",
    chef: "wrong-role",
  },
  "cmv.period": {
    owner: "allow",
    admin: "allow",
    manager: "wrong-role",
    chef: "wrong-role",
  },
  "items.list": {
    owner: "allow",
    admin: "allow",
    manager: "wrong-role",
    chef: "wrong-role",
  },
  "core.invites": {
    owner: "allow",
    admin: "allow",
    manager: "wrong-role",
    chef: "wrong-role",
  },
};

test("the registry and the expected table cover the same modules", () => {
  assert.deepEqual(
    MODULES.map((entry) => entry.id).sort(),
    Object.keys(EXPECTED).sort(),
  );
});

for (const entry of MODULES) {
  for (const role of MEMBER_ROLES) {
    test(`decideAccess(${role}, ${entry.id}) is ${EXPECTED[entry.id][role]}`, () => {
      assert.equal(decideAccess(role, entry.id), EXPECTED[entry.id][role]);
    });
  }

  test(`decideAccess(null, ${entry.id}) is not-member`, () => {
    assert.equal(decideAccess(null, entry.id), "not-member");
  });
}

test("an unknown module is refused, never allowed", () => {
  for (const role of MEMBER_ROLES) {
    assert.equal(decideAccess(role, "core.everything"), "wrong-role");
  }
  assert.equal(decideAccess(null, "core.everything"), "not-member");
});

test("the home per role lists only the modules that role may open", () => {
  assert.deepEqual(
    modulesFor("owner").map((entry) => entry.id),
    [
      "purchases.list",
      "suppliers.list",
      "inventory.counts",
      "cmv.period",
      "items.list",
      "core.invites",
    ],
  );
  assert.deepEqual(
    modulesFor("admin").map((entry) => entry.id),
    [
      "purchases.list",
      "suppliers.list",
      "inventory.counts",
      "cmv.period",
      "items.list",
      "core.invites",
    ],
  );
  assert.deepEqual(modulesFor("manager"), []);
  assert.deepEqual(modulesFor("chef"), []);
});

test("module links live under the company", () => {
  const invites = MODULES.find((entry) => entry.id === "core.invites");
  assert.equal(
    moduleHref(invites, "aaaaaaaa-0000-0000-0000-000000000001"),
    "/empresa/aaaaaaaa-0000-0000-0000-000000000001/convites",
  );
});

test("friendly messages are in Portuguese and carry no error code", () => {
  assert.equal(
    ACCESS_MESSAGES["not-member"],
    "Esse link não é de uma empresa sua. Volte para o início.",
  );
  assert.equal(
    ACCESS_MESSAGES["wrong-role"],
    "Essa tela é do dono e do administrador. Se precisar dela, fale com o dono.",
  );
  for (const message of Object.values(ACCESS_MESSAGES)) {
    assert.doesNotMatch(message, /\d{3}|erro|error/i);
  }
});

const COMPANY = "aaaaaaaa-0000-0000-0000-000000000001";

test("the tab bar: Início plus the modules of the role, only with 2 tabs or more", () => {
  const ownerTabs = [
    { label: "Início", icon: "home", href: `/empresa/${COMPANY}` },
    {
      label: "Compras",
      icon: "purchases",
      href: `/empresa/${COMPANY}/compras`,
    },
    { label: "Estoque", icon: "stock", href: `/empresa/${COMPANY}/estoque` },
    { label: "Insumos", icon: "items", href: `/empresa/${COMPANY}/insumos` },
    { label: "Equipe", icon: "team", href: `/empresa/${COMPANY}/convites` },
  ];
  assert.deepEqual(tabsFor("owner", COMPANY), ownerTabs);
  assert.deepEqual(tabsFor("admin", COMPANY), ownerTabs);
  // One tab would only say where you already are: no bar.
  assert.deepEqual(tabsFor("manager", COMPANY), []);
  assert.deepEqual(tabsFor("chef", COMPANY), []);
});

test("every tab has a short label and a known icon", () => {
  for (const entry of MODULES.filter((one) => one.tab)) {
    assert.ok(entry.tab.label.length > 0 && entry.tab.label.length <= 12);
    assert.ok(
      ["home", "purchases", "stock", "items", "team"].includes(entry.tab.icon),
    );
  }
});

test("the current tab is the most specific one", () => {
  const tabs = tabsFor("owner", COMPANY);
  assert.equal(currentTab(tabs, `/empresa/${COMPANY}`)?.label, "Início");
  assert.equal(
    currentTab(tabs, `/empresa/${COMPANY}/convites`)?.label,
    "Equipe",
  );
  assert.equal(
    currentTab(tabs, `/empresa/${COMPANY}/convites/x`)?.label,
    "Equipe",
  );
  // The suppliers have no tab of their own.
  assert.equal(
    currentTab(tabs, `/empresa/${COMPANY}/compras/fornecedores`)?.label,
    "Compras",
  );
  assert.equal(currentTab(tabs, "/entrar"), null);
  assert.equal(currentTab(tabs, `/empresa/${COMPANY}x`), null);
});

test("the side menu: the modules of the role by group, with the tab first", () => {
  const at = (path) => `/empresa/${COMPANY}/${path}`;
  const ownerMenu = [
    {
      id: "purchases",
      label: "Compras",
      links: [
        { label: "Notas", href: at("compras") },
        { label: "Fornecedores", href: at("compras/fornecedores") },
      ],
    },
    {
      id: "stock",
      label: "Estoque",
      links: [{ label: "Contagens", href: at("estoque") }],
    },
    {
      id: "menu",
      label: "Cardápio",
      links: [{ label: "Insumos", href: at("insumos") }],
    },
    {
      id: "team",
      label: "Equipe",
      links: [{ label: "Convites", href: at("convites") }],
    },
  ];
  assert.deepEqual(menuFor("owner", COMPANY), ownerMenu);
  assert.deepEqual(menuFor("admin", COMPANY), ownerMenu);
  // No tab bar, no side menu.
  assert.deepEqual(menuFor("manager", COMPANY), []);
  assert.deepEqual(menuFor("chef", COMPANY), []);
});

test("the side menu and the tab bar lead to the same screens", () => {
  for (const role of MEMBER_ROLES) {
    const tabs = tabsFor(role, COMPANY);
    const menu = menuFor(role, COMPANY);
    // Each tab after Início opens one group, in the same order.
    assert.deepEqual(
      tabs.slice(1).map((tab) => tab.href),
      menu.map((group) => group.links[0].href),
    );
    // Every link of the menu is a module the role may open.
    const allowed = modulesFor(role).map((entry) => moduleHref(entry, COMPANY));
    for (const group of menu) {
      for (const link of group.links) assert.ok(allowed.includes(link.href));
    }
    // And every module with a line in the menu is there.
    if (menu.length > 0) {
      assert.equal(
        menu.flatMap((group) => group.links).length,
        modulesFor(role).filter((entry) => entry.menu).length,
      );
    }
  }
});

test("every module in the menu has a group that exists and a short name", () => {
  // A tab is always in the menu: it opens its group.
  for (const entry of MODULES.filter((one) => one.tab)) assert.ok(entry.menu);
  for (const entry of MODULES.filter((one) => one.menu)) {
    assert.ok(entry.menu.group in MENU_GROUPS);
    assert.ok(entry.menu.label.length > 0 && entry.menu.label.length <= 16);
  }
});

test("the current menu link is the most specific one", () => {
  const links = menuFor("owner", COMPANY).flatMap((group) => group.links);
  assert.equal(
    currentTab(links, `/empresa/${COMPANY}/compras/fornecedores/x`)?.label,
    "Fornecedores",
  );
  assert.equal(
    currentTab(links, `/empresa/${COMPANY}/compras/nota/x`)?.label,
    "Notas",
  );
});
