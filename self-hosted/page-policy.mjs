// A Content-Security-Policy for the app's own pages, on trial. The account pages the gateway
// writes itself already carry a strict policy; the pages the app renders carried none. Invariants
// (tests in tests/page-policy.test.mjs):
//  SP1 on trial by default: the header is content-security-policy-report-only, so a page that
//      breaks the policy still works and the browser only reports it. VERGE_PAGE_POLICY=enforce
//      makes it binding, and 0 turns it off;
//  SP2 it goes on HTML pages only, and never replaces a policy a response already carries;
//  SP3 scripts, frames, forms, plugins and the base address are held to this site. The only
//      other hosts named are the ones the app's maps already use, for pictures and requests;
//  SP4 the hosts named are exactly those the app's own code names, so a new outside service
//      cannot be added to a screen without this list, and its test, changing.
export const MAP_HOSTS = Object.freeze(['https://tiles.openfreemap.org', 'https://basemap.nationalmap.gov']);
// The Amazon entry is the public Terrain Tiles bucket alone (lib/public-elevation.mjs), not all of Amazon S3.
// The Esri entry is Vermont's public parcel and road maps alone (lib/public-parcels.mjs,
// lib/forest-layers.mjs): that one organisation's folder on Esri's shared host, not the whole
// host. The last is the Vermont Agency of Natural Resources' open-data folder alone (habitat blocks).
export const DATA_HOSTS = Object.freeze([...MAP_HOSTS, 'https://hydro.nationalmap.gov', 'https://elevation-tiles-prod.s3.amazonaws.com', 'https://services1.arcgis.com/BkFxaEFNwHqX3tAw/', 'https://anrmaps.vermont.gov/arcgis/rest/services/Open_Data/']);

export const PAGE_POLICY = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",                    // the framework writes inline start-up scripts; no outside script may load
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${MAP_HOSTS.join(' ')}`,
  `connect-src 'self' ${DATA_HOSTS.join(' ')}`,
  "font-src 'self' data:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  // BP9: the app's "See Design and Manage Pro" form is redirected to Stripe's checkout
  "form-action 'self' https://checkout.stripe.com https://billing.stripe.com",
  "frame-ancestors 'none'",
].join('; ');

/** SP1: the header name for this environment, or null when the policy is off. */
export function policyHeader(env = process.env) {
  const mode = String(env.VERGE_PAGE_POLICY ?? '').trim().toLowerCase();
  if (mode === '0' || mode === 'off') return null;
  return mode === 'enforce' ? 'content-security-policy' : 'content-security-policy-report-only';
}

/** SP2: put the policy on a response about to be sent. `res` has getHeader and setHeader. */
export function applyPagePolicy(res, env = process.env) {
  const name = policyHeader(env);
  if (!name) return false;
  if (!String(res.getHeader('content-type') ?? '').toLowerCase().startsWith('text/html')) return false;
  if (res.getHeader('content-security-policy') || res.getHeader('content-security-policy-report-only')) return false;
  res.setHeader(name, PAGE_POLICY);
  return true;
}
