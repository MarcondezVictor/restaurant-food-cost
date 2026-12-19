"use client";

// What the question screens share: the page around a question, the list of
// sentences, and whether the page can answer already.
import { useEffect, useRef, useSyncExternalStore } from "react";

const never = () => () => {};

// false on the server and until the page hydrates: what is kept on the phone
// cannot be drawn before that.
export function useHydrated(): boolean {
  return useSyncExternalStore(
    never,
    () => true,
    () => false,
  );
}

export function Opening({ children }: { children: React.ReactNode }) {
  return (
    <main
      aria-busy="true"
      className="mx-auto flex w-full max-w-md flex-col gap-6 px-gutter py-6"
    >
      <p role="status" className="text-muted">
        {children}
      </p>
    </main>
  );
}

// Title, progress and "Voltar". `screen` changes with each question: the page
// goes back to the top, and the title takes the focus when nothing else has
// it, so a screen reader reads the new question.
export function Frame({
  title,
  above,
  progress,
  screen,
  footer,
  children,
}: {
  title: string;
  above?: React.ReactNode;
  progress?: string;
  screen: string;
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    window.scrollTo(0, 0);
    if (document.activeElement === document.body)
      heading.current?.focus({ preventScroll: true });
  }, [screen]);

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-6 px-gutter py-6">
      <div className="flex flex-col gap-1">
        {above}
        {progress && <p className="text-body text-muted">{progress}</p>}
        <h1
          ref={heading}
          tabIndex={-1}
          className="text-title font-semibold break-words outline-none"
        >
          {title}
        </h1>
      </div>
      <div key={screen} className="flex flex-col gap-6">
        {children}
      </div>
      {footer}
    </main>
  );
}

export function Sentences({ sentences }: { sentences: readonly string[] }) {
  return (
    <ul className="flex flex-col gap-2 text-subtitle">
      {sentences.map((sentence) => (
        <li key={sentence} className="break-words">
          {sentence}
        </li>
      ))}
    </ul>
  );
}
