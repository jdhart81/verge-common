// The towns whose landscape can be drawn, and which of them a co-op is for. A co-op that names its town
// gets its landscape without anyone asking for it (docs/LIVING_VALLEY.md). Invariants (tests in
// tests/valley-towns.test.mjs):
//  TW1 a town is known only from words that name both it and its state ("Waitsfield, Vermont",
//      "Columbia Falls and Teakettle Mountain, Montana"). A name alone is not enough: there is an
//      Arlington in many states. Where two are named, the first one written counts;
//      The words are matched loosely only for Vermont and the Flathead, whose lists were read by a
//      person. Anywhere else a town must be written out on its own before its state ("Boone, North
//      Carolina"), so that "Bay Area, California" is never taken for a town called Bay;
//  TW5 a browser carries only the short lists. The whole of the United States is known on the server
//      (lib/us-towns.mjs puts it in with `addTowns`), and a page asks for the names it needs;
//  TW2 only from the region the co-op itself wrote for people to read. Never from where a member's
//      land lies: a public co-op's valley would then tell strangers where that land is;
//  TW3 a steward's own choice of a place goes before the town in the region (LV1), and a reviewed
//      plan before both (VP2);
//  TW4 one valley, one co-op: a town's co-op is the one that names it, else one that shares its valley,
//      whether that is the same living valley or a reviewed one that the town lies in.
//      This person's own goes first, then a reviewed valley, then the most neighbors, then the oldest.
import vermont from '../content/vermont-towns.json' with { type: 'json' };
import flathead from '../content/flathead-towns.json' with { type: 'json' };

/** @typedef {{ name: string, state: string, label: string, place: readonly number[], size?: number, called?: string }} Town */
/** @type {{ state: string, short: string, towns: any[] }[]} */
const STATES = [
  { state: 'Vermont', short: 'VT', towns: vermont },
  { state: 'Montana', short: 'MT', towns: flathead },
];
/** The towns a browser knows by itself, as "Town, State" with the place its landscape is asked for. */
/** @type {readonly Town[]} */
export const TOWNS = Object.freeze(STATES.flatMap(({ state, towns }) => towns.map(([name, lon, lat]) => Object.freeze({ name, state, label: `${name}, ${state}`, place: Object.freeze([lon, lat]), size: 5 }))));
const plain = (text) => ` ${String(text ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/['’]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `;

/** TW5: every state with towns: its names as they are looked up, and whether they are matched loosely. */
const book = new Map(STATES.map(({ state, short }) => [state, { state, short, loose: new Map(), whole: new Map() }]));
for (const t of TOWNS) book.get(t.state).loose.set(plain(t.name).trim(), t);
let all = TOWNS;
/** WM7: towns of other countries, which the server reads from a file beside the ready landscapes and leaves here for every copy of this module. */
export const MORE_TOWNS = Symbol.for('vergecommon.more-towns');
let taken = null;
function more() { const now = globalThis[MORE_TOWNS]; if (now && now !== taken) { taken = now; addTowns(now); } }
/** What people call a town: without the province its name carries abroad ("Sutton, Quebec"). @param {{ name: string, called?: string }} town */
export const calledTown = (town) => town.called ?? town.name;
/** TW5: puts more towns in. A town that is there already stays as it was. @param {{ state: string, short: string, towns: Town[] }[]} states */
export function addTowns(states) {
  const more = [];
  for (const { state, short, towns } of states) {
    const at = book.get(state) ?? { state, short, loose: new Map(), whole: new Map() };
    book.set(state, at);
    for (const t of towns) { const name = plain(t.name).trim(); if (name && !at.loose.has(name) && !at.whole.has(name)) { at.whole.set(name, t); more.push(t); } }
  }
  if (more.length) { all = Object.freeze([...all, ...more]); search = null; }
}
export const allTowns = () => { more(); return all; };
/** The town with exactly this label. */
export function townOf(label) {
  more();
  const said = String(label ?? ''), cut = said.lastIndexOf(', '), at = book.get(said.slice(cut + 2)), name = plain(said.slice(0, Math.max(0, cut))).trim();
  const town = at?.loose.get(name) ?? at?.whole.get(name);
  return town?.label === said ? town : null;
}

