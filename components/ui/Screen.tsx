// One task per screen (AGENTS.md 9.7): a title that says what the screen
// does, then its content. Phone width, 16 px side margin.
export function Screen({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-6 px-gutter py-6">
      <h1 className="text-title font-semibold break-words">{title}</h1>
      {children}
    </main>
  );
}
