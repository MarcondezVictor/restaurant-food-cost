// Top of every company screen: which company and who you are in it. It never
// moves. On the computer, where there is a side menu, the menu says it
// (SideMenu.tsx). The settings button and the "dados em dia" badge are not
// drawn until they exist (no empty slots).
export function AppHeader({
  companyName,
  roleLabel,
  phoneOnly = false,
}: {
  companyName: string;
  // "dono", "administrador", ...
  roleLabel: string;
  // True when the role has the side menu (tabsFor has tabs).
  phoneOnly?: boolean;
}) {
  return (
    <header
      data-company-header
      className={`sticky top-0 z-10 border-b border-border bg-bg${phoneOnly ? " lg:hidden" : ""}`}
    >
      <div className="mx-auto flex min-h-14 w-full max-w-md items-center lg:mx-0 justify-between gap-3 px-gutter">
        <p className="min-w-0 truncate text-body font-semibold">
          {companyName}
        </p>
        <p className="shrink-0 text-caption text-muted">{roleLabel}</p>
      </div>
    </header>
  );
}
