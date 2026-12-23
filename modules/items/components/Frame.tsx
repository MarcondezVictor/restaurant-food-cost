"use client";

// What the question screens share: the page around a question, the list of
// sentences, and whether the page can answer already.
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useSyncExternalStore,
} from "react";
import { BackHeader, type Back } from "@/components/ui/BackHeader";
import { MAIN } from "@/components/ui/Screen";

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

export function Opening({
  back,
  children,
}: {
  back: Back;
  children: React.ReactNode;
}) {
  return (
    <>
      <BackHeader back={back} />
      <main data-question aria-busy="true" className={MAIN}>
        <p role="status" className="text-muted">
          {children}
        </p>
      </main>
    </>
  );
}

// Why the answer was not saved. The question shows it next to its buttons.
const Message = createContext<React.ReactNode>(null);
export const useMessage = () => useContext(Message);

const STEPS = [1, 2, 3, 4, 5, 6];

// The way back, the progress and the title. `question`: it takes the whole
// screen, with no tab bar (globals.css). `screen` changes with each question:
// the page goes back to the top, and the title takes the focus when nothing
// else has it, so a screen reader reads the new question.
export function Frame({
  title,
  back,
  note,
  step,
  screen,
  question = true,
  message,
  children,
}: {
  title: string;
  back: Back;
  // At the right of the header. With `step`, it says the step.
  note?: string;
  step?: number;
  screen: string;
  question?: boolean;
  message?: React.ReactNode;
  children: React.ReactNode;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    window.scrollTo(0, 0);
    if (document.activeElement === document.body)
      heading.current?.focus({ preventScroll: true });
  }, [screen]);

  return (
    <>
      <BackHeader
        back={back}
        note={step ? `${step} de ${STEPS.length}` : note}
      />
      <main data-question={question || undefined} className={MAIN}>
        {step && (
          <div aria-hidden className="flex gap-1.5">
            {STEPS.map((one) => (
              <span
                key={one}
                className={`h-1 flex-1 rounded-full ${one <= step ? "bg-brand" : "bg-border"}`}
              />
            ))}
          </div>
        )}
        <h1
          ref={heading}
          tabIndex={-1}
          className="font-serif text-section lining-nums break-words lg:text-page outline-none"
        >
          {title}
        </h1>
        <Message value={message}>
          <div key={screen} className="flex flex-1 flex-col gap-4">
            {children}
          </div>
        </Message>
      </main>
    </>
  );
}

export function Sentences({
  sentences,
  large = false,
}: {
  sentences: readonly string[];
  // When they are what the screen is about.
  large?: boolean;
}) {
  return (
    <ul className={`flex flex-col gap-2 ${large ? "text-subtitle" : ""}`}>
      {sentences.map((sentence) => (
        <li key={sentence} className="break-words">
          {sentence}
        </li>
      ))}
    </ul>
  );
}
