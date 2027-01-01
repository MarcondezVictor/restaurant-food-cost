// Pure logic behind the design system components. No React, only relative
// imports, so `node --test` loads it directly (tests/ui-rules.test.mjs).
import { DATA_STATUSES, type DataStatus } from "../../lib/data-status.ts";

// --- Button: one request per tap --------------------------------------------

// A gate that lets one tap through and shuts until it is released.
export type TapGate = { enter(): boolean; release(): void; isOpen(): boolean };

export function createTapGate(): TapGate {
  let busy = false;
  return {
    enter() {
      if (busy) return false;
      busy = true;
      return true;
    },
    release() {
      busy = false;
    },
    isOpen() {
      return !busy;
    },
  };
}

// Wraps an async handler so taps while it runs are ignored. Resolves true
// when this call ran the handler, false when it was ignored.
export function singleFlight<A extends unknown[]>(
  handler: (...args: A) => unknown,
): (...args: A) => Promise<boolean> {
  const gate = createTapGate();
  return async (...args: A) => {
    if (!gate.enter()) return false;
    try {
      await handler(...args);
    } finally {
      gate.release();
    }
    return true;
  };
}

// The submit button's gate. The normal path is <form action={serverAction}>:
// the tap shuts the gate, React reports the form as pending, and the gate
// opens when sending ends. If sending never starts (a form without a server
// action, or an onSubmit that calls preventDefault), the button checks back
// shortly after the tap and opens the gate, so it never stays dead.
export const SUBMIT_START_MS = 1000;

export type SubmitGate = {
  // The person tapped. False when a tap is already in flight.
  tap(): boolean;
  // The form reported pending.
  sendingStarted(): void;
  // The form stopped being pending.
  sendingEnded(): void;
  // Called SUBMIT_START_MS after a tap: opens the gate if sending never began.
  startWindowEnded(): void;
  isOpen(): boolean;
};

export function createSubmitGate(): SubmitGate {
  let state: "open" | "tapped" | "sending" = "open";
  return {
    tap() {
      if (state !== "open") return false;
      state = "tapped";
      return true;
    },
    sendingStarted() {
      state = "sending";
    },
    sendingEnded() {
      state = "open";
    },
    startWindowEnded() {
      if (state === "tapped") state = "open";
    },
    isOpen() {
      return state === "open";
    },
  };
}

// --- Stepper: + / - and quarter fractions -----------------------------------

export const FRACTIONS = [0, 0.25, 0.5, 0.75] as const;
export type Fraction = (typeof FRACTIONS)[number];

export const FRACTION_LABELS: Record<Fraction, string> = {
  0: "0",
  0.25: "¼",
  0.5: "½",
  0.75: "¾",
};

// Avoids 0.1 + 0.2 noise; quantities are stored with 6 decimals.
function round6(value: number): number {
  return Math.round(value * 1e6) / 1e6;
}

export function stepValue(
  value: number,
  delta: number,
  min = 0,
  max = Number.POSITIVE_INFINITY,
): number {
  return Math.min(max, Math.max(min, round6(value + delta)));
}

// What the person typed, as a number, in English format (docs/glossary.md):
// the dot is the decimal point, and a comma only separates thousands
// ("1,234.5"). Any other comma ("2,5") is unreadable, so it never becomes
// another number. Empty or unreadable keeps the previous value; out of range
// is pulled back to min or max.
export function parseQuantity(
  typed: string,
  previous: number,
  min = 0,
  max = Number.POSITIVE_INFINITY,
): number {
  const text = typed.trim();
  if (!/^-?(\d{1,3}(,\d{3})+|\d+)?(\.\d*)?$/.test(text) || !/\d/.test(text))
    return previous;
  return Math.min(max, Math.max(min, round6(Number(text.replaceAll(",", "")))));
}

// The value as it goes in the input while typing: "2.5", not "2 ½".
export function quantityInputText(value: number): string {
  return String(value);
}

