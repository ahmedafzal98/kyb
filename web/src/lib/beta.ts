/** Whether this visitor dismissed the "Beta: test version" notice, kept in localStorage as a
 * single "1": nothing else is stored and nothing is sent to us. Every access is wrapped in
 * try/catch, so a full, blocked or broken storage never breaks the page (the notice then just
 * comes back on the next visit). */

export const BETA_KEY = "kyb.beta-dismissed";
const CHANGED = "kyb-beta-changed";
// Remembered for this page view even when storage is blocked, so the button always works
let dismissedNow = false;

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

export function betaDismissed(): boolean {
  if (dismissedNow) return true;
  try {
    return storage()?.getItem(BETA_KEY) === "1";
  } catch {
    return false;
  }
}

export function dismissBeta(): void {
  dismissedNow = true;
  try {
    storage()?.setItem(BETA_KEY, "1");
  } catch {
    // storage full or blocked: the notice stays hidden for this page view only
  }
  if (typeof window !== "undefined") window.dispatchEvent(new Event(CHANGED));
}

export function subscribeBeta(onChange: () => void): () => void {
  window.addEventListener(CHANGED, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGED, onChange);
    window.removeEventListener("storage", onChange);
  };
}

/** For tests: forget the in-memory flag. */
export function resetBetaForTests(): void {
  dismissedNow = false;
}
