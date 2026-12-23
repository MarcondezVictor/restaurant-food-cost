// Compact rows in one card: the whole row opens what it says. `end` sits at
// the right, before the arrow; a link there works on its own.
import Link from "next/link";

export function Rows({
  label,
  children,
}: {
  // What the list is, read by screen readers.
  label: string;
  children: React.ReactNode;
}) {
  return (
    <ul
      aria-label={label}
      className="flex flex-col divide-y divide-border overflow-hidden rounded-card border border-border bg-surface"
    >
      {children}
    </ul>
  );
}

// The link or button covers the whole row through ::after.
const TARGET =
  "flex min-h-tap min-w-0 flex-1 flex-col justify-center text-left text-body outline-none after:absolute after:inset-0 focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-brand";

export function Row({
  end,
  children,
  ...target
}: {
  end?: React.ReactNode;
  children: React.ReactNode;
} & ({ href: string } | { onClick: () => void })) {
  return (
    <li className="relative flex min-h-14 items-center gap-3 px-4 py-1.5">
      {"href" in target ? (
        <Link href={target.href} className={TARGET}>
          {children}
        </Link>
      ) : (
        <button type="button" onClick={target.onClick} className={TARGET}>
          {children}
        </button>
      )}
      {end}
      <svg
        viewBox="0 0 24 24"
        width="20"
        height="20"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className="shrink-0 text-muted"
      >
        <path d="m9 5 7 7-7 7" />
      </svg>
    </li>
  );
}

// A name with one line under it.
export function RowTitle({
  title,
  line,
}: {
  title: string;
  line?: React.ReactNode;
}) {
  return (
    <>
      <span className="font-semibold break-words">{title}</span>
      {line && (
        <span className="text-caption break-words text-muted">{line}</span>
      )}
    </>
  );
}

// A short label with its answer under it.
export function RowAnswer({
  label,
  answer,
}: {
  label: string;
  answer: string;
}) {
  return (
    <>
      <span className="text-caption break-words text-muted">{label}</span>
      <span className="break-words">{answer}</span>
    </>
  );
}
