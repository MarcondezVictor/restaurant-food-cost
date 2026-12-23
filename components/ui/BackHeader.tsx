// Top of every inner screen, in place of the company header (globals.css
// hides that one): the way back at the left, always in the same spot, and one
// short note at the right ("3 de 6"). `phoneOnly`: on the computer the way
// back is already beside the page (the list of ListDetail.tsx).
import Link from "next/link";

export type Back = { label: string } & (
  { href: string } | { onClick: () => void }
);

const BACK =
  "-ml-2 inline-flex min-h-tap min-w-0 items-center gap-2 rounded-control px-2 text-body font-semibold text-fg focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand";

export function BackHeader({
  back,
  note,
  phoneOnly = false,
}: {
  back: Back;
  note?: string;
  phoneOnly?: boolean;
}) {
  const content = (
    <>
      <svg
        viewBox="0 0 24 24"
        width="24"
        height="24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className="shrink-0"
      >
        <path d="m15 5-7 7 7 7" />
      </svg>
      <span className="truncate">{back.label}</span>
    </>
  );

  return (
    <header
      data-back
      className={`sticky top-0 z-10 border-b border-border bg-bg ${phoneOnly ? "lg:hidden" : ""}`}
    >
      <div className="mx-auto flex min-h-14 w-full max-w-md lg:mx-0 items-center justify-between gap-3 px-gutter">
        {"href" in back ? (
          <Link href={back.href} className={BACK}>
            {content}
          </Link>
        ) : (
          <button type="button" onClick={back.onClick} className={BACK}>
            {content}
          </button>
        )}
        {note && (
          <p className="min-w-0 truncate text-caption text-muted">{note}</p>
        )}
      </div>
    </header>
  );
}
