// Top of every company screen on the phone: which company and who you are in
// it. It never moves. On the computer the side menu says it (SideMenu.tsx). The settings button and the "dados em dia" badge are not drawn until
// they exist (no empty slots).
export function AppHeader({
  companyName,
  roleLabel,
}: {
  companyName: string;
  // "dono", "administrador", ...
  roleLabel: string;
}) {
  return (
    <header
      data-company-header
      className="sticky top-0 z-10 border-b border-border bg-bg lg:hidden"
    >
      <div className="mx-auto flex min-h-14 w-full max-w-md items-center justify-between gap-3 px-gutter">
        <p className="min-w-0 truncate text-body font-semibold">
          {companyName}
        </p>
        <p className="shrink-0 text-caption text-muted">{roleLabel}</p>
      </div>
    </header>
  );
}
