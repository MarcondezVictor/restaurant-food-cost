"use client";

// The main button of a screen, always in the same place: at the bottom, above
// the tab bar when there is one, and above the phone keyboard. Last child of
// <main>, or of a form that fills it (flex-1).
//
// It is sticky, not fixed, so it takes its own room and nothing ends behind
// it. Its height goes to --footer, where the toast and the scroll position of
// a focused field stay clear of it (globals.css). `phoneOnly`: on the
// computer the same action sits at the top (ListDetail.tsx).
import { useEffect, useRef } from "react";

export function BottomBar({
  phoneOnly = false,
  children,
}: {
  phoneOnly?: boolean;
  children: React.ReactNode;
}) {
  const bar = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = document.documentElement.style;
    const view = window.visualViewport;
    function measure() {
      root.setProperty("--footer", `${bar.current?.offsetHeight ?? 0}px`);
      // Android shrinks the page when the keyboard opens (interactiveWidget
      // in app/layout.tsx). The iPhone draws the keyboard over the page: only
      // there this is not 0. Zooming also changes the view, so it is ignored.
      const covered =
        view && view.scale === 1
          ? window.innerHeight - view.height - view.offsetTop
          : 0;
      root.setProperty("--keyboard", `${Math.max(0, Math.round(covered))}px`);
    }
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(bar.current!);
    view?.addEventListener("resize", measure);
    view?.addEventListener("scroll", measure);
    return () => {
      observer.disconnect();
      view?.removeEventListener("resize", measure);
      view?.removeEventListener("scroll", measure);
      root.removeProperty("--footer");
      root.removeProperty("--keyboard");
    };
  }, []);

  return (
    <>
      <div aria-hidden data-toast-room />
      <div
        ref={bar}
        data-bottom-bar
        className={`sticky bottom-(--above-bars) z-10 -mx-gutter mt-auto -mb-6 flex flex-col gap-2.5 border-t border-border bg-bg px-gutter py-3 ${phoneOnly ? "lg:hidden" : ""}`}
      >
        {children}
      </div>
    </>
  );
}
