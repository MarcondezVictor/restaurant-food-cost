// A link inside text ("Voltar", "Trocar de empresa"). Plain text color,
// underlined: accent is only for the primary button and the current tab.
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
      className="inline-flex min-h-tap items-center self-start text-body text-fg underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fg"
    >
      {children}
    </Link>
  );
}
