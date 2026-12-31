// The valley link: a short address for a public co-op, such as vergecommon.com/v/mad-river,
// that a member can type from a Front Porch Forum post, a notice in the library or a card.
// Invariants (tests in tests/valley-link.test.mjs; see docs/GROWTH.md):
//  VL1 a steward sets it, a steward clears it; nobody else. It is 3 to 40 lowercase letters,
//      digits and single hyphens, starting and ending with a letter or digit, and not a word
//      the site keeps for itself;
//  VL2 one co-op per link: the server refuses a link another co-op holds;
//  VL3 it opens only a public co-op. A private, archived or restricted co-op's link, an unknown
//      link and a malformed one all answer the same 404;
//  VL4 it leads to the co-op's landscape for a person in a browser (SN1 in lib/second-neighbor.mjs),
//      to its public page for anything else, and nowhere else;
//  VL5 a visit is counted as one number per link per day. No cookie is set or read, and no
//      address, browser or person is stored;
//  VL6 the public page and the invite card show the short link when the co-op has one.
export const LINK_PREFIX = '/v/';
export const LINK_PATTERN = /^[a-z0-9](?:[a-z0-9]|-(?!-)){1,38}[a-z0-9]$/;
export const RESERVED_LINKS = Object.freeze(
  new Set([
    'admin', 'api', 'app', 'account', 'billing', 'coop', 'help', 'join', 'login',
    'network', 'pro', 'privacy', 'share', 'signin', 'support', 'terms', 'try',
    'vergecommon', 'viridis', 'woodland', 'workspace',
  ]),
);
export const LINK_TAKEN = 'Another co-op already uses that link. Try another.';
export const LINK_HELP =
  'A short address for your public page, such as vergecommon.com/v/mad-river. Letters, numbers and hyphens; 3 to 40 characters.';

/** VL1: the link as stored, '' to clear it, or an Error message for a bad one. */
export function cleanLink(value) {
  const link = String(value ?? '').trim().toLowerCase();
  if (link === '') return { link: '' };
  if (!LINK_PATTERN.test(link))
    return { error: 'Use 3 to 40 letters, numbers and single hyphens, starting and ending with a letter or number.' };
  if (RESERVED_LINKS.has(link)) return { error: 'That word is kept for the site. Try another.' };
  return { link };
}

/** The link named by a request path, or null (VL3: anything else is the same 404). */
export function linkFromPath(pathname) {
  if (typeof pathname !== 'string' || !pathname.startsWith(LINK_PREFIX)) return null;
  const rest = pathname.slice(LINK_PREFIX.length).replace(/\/$/, '');
  const { link, error } = cleanLink(rest);
  return !error && link && link === rest ? link : null;
}

export const linkUrl = (origin, link) => `${new URL(origin).origin}${LINK_PREFIX}${link}`;
/** VL6: what a person types: the host and path, no scheme. */
export const linkWords = (origin, link) => `${new URL(origin).host}${LINK_PREFIX}${link}`;
/** VL4: where a link leads. */
export const publicPagePath = (coopId) => `/network/?coop=${encodeURIComponent(coopId)}`;
