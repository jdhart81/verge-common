// The valley page inside the phone apps (docs/PICK_YOUR_PART.md). The apps keep the person's sign-in
// to themselves: the page never sees it. Invariants (tests in tests/app-bridge.test.mjs):
//  AB1 inside an app the page asks the app to make its requests, and the app allows only the
//      addresses in APP_PATHS, on its own service;
//  AB3 what an app can do beyond asking is said by the app itself: window.vergeCan on iPhone, VergeApp.can() on Android. An app that
//      says nothing gets a page without that button;
//  AB4 'where' answers with the person's position once, after they press for it and the phone's own
//      question is answered. It goes to this page only, and the page sends it nowhere (OD3);
//  AB2 in a browser the page makes the same requests itself, and none of this is used.
export const APP_PATHS = Object.freeze(['/api/valley', '/api/valley/part', '/guide/valley']);

const waiting = new Map();
function send(message) {
  const text = JSON.stringify(message);
  if (window.webkit?.messageHandlers?.verge) window.webkit.messageHandlers.verge.postMessage(text);
  else if (window.VergeApp?.ask) window.VergeApp.ask(text);
  else return false;
  return true;
}
export const insideApp = () => typeof window !== 'undefined' && !!(window.webkit?.messageHandlers?.verge || window.VergeApp?.ask);
/** Things the app does on its own screens: sign in, invite a neighbor, share the valley. */
export const tellApp = (action, detail = {}) => send({ action, ...detail });

/** AB3 */
export function appCan(what) {
  if (!insideApp()) return false;
  const can = window.vergeCan ?? (typeof window.VergeApp?.can === 'function' ? String(window.VergeApp.can()).split(',') : []);
  return Array.isArray(can) && can.includes(what);
}
/** Whether "I am on my land now" can work here. */
export const canPlace = () => typeof window !== 'undefined' && (insideApp() ? appCan('where') : 'geolocation' in navigator);
/** AB4: the person's position as [longitude, latitude], or null when it is not to be had. @returns {Promise<[number, number] | null>} */
export function whereNow() {
  if (!insideApp()) return new Promise((ok) => navigator.geolocation.getCurrentPosition(({ coords }) => ok([coords.longitude, coords.latitude]), () => ok(null), { enableHighAccuracy: true, timeout: 15_000 }));
  return new Promise((ok) => {
    const done = (at) => { clearTimeout(late); window.vergeWhere = undefined; ok(Array.isArray(at) && at.length === 2 && at.every(Number.isFinite) && Math.abs(at[0]) <= 180 && Math.abs(at[1]) <= 90 ? at : null); };
    const late = setTimeout(() => done(null), 40_000);
    window.vergeWhere = done;
    tellApp('where');
  });
}

/**
 * AB1, AB2
 * @param {string} path
 * @param {{ method?: string, body?: unknown }} [options]
 * @returns {Promise<{ status: number, value: any }>}
 */
export async function ask(path, { method = 'GET', body } = {}) {
  if (!insideApp()) {
    const r = await fetch(path, { method, ...(body ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}) });
    return { status: r.status, value: await r.json().catch(() => ({})) };
  }
  window.vergeReply ??= (id, status, value) => { waiting.get(id)?.({ status, value: value ?? {} }); waiting.delete(id); };
  return new Promise((ok) => {
    const id = crypto.randomUUID();
    waiting.set(id, ok);
    send({ action: 'ask', id, path, method, body: body ? JSON.stringify(body) : null });
    setTimeout(() => { if (waiting.delete(id)) ok({ status: 0, value: {} }); }, 45_000);
  });
}
