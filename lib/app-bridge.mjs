// The valley page inside the phone apps (docs/PICK_YOUR_PART.md). The apps keep the person's sign-in
// to themselves: the page never sees it. Invariants (tests in tests/app-bridge.test.mjs):
//  AB1 inside an app the page asks the app to make its requests, and the app allows only the
//      addresses in APP_PATHS, on its own service;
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
