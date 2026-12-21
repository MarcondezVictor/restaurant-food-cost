import { ToastProvider } from "@/components/ui/Toast";

// One ToastProvider for the stock and the food cost: a change made in one ends
// on the other, and the toast with "Desfazer" goes along.
export default function StockLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <ToastProvider>{children}</ToastProvider>;
}
