// The towns whose valley can be drawn, and which of them a co-op is for. A co-op that names its town
// gets its valley without anyone asking for it (docs/LIVING_VALLEY.md). Invariants (tests in
// tests/valley-towns.test.mjs):
//  TW1 a town is known only from words that name both it and its state ("Waitsfield, Vermont",
//      "Columbia Falls and Teakettle Mountain, Montana"). A name alone is not enough: there is an
//      Arlington in many states. Where two are named, the first one written counts;
//  TW2 only from the region the co-op itself wrote for people to read. Never from where a member's
//      land lies: a public co-op's valley would then tell strangers where that land is;
//  TW3 a steward's own choice of a place goes before the town in the region (LV1), and a reviewed
//      plan before both (VP2);
//  TW4 one valley, one co-op: a town's co-op is the one that names it, else one that shares its valley,
//      whether that is the same living valley or a reviewed one that the town lies in.
//      This person's own goes first, then a reviewed valley, then the most neighbors, then the oldest.
import vermont from '../content/vermont-towns.json' with { type: 'json' };
import flathead from '../content/flathead-towns.json' with { type: 'json' };

/** @type {{ state: string, short: string, towns: any[] }[]} */
const STATES = [
  { state: 'Vermont', short: 'VT', towns: vermont },
  { state: 'Montana', short: 'MT', towns: flathead },
];
/** Every town, as "Town, State" with the place its valley is asked for. */
/** @type {readonly { name: string, state: string, label: string, place: readonly number[] }[]} */
export const TOWNS = Object.freeze(STATES.flatMap(({ state, towns }) => towns.map(([name, lon, lat]) => Object.freeze({ name, state, label: `${name}, ${state}`, place: Object.freeze([lon, lat]) }))));
const plain = (text) => ` ${String(text ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/['’]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `;

/** TW1: the town a region names, or null. */
export function townIn(region) {
  if (typeof region !== 'string' || region.length > 200) return null;
  const text = plain(region);
  let best = null;
  for (const { state, short } of STATES) {
    const said = new RegExp(`,\\s*${short}\\b`).test(region) ? text.lastIndexOf(` ${short.toLowerCase()} `) : text.lastIndexOf(plain(state));
    if (said < 0) continue;
    for (const town of TOWNS) {
      if (town.state !== state) continue;
      const name = plain(town.name), at = text.indexOf(name);
      if (at < 0 || at >= said) continue;
      // The first one written, and the longer name where one holds the other ("Barre City").
      if (!best || at < best.at || (at === best.at && name.length > best.length)) best = { at, length: name.length, town };
    }
  }
  return best?.town ?? null;
}
/**
 * TW1: what a person typed as their town, with the state added when they left it out and the land they
 * drew lies near a town of that name. `short` is the town alone, for a co-op's name.
 */
export function townWords(typed, at) {
  const text = String(typed ?? '').trim(), named = townIn(text);
  if (named) return { region: text, short: plain(text) === plain(named.label) || text.replace(/,\s*[A-Z]{2}$/, '') !== text ? named.name : text };
  const near = Array.isArray(at) && TOWNS.find((t) => plain(t.name) === plain(text) && Math.hypot((t.place[0] - at[0]) * Math.cos((at[1] * Math.PI) / 180), t.place[1] - at[1]) < 0.35);
  return near ? { region: near.label, short: text } : { region: text, short: text };
}
/** TW3: where a co-op's own valley is: what a steward chose, else the town its region names. */
export function valleyPlaceOf(state) {
  if (state?.livingValley?.place) return state.livingValley;
  const town = townIn(state?.region);
  return town ? { place: [...town.place].map((v) => Math.round(v * 100) / 100), town: town.label } : null;
}
/**
 * TW4: which co-op a person who asked for a town is taken to, or null when there is none.
 * @param {{ id: string, region: string, slug: string | null, reviewed: boolean, members: number, created: number, mine: boolean, holds?: boolean }[]} coops
 * @param {{ label?: string, slug?: string | null }} [wanted] with neither, the best of them all
 */
export function bestValleyCoop(coops, { label, slug } = {}) {
  const names = (c) => !!label && townIn(c.region)?.label === label;
  const fits = label ? coops.filter((c) => names(c) || (!!slug && c.slug === slug) || c.holds === true) : coops;
  return [...fits].sort((a, b) => Number(b.mine) - Number(a.mine) || Number(names(b)) - Number(names(a)) || Number(b.reviewed) - Number(a.reviewed) || b.members - a.members || a.created - b.created)[0] ?? null;
}
/** The towns that fit what a person has typed so far, best first. */
export function townsLike(typed, most = 6) {
  const text = plain(typed).trim();
  if (!text) return [];
  const score = (t) => { const name = plain(t.label).trim(); return name.startsWith(text) ? 0 : name.includes(` ${text}`) ? 1 : 2; };
  return TOWNS.map((t) => [score(t), t]).filter(([s]) => s < 2).sort((a, b) => a[0] - b[0] || a[1].name.localeCompare(b[1].name)).slice(0, most).map(([, t]) => t);
}
/** The town nearest to a place, when one is within about 20 km. Worked out on the device: the place goes nowhere. */
export function townNear([lon, lat]) {
  const far = (t) => Math.hypot((t.place[0] - lon) * Math.cos((lat * Math.PI) / 180), t.place[1] - lat);
  const best = TOWNS.reduce((a, b) => (far(b) < far(a) ? b : a));
  return far(best) < 0.18 ? best : null;
}
