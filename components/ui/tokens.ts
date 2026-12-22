// Design system tokens for code that cannot read CSS: the browser theme color
// in app/layout.tsx and the unit tests (contrast, CSS mirror). Pure, no
// imports, so `node --test` loads it directly. The CSS source of truth is
// app/globals.css (the Pumpkin kit, #81); a test keeps both equal.

export const COLORS = {
  // Neutrals
  surface: "#ffffff", // cards, inputs, tables
  hover: "#faf8f4", // row under the mouse
  bg: "#f6f4ef", // page
  sidebar: "#eeebe4", // side menu
  border: "#e0dcd3", // decorative lines only: card outlines, dividers
  control: "#8e887c", // outline of anything you tap; disabled text
  muted: "#5f5b54", // captions, secondary text
  fg: "#141414", // text and the primary button
  "fg-inverse": "#ffffff", // text on the primary button
  // Brand: marks where you are; never on numbers
  "brand-50": "#fdf1e8", // active menu item background
  "brand-100": "#fadbc4", // text selection
  brand: "#d9480f", // current tab, focus ring (not for text)
  "brand-text": "#a8380a", // links
  // Data status: always a dot and a word
  real: "#15803d",
  "real-bg": "#e8f3ec",
  informed: "#475569",
  "informed-bg": "#eef0f3",
  simulated: "#8a6100",
  "simulated-bg": "#f7efd9",
  missing: "#b42318",
  "missing-bg": "#fbeae8",
} as const;

export type ColorToken = keyof typeof COLORS;

// Type scale in px at the default 16 px root. CSS uses rem, so these are the
// sizes a person sees unless the root font size changes.
export const TEXT_PX = {
  caption: 13,
  label: 14,
  body: 16,
  subtitle: 20,
  section: 28,
  page: 40,
  display: 56,
} as const;

// Smallest height of anything you tap, in px at the default root.
export const TAP_PX = 44;
