const KEY = "system-lab:visited:v1";
/** The lesson opened most recently (the list above keeps the order of first visits). */
const LAST = "syslab.v1.last";

/** Lessons this browser has opened. A convenience only; missing or blocked storage just means nothing is ticked. */
export function readVisited(): Set<string> {
  try {
    const raw = window.localStorage.getItem(KEY);
    const list: unknown = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(list) ? list.filter((x): x is string => typeof x === "string") : []);
  } catch {
    return new Set();
  }
}

/** The lesson this browser opened last, if it remembers one: where "Continue" carries on from. */
export function readLast(): string | null {
  try {
    return window.localStorage.getItem(LAST);
  } catch {
    return null;
  }
}

export function markVisited(slug: string) {
  try {
    window.localStorage.setItem(LAST, slug);
    const s = readVisited();
    if (s.has(slug)) return;
    s.add(slug);
    window.localStorage.setItem(KEY, JSON.stringify([...s]));
  } catch {
    // Storage unavailable (private mode, blocked): progress simply isn't remembered.
  }
}

/** Forget which lessons this browser has opened. */
export function clearVisited() {
  try {
    window.localStorage.removeItem(KEY);
    window.localStorage.removeItem(LAST);
  } catch {
    // Nothing to clear.
  }
}