/** TW1: the town a region names, or null. */
export function townIn(region) {
  if (typeof region !== 'string' || region.length > 200) return null;
  more();
  const exact = townOf(region.trim());
  if (exact) return exact;
  const text = plain(region);
  let best = null;
  const take = (at, name, town) => { if (!best || at < best.at || (at === best.at && name.length > best.length)) best = { at, length: name.length, town }; };
  for (const { state, short, loose, whole } of book.values()) {
    const word = plain(state), brief = new RegExp(`,\\s*${short}\\b`).test(region);
    let said = brief ? text.lastIndexOf(` ${short.toLowerCase()} `) : text.lastIndexOf(word);
    if (said >= 0 && !brief && state === 'Virginia' && text.slice(0, said + 1).endsWith(' west ')) said = -1;
    if (said < 0) continue;
    // The first one written, and the longer name where one holds the other ("Barre City").
    const words = text.slice(1, said).split(' ').filter(Boolean);
    let at = 0, found = false;
    for (let i = 0; i < words.length && !found && loose.size; at += words[i].length + 1, i++)
      for (let n = Math.min(6, words.length - i); n > 0; n--) { const name = words.slice(i, i + n).join(' '), town = loose.get(name); if (town) { take(at, name, town); found = true; break; } }
    if (found || !whole.size) continue;
    let from = 0;
    for (const part of region.split(/,|;|\/|&|\band\b/)) { const name = plain(part).trim(), town = whole.get(name); if (town) { const where = text.indexOf(` ${name} `, from); if (where >= 0 && where < said) { take(where, name, town); break; } } from = Math.max(from, text.indexOf(` ${name} `, from)); }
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
  const near = Array.isArray(at) && all.find((t) => plain(t.name) === plain(text) && Math.hypot((t.place[0] - at[0]) * Math.cos((at[1] * Math.PI) / 180), t.place[1] - at[1]) < 0.35);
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
let search = null;
/** The towns that fit what a person has typed so far, best first: names that start so, then the larger places. A state may follow, in full or as two letters. @param {string} typed @returns {Town[]} */
export function townsLike(typed, most = 6) {
  let text = plain(typed).trim();
  if (!text) return [];
  more();
  const two = /^(.+) ([a-z]{2})$/.exec(text), state = two && [...book.values()].find((s) => s.short.toLowerCase() === two[2]);
  if (state && /[,\s]\s*[A-Za-z]{2}\s*$/.test(typed)) text = `${two[1]} ${plain(state.state).trim()}`;
  search ??= all.map((t) => [plain(t.label).trim(), plain(t.name).trim(), t]);
  const plainText = two && !state ? null : two && plain(typed).trim(), out = [];
  for (const [label, name, t] of search) {
    const fits = (x) => (name === x ? 0 : label.startsWith(x) ? 1 : label.includes(` ${x}`) ? 2 : 3);
    const s = Math.min(fits(text), plainText && plainText !== text ? fits(plainText) : 3);
    if (s < 3) out.push([s, t]);
  }
  return out.sort((a, b) => a[0] - b[0] || (b[1].size ?? 0) - (a[1].size ?? 0) || a[1].label.localeCompare(b[1].label)).slice(0, most).map(([, t]) => t);
}
const apart = (t, [lon, lat]) => Math.hypot((t.place[0] - lon) * Math.cos((lat * Math.PI) / 180), t.place[1] - lat);
/** The town nearest to a place, when one is within about `within` degrees (0.18 is 20 km). @template {{ place: readonly number[] }} T @param {number[]} place @param {readonly T[]} towns @returns {T | null} */
export function townNear(place, towns, within = 0.18) {
  let best = null, least = within;
  for (const t of towns) { const d = apart(t, place); if (d < least) { least = d; best = t; } }
  return best;
}
/** The towns around a place, nearest first. @param {number[]} place @param {{ most?: number, within?: number }} [options] @returns {Town[]} */
export const townsNear = (place, { most = 40, within = 0.35 } = {}) => allTowns().map((t) => ({ d: apart(t, place), t })).filter(({ d }) => d < within).sort((a, b) => a.d - b.d).slice(0, most).map(({ t }) => t);
/** The towns inside a box (west, south, east, north), the larger first. @param {number[]} box @returns {Town[]} */
export const townsWithin = ([w, s, e, n], most = 60) => allTowns().filter(({ place: [x, y] }) => x > w && x < e && y > s && y < n).sort((a, b) => (b.size ?? 0) - (a.size ?? 0)).slice(0, most);
