// How a screen opens one of its questions, or leaves them (null).
export type OpenStep = (step: string | null) => void;

// Opens a question of the item screen, or the item itself (null). Going back
// to the item takes the place of the question in the history, so the browser's
// back button does not open a question that was already answered.
export function openStep(step: string | null): void {
  if (step) window.history.pushState(null, "", `?passo=${step}`);
  else window.history.replaceState(null, "", window.location.pathname);
}
