import { NotMemberPage } from "@/lib/modules/AccessPages";

// Shown by notFound() in /empresa/[companyId]: its layout calls it for a
// non-member, a company that does not exist or a broken id (the same page
// for all three). It lives one level up because a not-found.tsx does not
// catch the notFound() of the layout of its own segment.
export default function CompanyNotFound() {
  return <NotMemberPage />;
}
