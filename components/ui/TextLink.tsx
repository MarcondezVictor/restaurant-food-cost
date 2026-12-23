// A link inside text ("Voltar", "Trocar de empresa"): underlined, in the
// link color of the brand.
import Link from "next/link";

export function TextLink({
  href,
  children,
}: {
  href: string;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      className="inline-flex min-h-tap items-center self-start text-body text-brand-text underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
    >
      {children}
    </Link>
  );
}
