// A count for every step of the try and the short start, so the weekly counts show where people
// stop. The browser says which step was reached; the server adds one to that step's count for
// the day. Invariants (tests in tests/step-counts.test.mjs and tests/selfhost-gateway.test.mjs):
//  SC1 fixed keys only, frozen, in the order of the funnel: try-seen, map, zoom-hint,
//      first-corner, too-big, shape-ready, keep, qs-shown, qs-done. try-seen is sent from the
//      browser after the page has started, so link previews and crawlers that run no script are
//      not counted;
//  SC2 each key is sent at most once per page load, with navigator.sendBeacon, or fetch with
//      keepalive when there is none. Fire and forget: a failed or missing endpoint never shows an
//      error, never delays the page and never changes what the person sees;
//  SC3 the request carries the key and nothing else: no cookie is read or set, and no co-op id,
//      outline, coordinates, user id or address is sent. The server keeps only (key, day, +1) in
//      link_visits, exactly as VG5 does for tries;
//  SC4 POST /count/step is answered by the gateway before authentication, next to the VG5 count,
//      and never forwarded to the app. Other methods get 405, a body over STEP_MAX_BYTES gets 413,
//      a key not in STEP_KEYS gets 204 and is not stored, and at most STEP_DAILY_CAP are stored
//      per key per day. It sits behind the gateway's per-client request limit;
//  SC5 a signed-in visitor is counted the same way; no identity is used;
//  SC6 the weekly counts gain `steps`: this week's count for each key, in STEP_KEYS order, zero
//      when absent. Step keys never appear in linkVisits or tries; for one co-op, steps is null;
//  SC7 the VG5 count of GET /try/ is unchanged, so week-on-week numbers still compare.

export const STEP_KEYS = Object.freeze({
  seen: 'step:try-seen',
  map: 'step:map',
  zoomHint: 'step:zoom-hint',
  corner: 'step:first-corner',
  tooBig: 'step:too-big',
  shape: 'step:shape-ready',
  keep: 'step:keep',
  qsShown: 'step:qs-shown',
  qsDone: 'step:qs-done',
});
export const STEP_PATH = '/count/step';
export const STEP_MAX_BYTES = 64;
export const STEP_DAILY_CAP = 2000;

const KNOWN = new Set(Object.values(STEP_KEYS));

/** SC1: whether a value is one of the fixed keys. */
export const isStepKey = (key) => typeof key === 'string' && KNOWN.has(key);

/**
 * SC2: send one key, fire and forget. Only the key is in the body. Never throws, never waits.
 * `nav` and `fetcher` are the browser's, passed in so the behavior can be tested.
 */
export function sendStep(key, nav = globalThis.navigator, fetcher = globalThis.fetch) {
  if (!isStepKey(key)) return false;
  try {
    if (typeof nav?.sendBeacon === 'function' && nav.sendBeacon(STEP_PATH, key)) return true;
  } catch {
    // fall through to fetch
  }
  try {
    if (typeof fetcher !== 'function') return false;
    const pending = fetcher(STEP_PATH, {
      method: 'POST',
      body: key,
      keepalive: true,
      credentials: 'omit',
      headers: { 'content-type': 'text/plain' },
    });
    pending?.catch?.(() => {});
    return true;
  } catch {
    return false;
  }
}

/** SC2: a sender that passes each key on at most once; returns whether this call sent it. */
export function stepGuard(send = sendStep) {
  const sent = new Set();
  return (key) => {
    if (!isStepKey(key) || sent.has(key)) return false;
    sent.add(key);
    try {
      send(key);
    } catch {
      // SC2: nothing the person sees changes
    }
    return true;
  };
}

/** SC2: the page's own guard. A module lives as long as the page, so this is once per load. */
export const countStep = stepGuard();
