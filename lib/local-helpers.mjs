// Local helpers: the people a co-op hires or works with to make conservation last. A land trust, an
// attorney who records easements, a forester, a surveyor, a nursery. VergeCommon connects a
// landowner to them; it is not a law service and writes no easement. Invariants:
//  LH1 a helper is a business or public office with public contact details and the public page the
//      listing came from; nothing is listed without that page;
//  LH2 any active member may suggest a helper; members see it only after a steward other than
//      the one who suggested it has reviewed it;
//  LH3 a listing is not an endorsement: no ratings, no ranking, and every view carries the notice
//      that the landowner hires the helper directly;
//  LH4 asking a helper about a parcel is the landowner's act: only the member who recorded the
//      parcel may ask about it, and only that member sees the request;
//  LH6 a plan names its state, county and town and says its rules were not checked; never that it is lawful;
//  LH5 asking sends nothing. The request is a private note of who was asked and how it went; any
//      plan or boundary reaches a helper only when the landowner sends it.
export const HELPER_KINDS = Object.freeze(['land_trust', 'attorney', 'forester', 'surveyor', 'nursery', 'contractor', 'conservation_district', 'town_office', 'carbon_program', 'verifier', 'other']);
export const HELPER_KIND_LABELS = Object.freeze({
  land_trust: 'Land trust', attorney: 'Attorney', forester: 'Forester', surveyor: 'Surveyor', nursery: 'Nursery',
  contractor: 'Planting or forestry contractor', conservation_district: 'Conservation district', town_office: 'Town office',
  carbon_program: 'Carbon or stewardship program', verifier: 'Forest inventory or verification', other: 'Other',
});
export const HELP_STATUSES = Object.freeze(['asked', 'in_touch', 'hired', 'closed']);
export const HELPER_LIMITS = Object.freeze({ helpers: 200, suggestionsPerMember: 20, requests: 500, requestsPerMember: 30 });
export const HELPER_NOTICE = 'These are local people and organizations your co-op has listed. You contact and hire them yourself. VergeCommon does not give legal advice, does not write easements, does not issue carbon credits and does not recommend one helper over another.';

const clean = (value, max) => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').slice(0, max) : '');

export function publicUrl(value) {
  let url;
  try { url = new URL(String(value ?? '')); } catch { return null; }
  if (url.protocol !== 'https:' || url.username || url.password || !url.hostname.includes('.')) return null;
  return url.href.slice(0, 300);
}

// LH1: a helper listing from a member's suggestion. Throws Error with a message for the member.
export function helperListing(input) {
  const name = clean(input?.name, 120);
  if (!name) throw new Error('Name the organization or office.');
  if (!HELPER_KINDS.includes(input?.kind)) throw new Error(`Choose what kind of helper this is: ${HELPER_KINDS.join(', ')}.`);
  const sourceUrl = publicUrl(input?.sourceUrl);
  if (!sourceUrl) throw new Error('Give the public web page this listing comes from (https).');
  const email = clean(input?.email, 200);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('That email address does not look right.');
  const phone = clean(input?.phone, 40);
  if (phone && !/^[0-9+().\-\s]{7,40}$/.test(phone)) throw new Error('That phone number does not look right.');
  const website = input?.website ? publicUrl(input.website) : null;
  if (input?.website && !website) throw new Error('The website must be an https address.');
  return { name, kind: input.kind, about: clean(input?.about, 300), serves: clean(input?.serves, 120), website, email: email || null, phone: phone || null, sourceUrl };
}

// LH2, LH3: what one member sees of the directory. A listing that is waiting for review says
// whether the viewer suggested it, so a steward knows which they may review; a reviewed listing
// carries no author.
export function helpersForViewer(helpers, { userId, steward }) {
  return (helpers ?? [])
    .filter((helper) => helper.status === 'reviewed' || (helper.status === 'submitted' && (steward || helper.createdBy === userId)))
    .map(({ id, name, kind, about, serves, website, email, phone, sourceUrl, status, createdAt, createdBy }) => ({ id, name, kind, kindLabel: HELPER_KIND_LABELS[kind], about, serves, website, email, phone, sourceUrl, status, createdAt, ...(status === 'submitted' ? { mine: createdBy === userId } : {}) }));
}

// LH4: a member sees only the requests they made.
export function requestsForViewer(requests, userId) {
  return (requests ?? []).filter((request) => request.createdBy === userId);
}

// LH6: where a plan sits, in words, for the landowner. The place comes from the site service's
// private record (a U.S. Census lookup). The app never says a plan is lawful; it says whose rules
// apply and that the co-op's helpers know them.
export function jurisdictionNotice(jurisdiction) {
  const part = (key) => (typeof jurisdiction?.[key]?.name === 'string' ? jurisdiction[key].name.trim().slice(0, 80) : '');
  const [town, county, state] = [part('locality'), part('county'), part('state')];
  if (!county || !state) return null;
  const place = [town, county, state].filter(Boolean).join(', ');
  return {
    place,
    town: town || null,
    county,
    state,
    lines: [
      `This plan is for land in ${place}.`,
      'Town, county, state and federal rules can limit where and what you plant. VergeCommon has not checked this plan against them.',
      'Your co-op\'s local helpers know these rules. Ask one before you plant or record anything on a deed.',
    ],
  };
}
