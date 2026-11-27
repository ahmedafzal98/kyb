/** The last companies opened in this browser, kept in localStorage: name and number only.
 * Every access is wrapped in try/catch, so a full, blocked or broken storage never breaks
 * the page. */

export interface RecentCompany { name: string; number: string }

export const RECENT_KEY = "kyb.recent";
export const MAX_RECENT = 5;
const CHANGED = "kyb-recent-changed";

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

function parse(raw: string | null): RecentCompany[] {
  try {
    const list: unknown = JSON.parse(raw ?? "[]");
    if (!Array.isArray(list)) return [];
    return list
      .filter((c): c is RecentCompany => !!c && typeof c.name === "string" && typeof c.number === "string"
        && /^[A-Z0-9]{8}$/.test(c.number))
      .map((c) => ({ name: c.name.slice(0, 160), number: c.number }))
      .slice(0, MAX_RECENT);
  } catch {
    return [];
  }
}

export function readRaw(): string {
  try {
    return storage()?.getItem(RECENT_KEY) ?? "[]";
  } catch {
    return "[]";
  }
}

export function readRecent(): RecentCompany[] {
  return parse(readRaw());
}

function write(list: RecentCompany[]): void {
  try {
    const store = storage();
    if (!store) return;
    if (list.length) store.setItem(RECENT_KEY, JSON.stringify(list));
    else store.removeItem(RECENT_KEY);
    window.dispatchEvent(new Event(CHANGED));
  } catch {
    // storage full or blocked: nothing to do
  }
}

/** Put a company first, without duplicates, keeping the last five. */
export function rememberCompany(company: RecentCompany): void {
  if (!company.name || !/^[A-Z0-9]{8}$/.test(company.number)) return;
  const rest = readRecent().filter((c) => c.number !== company.number);
  write([{ name: company.name, number: company.number }, ...rest].slice(0, MAX_RECENT));
}

export function clearRecent(): void {
  write([]);
}

/** For useSyncExternalStore: changes in this tab and in other tabs. */
export function subscribeRecent(onChange: () => void): () => void {
  try {
    window.addEventListener("storage", onChange);
    window.addEventListener(CHANGED, onChange);
    return () => {
      window.removeEventListener("storage", onChange);
      window.removeEventListener(CHANGED, onChange);
    };
  } catch {
    return () => {};
  }
}

export { parse as parseRecent };
