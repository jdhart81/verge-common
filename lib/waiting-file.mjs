// A corridor map that arrived from another tool, waiting for the woodland editor.
// The page that receives it is public and the editor is behind sign-in, so the file has to wait.
// Invariants (tests in tests/file-arrival.test.mjs; see docs/WOODLAND.md):
//  WF1 it waits in this browser tab alone (sessionStorage): closing the tab removes it, no other
//      tab or person's session reads it, and it is never sent to VergeCommon by waiting;
//  WF2 it waits one hour at most, and is removed as soon as it is used or turned down;
//  WF3 using it puts it in the draft as an upload does. Saving and review stay separate steps.
const KEY = 'vergecommon-waiting-file';
export const WAIT_MS = 3_600_000;
export const WAITING_MAX = 900_000;

const readers = new Set();
/** Tells a screen when the waiting file changes. Returns the way to stop. */
export function onWaitingChange(reader) {
  readers.add(reader);
  return () => readers.delete(reader);
}
const changed = () => readers.forEach((reader) => reader());

/** Keep a file. Returns false when this browser will not hold it. */
export function keepWaiting({ name, text, from }, store = globalThis.sessionStorage, now = Date.now()) {
  try {
    store.setItem(KEY, JSON.stringify({ name, text, from, at: now }));
    changed();
    return true;
  } catch {
    return false;
  }
}

/** The file that is waiting, or null. A stale or damaged one is removed. */
export function waitingFile(store = globalThis.sessionStorage, now = Date.now()) {
  try {
    const kept = JSON.parse(store.getItem(KEY) ?? 'null');
    if (!kept) return null;
    const sound = ['name', 'text', 'from'].every((k) => typeof kept[k] === 'string') && Number.isFinite(kept.at);
    if (sound && now >= kept.at && now - kept.at < WAIT_MS) return { name: kept.name, text: kept.text, from: kept.from };
    store.removeItem(KEY);
  } catch {
    try { store.removeItem(KEY); } catch { /* it kept nothing */ }
  }
  return null;
}

export function dropWaiting(store = globalThis.sessionStorage) {
  try {
    store.removeItem(KEY);
  } catch {
    // A browser that refuses storage kept nothing.
  }
  changed();
}
