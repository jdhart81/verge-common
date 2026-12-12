// The neighbor-to-neighbor loop: a visitor tries a sketch of their own woods with no account,
// joins the co-op they came from with that land, and shows the next neighbor the same two-minute
// try. Pure. Invariants (tests in tests/viral-loop.test.mjs):
//  VG1 a try can start from a public co-op: /try/?coop=<id>. Only a well-formed co-op id is read
//      from the address; anything else is a plain try. The co-op's name comes from its public
//      page, never from the address;
//  VG2 after a sketch from a co-op, the visitor is offered "Join <co-op> with this land". It keeps
//      only the outline, in that browser tab, and goes to sign-up, which comes back to the co-op's
//      public page; nothing about the land is sent before sign-up;
//  VG3 after any sketch, "Show a neighbor" gives ready words and a link to the same try (from the
//      same co-op, if any). The words name only the co-op and the link: no land, place, size or
//      person. The app sends and posts nothing; the visitor shares it themselves;
//  VG4 every public co-op page offers "Try it on your woods" leading to its own try;
//  VG5 the site counts tries per day, how many came from a shared link and how many started
//      from a co-op page: one number per kind per day. No cookie, address, browser or person is
//      kept, and the counts never hold a co-op id or anything from the address but the kind.
//  VG6 an agent asking what VergeCommon can do is given the try page as the one next step for a
//      person who owns woods (mcp/server.mjs, vergecommon_capabilities: for_a_landowner).

export const TRY_PATH = '/try/';
export const FROM_SHARE = 'share';
export const FUNNEL_KEYS = Object.freeze({ plain: 'try', share: 'try:share', coop: 'try:coop' });
const COOP_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** VG1: the co-op a try starts from, or '' for a plain try. */
export function coopFromSearch(search) {
  try {
    const id = new URLSearchParams(String(search ?? '')).get('coop') ?? '';
    return COOP_ID.test(id) ? id : '';
  } catch {
    return '';
  }
}

/** VG1, VG3, VG4: the address of a try, from a co-op or not, shared or not. */
export function tryPath({ coopId = '', shared = false } = {}) {
  const q = new URLSearchParams();
  if (COOP_ID.test(coopId)) q.set('coop', coopId);
  if (shared) q.set('from', FROM_SHARE);
  const s = q.toString();
  return s ? `${TRY_PATH}?${s}` : TRY_PATH;
}

/** VG2: sign-up that comes back to the co-op's public page (where Join is). */
export function joinWithLandPath(coopId) {
  if (!COOP_ID.test(String(coopId ?? ''))) throw new Error('Choose a public co-op first.');
  const back = `/network/?coop=${coopId}`;
  return `/account?mode=register&returnTo=${encodeURIComponent(back)}`;
}

const clean = (value, max) =>
  String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);

/** VG2: the button's words. */
export const joinWithLandLabel = (coopName) => `Join ${clean(coopName, 80) || 'this co-op'} with this land`;

/**
 * VG3: what a visitor sends a neighbor. `origin` is the site; `coopName` the public name, if the
 * try started from a co-op.
 */
export function neighborWords({ origin, coopId = '', coopName = '' }) {
  const base = new URL(origin);
  const local = base.hostname === 'localhost' || base.hostname === '127.0.0.1';
  if (base.protocol !== 'https:' && !local) throw new Error('Sharing needs an https site address.');
  const url = `${base.origin}${tryPath({ coopId, shared: true })}`;
  const name = clean(coopName, 80);
  const text = name
    ? `I just sketched where old woods could grow back on my land, with ${name}. It takes two minutes and needs no account. Try yours: ${url}`
    : `I just sketched where old woods could grow back on my land. It takes two minutes and needs no account. Try yours: ${url}`;
  return { title: name ? `Old woods with ${name}` : 'Old woods on your land', text, url };
}

/**
 * VG5: which count a request adds to, or null. Only GET of the try page counts; the kind is read
 * from the address and nothing else from it is kept.
 */
export function funnelKey(method, pathname, search) {
  if (method !== 'GET' || (pathname !== '/try' && pathname !== TRY_PATH)) return null;
  const q = new URLSearchParams(String(search ?? ''));
  if (q.get('from') === FROM_SHARE) return FUNNEL_KEYS.share;
  if (coopFromSearch(search)) return FUNNEL_KEYS.coop;
  return FUNNEL_KEYS.plain;
}
