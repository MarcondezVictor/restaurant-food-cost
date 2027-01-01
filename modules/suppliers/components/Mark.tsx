// "Ingredient archived": the product is still in the list, but what it points to
// is not offered for new use.
export function Mark({ children }: { children: string }) {
  return (
    <span className="my-1 self-start rounded-full border border-control px-2 text-caption font-semibold text-muted">
      {children}
    </span>
  );
}
