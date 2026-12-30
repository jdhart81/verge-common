// One look and one vocabulary across the app. Invariants (tests in tests/ui-consistency.test.mjs):
//  UC1 every page outside the home page shows the same header (components/site-chrome.tsx):
//      the logo, then MAIN_NAV in this order, then the account link. The home page keeps its
//      translated header with the same words;
//  UC2 every page outside the home page and the full-screen account sign-in ends with the same
//      footer;
//  UC3 the product is written "VergeCommon" wherever a person reads it;
//  UC4 signing in is "Sign in" everywhere (never "Log in"), and the account link is "Your
//      account" once signed in. A page that cannot tell says "Account", which is true for both;
//  UC5 a value from the records is shown in plain words (plainLabel), never as a raw code such as
//      "members" or "ecohedge";
//  UC6 every co-op tab opens with the same header: the tab's name as the eyebrow, one title and
//      one line (TAB_INTRO in lib/tab-intro.mjs);
//  UC7 headings, eyebrows, card titles and the primary color come from app/globals.css, and the
//      gateway's own pages (account, updates) use the same primary color, text color and nav.

export const BRAND = 'VergeCommon';

/** UC1: the main navigation, in order. */
export const MAIN_NAV = Object.freeze([
  Object.freeze({ href: '/home/', label: 'Home' }),
  Object.freeze({ href: '/landscape/', label: 'Landscape' }),
  Object.freeze({ href: '/network/', label: 'Find a co-op' }),
  Object.freeze({ href: '/workspace/', label: 'My co-ops' }),
  Object.freeze({ href: '/app/', label: 'Get the app' }),
]);

/** UC4: the account link's words. */
export const SIGN_IN = 'Sign in';
export const YOUR_ACCOUNT = 'Your account';
export const ACCOUNT = 'Account';
export const accountLabel = (signedIn) => (signedIn === false ? SIGN_IN : signedIn === true ? YOUR_ACCOUNT : ACCOUNT);

/** UC7: the shared colors, for pages the gateway draws itself. */
export const COLORS = Object.freeze({
  primary: '#17513b',
  text: '#142d24',
  muted: '#516359',
  background: '#f7f9f6',
  border: '#c9d4cb',
});

// UC5: words for values that do not read well on their own.
const PLAIN = Object.freeze({
  members: 'Members only',
  public: 'Public',
  private: 'Private',
  archived: 'Archived',
  ecohedge: 'EcoHedge',
  grassland: 'Grassland & meadow (pollinators)',
  woodland: 'Woodland (DFM corridors)',
  nonprofit: 'Nonprofit',
  square_metres: 'Square metres',
  usd: 'USD',
});

/** UC5: a record's value in plain words. Unknown values are sentence-cased with spaces. */
export function plainLabel(value) {
  const s = String(value ?? '');
  if (Object.hasOwn(PLAIN, s)) return PLAIN[s];
  const spaced = s.replaceAll('_', ' ').trim();
  return spaced ? spaced[0].toUpperCase() + spaced.slice(1) : '';
}
