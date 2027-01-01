"use client";

// The parts of the /dev/ui gallery that need state. Synthetic data only.
import { useEffect, useState } from "react";
import { Button } from "../Button.tsx";
import { Checkbox } from "../Checkbox.tsx";
import { Dialog } from "../Dialog.tsx";
import { Field } from "../Field.tsx";
import { Segmented } from "../Segmented.tsx";
import { useToast } from "../Toast.tsx";

function wait(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Changes the root font size, so every size in rem follows (the future
// "large text" setting). Resets when leaving the page.
const ROOT_SIZES = [
  { value: "100%", label: "Normal" },
  { value: "125%", label: "Large" },
  { value: "150%", label: "Larger" },
];

// `initial` comes from ?texto=125 or ?texto=150, to open the page already
// scaled (for screenshots).
export function RootFontSize({ initial }: { initial?: string }) {
  const [size, setSize] = useState(
    ROOT_SIZES.find((option) => option.value === `${initial}%`)?.value ??
      "100%",
  );

  useEffect(() => {
    document.documentElement.style.fontSize = size;
  }, [size]);
  useEffect(
    () => () => void (document.documentElement.style.fontSize = ""),
    [],
  );

  return (
    <div className="flex flex-col gap-2 rounded-card border border-border bg-surface p-4">
      <p className="text-body font-semibold">Text size</p>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Text size">
        {ROOT_SIZES.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={size === option.value}
            onClick={() => setSize(option.value)}
            className="inline-flex min-h-tap items-center rounded-control border border-control px-4 text-body text-fg aria-pressed:border-fg aria-pressed:bg-fg aria-pressed:font-semibold aria-pressed:text-bg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
          >
            {option.label}
          </button>
        ))}
      </div>
      <p className="text-caption text-muted">
        Sets the root font to {size}; every text and height follows.
      </p>
    </div>
  );
}

function Counter({ requests }: { requests: number }) {
  return (
    <p className="text-caption text-muted" aria-live="polite">
      Requests sent: {requests}
    </p>
  );
}

export function ButtonStates() {
  const [clicks, setClicks] = useState(0);
  const [submits, setSubmits] = useState(0);

  return (
    <div className="flex flex-col gap-4">
      <p className="text-caption text-muted">primary</p>
      <Button>Save count</Button>
      <p className="text-caption text-muted">secondary</p>
      <Button variant="secondary">See invoices</Button>
      <p className="text-caption text-muted">danger</p>
      <Button variant="danger">Cancel invite</Button>
      <p className="text-caption text-muted">disabled</p>
      <Button disabled>Save count</Button>
      <p className="text-caption text-muted">loading</p>
      <Button loading>Save count</Button>

      <p className="text-caption text-muted">
        tap twice fast: one request per tap (waits 2 s)
      </p>
      <Button
        variant="secondary"
        onClick={async () => {
          setClicks((n) => n + 1);
          await wait(2000);
        }}
      >
        Tap twice
      </Button>
      <Counter requests={clicks} />

      <p className="text-caption text-muted">
        the same, sending a form (waits 2 s)
      </p>
      <form
        action={async () => {
          setSubmits((n) => n + 1);
          await wait(2000);
        }}
        className="flex flex-col gap-2"
      >
        <Button type="submit" variant="secondary" loadingLabel="Sending…">
          Send form
        </Button>
      </form>
      <Counter requests={submits} />
    </div>
  );
}

export function ToastDemo() {
  const toast = useToast();
  const [count, setCount] = useState(12);

  return (
    <div className="flex flex-col gap-3">
      <p className="text-body">Eggs counted: {count}</p>
      <Button
        variant="secondary"
        onClick={() => {
          const before = count;
          setCount(0);
          toast({
            message: "Eggs set to zero.",
            undo: () => setCount(before),
          });
        }}
      >
        Set eggs to zero (with undo)
      </Button>
      <Button
        variant="secondary"
        onClick={() => toast({ message: "Invite sent to the kitchen." })}
      >
        Success message (goes away in 8 s)
      </Button>
      <Button
        variant="secondary"
        onClick={() =>
          toast({
            tone: "danger",
            message:
              "The internet dropped. Check the signal and tap save again.",
          })
        }
      >
        Error message (stays until closed)
      </Button>
      <p className="text-caption text-muted">
        Tap two in a row: only the last one shows.
      </p>
    </div>
  );
}

export function NumberDemo() {
  const [unit, setUnit] = useState("kg");
  const [guess, setGuess] = useState(false);

  return (
    <div className="flex flex-col gap-4">
      <Field
        label="Quantity"
        name="amount"
        inputMode="decimal"
        defaultValue="5"
        beside={
          <Segmented
            label="Unit"
            name="amount-unit"
            options={[
              { value: "kg", label: "kg" },
              { value: "g", label: "g" },
            ]}
            value={unit}
            onChange={setUnit}
          />
        }
      />
      <Checkbox label="It is a guess" checked={guess} onChange={setGuess} />
    </div>
  );
}

export function DialogDemo() {
  const toast = useToast();
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button variant="danger" onClick={() => setOpen(true)}>
        Cancel invite
      </Button>
      <Dialog
        open={open}
        title="Cancel this invite?"
        message="The link stops working. You can invite again later."
        confirmLabel="Cancel invite"
        cancelLabel="Back"
        onCancel={() => setOpen(false)}
        onConfirm={async () => {
          await wait(800);
          setOpen(false);
          toast({
            message: "Invite cancelled.",
            undo: () => toast({ message: "Invite is back." }),
          });
        }}
      />
    </>
  );
}
