// Top of every company screen: which company and who you are in it. It never
// moves. The settings button and the "dados em dia" badge are not drawn until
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
    <header className="sticky top-0 z-10 border-b border-border bg-bg">
      <div className="mx-auto flex min-h-tap w-full max-w-md items-center justify-between gap-3 px-gutter py-2">
        <p className="min-w-0 truncate text-body font-semibold">
          {companyName}
        </p>
        <p className="shrink-0 text-caption text-muted">{roleLabel}</p>
      </div>
    </header>
  );
}
