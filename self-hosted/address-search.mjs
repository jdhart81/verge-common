// Finds a street address in the United States (docs/FRONT_DOOR.md, AD1 to AD4). Invariants (tests
// in tests/address-search.test.mjs):
//  AD1 an address is looked up only when a person presses for it, never while they type;
//  AD2 it comes in the body of the request, so it is in no address bar and no access log. This server
//      asks the US Census Bureau where it is, keeps neither the words nor the place, and writes
//      neither to a log. The Bureau sees this server, not the person;
//  AD3 the answer is a few matches: the address as the Bureau writes it, its place, and the town
//      whose landscape holds it;
//  AD4 a quiet Bureau is said in plain words, and town names and the map work without it.
import { townsNear } from '../lib/valley-towns.mjs';
import '../lib/us-towns.mjs';
import { planHolds } from '../lib/valley-plan.mjs';

export const ADDRESS_PATH = '/api/valley/address';
const ASK = 'https://geocoding.geo.census.gov/geocoder/locations/onelineaddress';
const QUIET = 'The address finder is not answering. Type your town, or find your land on the map.';
const STREET = /^(?=.*\d)(?=.*\p{L}{2})[\p{L}\d\s.,#'’/&-]{5,120}$/u;
const wrong = (message, status) => Object.assign(new Error(message), { status });

/** "4359 MAIN ST, WAITSFIELD, VT, 05673" as people write it. */
export function tidyAddress(text) {
  const parts = String(text).split(',').map((p) => p.trim()).filter(Boolean);
  const zip = /^\d{5}$/.test(parts.at(-1) ?? '') ? parts.pop() : '', state = /^[A-Z]{2}$/.test(parts.at(-1) ?? '') ? parts.pop() : '';
  const nice = parts.map((p) => p.toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase()));
  return [...nice, [state, zip].filter(Boolean).join(' ')].filter(Boolean).join(', ').slice(0, 140);
}

export function createAddressSearch({ fetchImpl = fetch, ready = null, near = townsNear } = {}) {
  async function townFor(place) {
    const towns = near(place), plan = towns.length ? await ready?.holding(place).catch(() => null) : null;
    const town = (plan && towns.find((t) => planHolds(plan, t.place))) ?? towns[0];
    return town ? { name: town.name, state: town.state, label: town.label, place: town.place } : null;
  }
  return {
    async find(typed) {
      const text = String(typed ?? '').trim().replace(/\s+/g, ' ');
      if (!STREET.test(text)) throw wrong('Type a street address with its town and state.', 400);
      let found;
      try {
        const answer = await fetchImpl(`${ASK}?${new URLSearchParams({ address: text, benchmark: 'Public_AR_Current', format: 'json' })}`, { signal: AbortSignal.timeout(12_000), redirect: 'error' });
        if (!answer.ok) throw new Error('quiet');
        found = (await answer.json())?.result?.addressMatches;
      } catch { throw wrong(QUIET, 503); }
      if (!Array.isArray(found)) throw wrong(QUIET, 503);
      const out = new Map();
      for (const m of found.slice(0, 8)) {
        const place = [m?.coordinates?.x, m?.coordinates?.y].map((v) => Math.round(Number(v) * 1e5) / 1e5), label = tidyAddress(m?.matchedAddress ?? '');
        if (label && place.every(Number.isFinite) && Math.abs(place[0]) <= 180 && Math.abs(place[1]) <= 90 && !out.has(label) && out.size < 5) out.set(label, { label, place, town: await townFor(place) });
      }
      return { addresses: [...out.values()] };
    },
  };
}

/** The gateway's part. Anyone may ask, signed in or not: nothing is written. */
export async function handleAddress({ req, search, client, readBody, json, rateLimit }) {
  if (req.method !== 'POST') return json(405, { error: 'Not allowed.' });
  if (!rateLimit(`address:${client}`, 20, 10 * 60_000) || !rateLimit('address:global', 300, 60_000)) return json(429, { error: 'Too many addresses at once. Wait a few minutes, or type your town.' });
  try {
    return json(200, await search.find(JSON.parse((await readBody(req, 2000)).toString('utf8'))?.address));
  } catch (e) {
    if (!Number.isInteger(e?.status)) return json(400, { error: 'Type a street address with its town and state.' });
    return json(e.status, { error: e.message });
  }
}
