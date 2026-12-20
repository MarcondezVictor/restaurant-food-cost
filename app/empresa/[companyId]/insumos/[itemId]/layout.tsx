import { ToastProvider } from "@/components/ui/Toast";

// One ToastProvider for the item and its recipe: the last answer of a recipe
// ends on the item, and the toast with "Desfazer" goes along. Archiving the
// item turns one page into another one, and the toast stays too.
export default function ItemLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <ToastProvider>{children}</ToastProvider>;
}
