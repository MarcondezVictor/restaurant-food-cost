import { ToastProvider } from "@/components/ui/Toast";

// One ToastProvider for all of these screens: a change ends on another one,
// and the toast with "Desfazer" goes along.
export default function PurchasesLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <ToastProvider>{children}</ToastProvider>;
}
