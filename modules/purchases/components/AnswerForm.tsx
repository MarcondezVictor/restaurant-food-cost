"use client";

import { BottomBar } from "@/components/ui/BottomBar";
import { Button } from "@/components/ui/Button";

// Puts the cursor in a field of the form.
export function goTo(form: HTMLFormElement | null, name: string) {
  (form?.elements.namedItem(name) as HTMLInputElement | null)?.focus();
}

export const isTyping = (form: HTMLFormElement, name: string) =>
  form.ownerDocument.activeElement === form.elements.namedItem(name);

// Fields, and the button at the bottom. "Next" on the phone keyboard sends it
// too, so `onAnswer` gets the form.
export function AnswerForm({
  ref,
  label,
  loading,
  loadingLabel,
  onAnswer,
  children,
}: {
  ref?: React.Ref<HTMLFormElement>;
  label: string;
  loading?: boolean;
  loadingLabel?: string;
  onAnswer: (form: HTMLFormElement) => unknown;
  children: React.ReactNode;
}) {
  return (
    <form
      ref={ref}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void onAnswer(event.currentTarget);
      }}
      // The browser would tap the button, and the button ignores a second tap
      // for a moment: "Next" and then a fast tap on it would do nothing.
      onKeyDown={(event) => {
        if (
          event.key !== "Enter" ||
          !(event.target instanceof HTMLInputElement)
        )
          return;
        event.preventDefault();
        if (!loading && !event.repeat) void onAnswer(event.currentTarget);
      }}
      className="flex flex-1 flex-col gap-4"
    >
      {children}
      <BottomBar>
        <Button type="submit" loading={loading} loadingLabel={loadingLabel}>
          {label}
        </Button>
      </BottomBar>
    </form>
  );
}
