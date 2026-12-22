// The result of a form, in one line under its button: what happened, or
// what to do. Rendered on the server too, so it works before the page
// hydrates (a toast needs JavaScript). Errors that belong to a field go
// under that field (Field error) instead.
export function StatusLine({
  tone,
  children,
}: {
  tone: "ok" | "danger";
  children: React.ReactNode;
}) {
  return (
    <p
      role={tone === "danger" ? "alert" : "status"}
      className={`text-body ${tone === "danger" ? "text-missing" : "text-real"}`}
    >
      {children}
    </p>
  );
}