// The quarter part of a value, or null when the value is not a whole number
// plus a quarter (a prefilled 2.3 keeps its value; no fraction is picked).
export function fractionOf(value: number): Fraction | null {
  const part = round6(value - Math.floor(value));
  return (FRACTIONS as readonly number[]).includes(part)
    ? (part as Fraction)
    : null;
}

export function withFraction(value: number, fraction: Fraction): number {
  return round6(Math.floor(value) + fraction);
}

// What the person reads: "2", "2 ½", "½", or "2.3" for other decimals.
export function formatQuantity(value: number): string {
  const fraction = fractionOf(value);
  const whole = Math.floor(value);
  if (fraction === null) {
    return value.toLocaleString("en-US", { maximumFractionDigits: 3 });
  }
  const wholeText = whole.toLocaleString("en-US");
  if (fraction === 0) return wholeText;
  if (whole === 0) return FRACTION_LABELS[fraction];
  return `${wholeText} ${FRACTION_LABELS[fraction]}`;
}

// --- Toast: only the latest action message ----------------------------------

export type ToastTone = "ok" | "danger";

export type ToastItem = {
  id: number;
  message: string;
  tone: ToastTone;
  // Present when the action can be undone.
  undo?: () => void;
};

// The screen holds one toast. A new one replaces the old one.
export function showToast(
  _current: ToastItem | null,
  next: ToastItem,
): ToastItem {
  return next;
}

// A success message goes away by itself; an error stays until the person
// closes it, so it is never missed.
export function closesByItself(tone: ToastTone): boolean {
  return tone === "ok";
}

// Closing only applies to the toast that asked for it, so the timer of an
// old toast never closes the one that replaced it.
export function dismissToast(
  current: ToastItem | null,
  id: number,
): ToastItem | null {
  return current !== null && current.id === id ? null : current;
}

// --- StatusBadge: data status -----------------------------------------------

// The values and weakestStatus live in lib/data-status.ts (every module uses
// them); here only what the screen shows.
export { DATA_STATUSES, type DataStatus };

// What the person reads (docs/glossary.md).
export const STATUS_LABELS: Record<DataStatus, string> = {
  real: "Real",
  informed: "Entered",
  simulated: "Estimated",
  missing: "Missing",
};

// The badge's word and dot per status (Pumpkin kit: always a dot and a
// word, never color alone), as whole class names so Tailwind finds them.
// Here (not in StatusBadge.tsx) so the unit tests can check the contrast of
// the colors the badge really uses (tests/design-tokens.test.mjs).
export const STATUS_CLASSES: Record<DataStatus, { text: string; dot: string }> =
  {
    real: { text: "text-real", dot: "bg-real" },
    informed: { text: "text-informed", dot: "bg-informed" },
    simulated: { text: "text-simulated", dot: "bg-simulated" },
    missing: { text: "text-missing", dot: "bg-missing" },
  };

// --- /dev/ui: the component gallery -----------------------------------------

// Shown in development. In a production build only when
// NEXT_PUBLIC_SHOW_DEV_UI=1, which only the demo (#23) turns on.
export function devUiVisible(
  nodeEnv: string | undefined,
  showDevUi: string | undefined,
): boolean {
  return nodeEnv !== "production" || showDevUi === "1";
}

// --- Side menu: collapsed or open, kept between visits ----------------------

// The cookie that keeps the choice, read by the company layout so the first
// paint already has the right width.
export const MENU_COOKIE = "menu";

export function isMenuCollapsed(value: string | undefined): boolean {
  return value === "closed";
}

export function menuValue(collapsed: boolean): string {
  return collapsed ? "closed" : "open";
}

// Written by the server action (before the page hydrates) and by the page
// (after), with the same options.
export const MENU_COOKIE_OPTIONS = {
  path: "/",
  maxAge: 60 * 60 * 24 * 365,
  sameSite: "lax",
} as const;

export function menuCookie(collapsed: boolean): string {
  const { path, maxAge, sameSite } = MENU_COOKIE_OPTIONS;
  return `${MENU_COOKIE}=${menuValue(collapsed)}; path=${path}; max-age=${maxAge}; samesite=${sameSite}`;
}
