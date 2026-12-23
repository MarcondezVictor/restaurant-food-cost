// While a company screen loads: grey blocks where the content will be, never
// a number (golden rule 2: a number that is not there yet is not drawn).
export default function CompanyLoading() {
  return (
    <main
      aria-busy="true"
      className="mx-auto flex w-full max-w-md flex-1 lg:mx-0 flex-col gap-4 px-gutter pt-5 pb-6"
    >
      <p className="sr-only" role="status">
        Carregando…
      </p>
      <div className="h-9 w-2/3 animate-pulse rounded-control bg-surface" />
      <div className="h-24 w-full animate-pulse rounded-card bg-surface" />
      <div className="h-24 w-full animate-pulse rounded-card bg-surface" />
    </main>
  );
}
