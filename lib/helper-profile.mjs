// Business profiles: a local helper (a forester, a surveyor, a land trust) may list itself for the
// places it serves, for a flat monthly fee. This file holds the rules only; it stores nothing and
// collects nothing. Invariants (tests in tests/helper-profile.test.mjs):
//  HS1 a profile carries the public facts every listing needs (LH1) and the places it serves;
//  HS2 paying buys no position and no endorsement: offers are ordered by name alone, each says it
//      was listed by the business, and a profile has no rating, rank or badge;
//  HS3 a profile reaches a co-op's members only through the co-op's own review. It is offered to
//      stewards for their place; from there it is an ordinary suggestion (LH2);
//  HS4 only a profile whose fee is paid up is offered. A listing a co-op has already reviewed is
//      the co-op's record and is untouched when a profile lapses;
//  HS5 a business learns nothing about members: a profile and an offer hold no member, parcel,
//      request or co-op, and nothing here accepts one;
//  HS6 the fee is one flat configured amount for every kind of helper. A profile has no field for
//      the value of a job, and no fee is ever a share of one.
import { HELPER_KINDS, HELPER_KIND_LABELS, helperListing } from './local-helpers.mjs';

export const PROFILE_LIMITS = Object.freeze({ places: 20, countiesPerPlace: 30 });
export const BUSINESS_LABEL = 'Listed by this business';
export const OFFER_NOTICE = 'These businesses listed themselves for your area and pay a flat fee to be shown here. Payment buys no position and is not an endorsement. Nothing reaches your members until your co-op reviews a listing.';

const clean = (value, max) => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').slice(0, max) : '');
const same = (a, b) => a.toLowerCase() === b.toLowerCase();

// HS6: the fee exists only when the operator has set both values.
export function helperFeeConfig(env = {}) {
  const cents = Number(env.VERGE_HELPER_LISTING_MONTHLY_CENTS);
  const currency = String(env.VERGE_HELPER_LISTING_CURRENCY ?? '');
  if (!Number.isSafeInteger(cents) || cents < 1 || cents > 10_000_000) return null;
  if (!/^[A-Z]{3}$/.test(currency)) return null;
  return Object.freeze({ monthlyCents: cents, currency });
}

// HS1: the places a business serves. A place with no counties means the whole state.
function places(input) {
  if (!Array.isArray(input) || !input.length) throw new Error('Name at least one state or province you serve.');
  if (input.length > PROFILE_LIMITS.places) throw new Error(`List up to ${PROFILE_LIMITS.places} places.`);
  return input.map((place) => {
    const country = clean(place?.country, 2).toUpperCase();
    if (!/^[A-Z]{2}$/.test(country)) throw new Error('Give each place a two-letter country code.');
    const state = clean(place?.state, 80);
    if (!state) throw new Error('Name the state or province for each place.');
    const counties = place?.counties ?? [];
    if (!Array.isArray(counties) || counties.length > PROFILE_LIMITS.countiesPerPlace) throw new Error(`List up to ${PROFILE_LIMITS.countiesPerPlace} counties for a place.`);
    const named = counties.map((county) => clean(county, 80));
    if (named.some((county) => !county)) throw new Error('Name each county.');
    return { country, state, counties: named };
  });
}

/** HS1, HS6: a profile from what a business entered. Throws Error with a message for the business. */
export function helperProfile(input) {
  return { ...helperListing(input), places: places(input?.places) };
}

// HS4: paid up at `now` (ms).
export function profileCurrent(profile, now) {
  return Number.isSafeInteger(profile?.paidThrough) && profile.paidThrough >= now;
}

function serves(profile, place) {
  return (profile.places ?? []).some((served) =>
    same(served.country, place.country) && same(served.state, place.state) &&
    (!served.counties.length || served.counties.some((county) => same(county, place.county))));
}

/** HS2, HS3, HS4, HS5: what a steward is shown for one place. `place` is {country, state, county}. */
export function offersForPlace(profiles, place, now) {
  const country = clean(place?.country, 2).toUpperCase(), state = clean(place?.state, 80), county = clean(place?.county, 80);
  if (!country || !state || !county) return [];
  return (profiles ?? [])
    .filter((profile) => profileCurrent(profile, now) && HELPER_KINDS.includes(profile.kind) && serves(profile, { country, state, county }))
    .map(({ id, name, kind, about, serves: area, website, email, phone, sourceUrl }) => ({ id, name, kind, kindLabel: HELPER_KIND_LABELS[kind], about, serves: area, website, email, phone, sourceUrl, label: BUSINESS_LABEL }))
    .sort((a, b) => (a.name.toLowerCase() < b.name.toLowerCase() ? -1 : a.name.toLowerCase() > b.name.toLowerCase() ? 1 : a.id < b.id ? -1 : 1));
}

/** HS3: the payload a steward sends as an ordinary `suggest_helper`; a second steward then reviews it. */
export function suggestionFromOffer(offer) {
  const { name, kind, about, serves: area, website, email, phone, sourceUrl } = offer;
  return helperListing({ name, kind, about, serves: area, website, email, phone, sourceUrl });
}
