"use client";

// When a company page fails to render. It sits inside the company layout,
// so the header and the tab bar stay on screen. Errors thrown by the layout
// itself are caught one level up, in app/empresa/error.tsx.
import { CompanyErrorScreen } from "@/modules/core/components/CompanyErrorScreen";

export default function CompanyError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return <CompanyErrorScreen reset={reset} />;
}
