"use client";

// When the layout of /empresa/[companyId] fails (for example, the
// memberships query throws). It lives one level up because an error.tsx does
// not catch errors from the layout of its own segment, like not-found.tsx
// next to it. Without it, Next's default page would show, in English and
// with the digest. Errors in a company page are caught by
// app/empresa/[companyId]/error.tsx, which keeps the header and the tab bar.
import { CompanyErrorScreen } from "@/modules/core/components/CompanyErrorScreen";

export default function CompanyLayoutError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return <CompanyErrorScreen reset={reset} />;
}
