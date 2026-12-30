"use client";

// The page of a screen that has its own layout on the computer (issue 105):
// a short tag ("Aberta · seg 21/12"), the title, one sentence that says what
// the numbers mean, and the actions at the top right; then cards for the
// numbers that matter and a table for the lines (DataTable.tsx). The content
// goes up to 1200 px.
//
// One markup for both sizes, so nothing is sent twice over 3G: below 1024 px
// it is the phone column, with the way back at the top and the actions at the
// bottom; from 1024 px the way back hides (the list is beside it,
// ListDetail.tsx) and the actions move to the top right.
//
// A page that is one step of a task (a count, walked place by place) names
// the step in `screen`, as Frame does: at each new one the page goes back to
// the top, and the title takes the focus when nothing else has it, so a
// screen reader reads it. `question`: on the phone it takes the whole screen,
// with no tab bar (globals.css), and its way back stays on the computer: it
// goes back in the task, not to the list beside it.
import { useEffect, useRef } from "react";
import { BackHeader, type Back } from "./BackHeader.tsx";
import { BottomBar } from "./BottomBar.tsx";

export function Page({
  tag,
  title,
  meaning,
  actions,
  back,
  screen,
  question = false,
  children,
}: {
  tag?: string;
  title: string;
  // One sentence: what the numbers of this page mean.
  meaning: string;
  // Buttons or ButtonLinks, the main one first.
  actions?: React.ReactNode;
  // On the phone only, unless it is a question.
  back?: Back;
  // The step of a task this page is.
  screen?: string;
  question?: boolean;
  children: React.ReactNode;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (screen === undefined) return;
    window.scrollTo(0, 0);
    if (document.activeElement === document.body)
      heading.current?.focus({ preventScroll: true });
  }, [screen]);

  return (
    <>
      {back && <BackHeader back={back} phoneOnly={!question} />}
      <main
        data-question={question || undefined}
        className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 px-gutter pt-5 pb-6 lg:mx-0 lg:max-w-content lg:gap-6 lg:pt-6"
      >
        <PageHeader
          tag={tag}
          title={title}
          meaning={meaning}
          actions={actions}
          heading={heading}
        />
        {children}
        {actions && <BottomBar phoneOnly>{actions}</BottomBar>}
      </main>
    </>
  );
}

// The top of a Page. On its own only in /dev/ui, where the gallery is the
// <main>. Its actions show only on the computer: Page puts them at the
// bottom on the phone.
export function PageHeader({
  tag,
  title,
  meaning,
  actions,
  heading,
}: {
  tag?: string;
  title: string;
  meaning: string;
  actions?: React.ReactNode;
  heading?: React.Ref<HTMLHeadingElement>;
}) {
  return (
    <header className="flex items-start justify-between gap-6">
      <div className="flex min-w-0 flex-col gap-2">
        {tag && (
          <p className="self-start rounded-full bg-sidebar px-2.5 py-0.5 text-caption font-semibold text-fg">
            {tag}
          </p>
        )}
        <h1
          ref={heading}
          tabIndex={-1}
          className="font-serif text-section lining-nums break-words outline-none lg:text-page"
        >
          {title}
        </h1>
        <p className="text-body break-words">{meaning}</p>
      </div>
      {actions && (
        // As high as a row, as wide as its words.
        <div className="hidden shrink-0 gap-2.5 lg:flex [&>*]:min-h-tap [&>*]:w-auto">
          {actions}
        </div>
      )}
    </header>
  );
}

// The cards of a page (NumberCard), side by side when there is room: two in
// the room beside a list at 1280 px, three when there is more room.
export function PageCards({
  label,
  children,
}: {
  // What the numbers are, read by screen readers.
  label: string;
  children: React.ReactNode;
}) {
  return (
    <section
      aria-label={label}
      // One column that may shrink, so a big number does not widen the page.
      // On the computer the numbers are section size (28 px), so two cards
      // fit beside a list at 1280 px.
      className="grid grid-cols-1 gap-4 lg:grid-cols-[repeat(auto-fit,minmax(16rem,1fr))] lg:[&_[data-number]]:text-section"
    >
      {children}
    </section>
  );
}
