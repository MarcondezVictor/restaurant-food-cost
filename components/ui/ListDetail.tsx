// List + detail on the computer (#85): from 1024 px the list is a column of
// 360 px, with its title and its main action at the top, and what was chosen
// in it opens beside it, on the same page. The page scrolls as one (issue
// 105): the list does not scroll on its own, and its title and action go up
// with the page. On the phone they stay two pages: the list with its main action
// at the bottom, and the detail with its way back.
//
// The page always has one <main>: with nothing chosen it is the list; with
// something chosen it is the detail's own, and the list is a <nav>, shown only
// on the computer.
import { BottomBar } from "./BottomBar.tsx";

const COLUMN =
  "lg:mx-0 lg:w-list lg:max-w-none lg:flex-none lg:border-r lg:border-border lg:px-4";
// The main action at the right of the title: as high as a row, not as wide
// as the column.
const ACTION =
  "hidden shrink-0 lg:block [&>a]:min-h-tap [&>a]:w-auto [&>button]:min-h-tap [&>button]:w-auto";
const TITLE = "font-serif text-section lining-nums break-words";

export function ListDetail({
  title,
  action,
  hint,
  list,
  children,
}: {
  // Of the list: "Compras".
  title: string;
  // The main action of the list, a ButtonLink.
  action: React.ReactNode;
  // Beside the list on the computer, while nothing is chosen.
  hint: string;
  list: React.ReactNode;
  // What was chosen; none: the list is the page.
  children?: React.ReactNode;
}) {
  if (children === undefined)
    return (
      <div className="flex w-full flex-1 lg:max-w-content">
        <main
          className={`mx-auto flex w-full max-w-md flex-1 flex-col gap-4 px-gutter pt-5 pb-6 ${COLUMN}`}
        >
          <div className="flex items-center justify-between gap-3">
            <h1 className={TITLE}>{title}</h1>
            <div className={ACTION}>{action}</div>
          </div>
          {list}
          <BottomBar phoneOnly>{action}</BottomBar>
        </main>
        <div className="hidden min-w-0 flex-1 px-gutter pt-5 lg:block">
          <p className="text-muted">{hint}</p>
        </div>
      </div>
    );

  return (
    <div className="flex w-full flex-1 lg:max-w-content">
      <nav
        aria-label={title}
        className={`hidden flex-col gap-4 pt-5 pb-6 lg:flex ${COLUMN}`}
      >
        <div className="flex items-center justify-between gap-3">
          <p aria-hidden className={TITLE}>
            {title}
          </p>
          <div className={ACTION}>{action}</div>
        </div>
        {list}
      </nav>
      <div className="flex min-w-0 flex-1 flex-col">{children}</div>
    </div>
  );
}
