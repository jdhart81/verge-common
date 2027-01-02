// Follows the water of a landscape down to the sea (docs/TO_THE_SEA.md). Pure. Invariants (tests in
// tests/to-the-sea.test.mjs):
//  TS1 the way down is the US Geological Survey's own: each small watershed names the one below it,
//      and its river and outlet are those of the stream that drains the most land there;
//  TS2 it starts where the water leaves the landscape, not at anyone's land. Where a person is never
//      leaves their device;
//  TS3 what is said is no more than is known: the distance is the straight line between outlets, so
//      it is "more than"; where the Survey's map ends at a border, or the water never reaches the
//      sea, the words say so;
//  TS4 it is about where water runs. It is not a sign that the land along it is joined up, or that
//      any animal travels it.
const MOST = 800;
/** @typedef {[to: string, lon: number, lat: number, river: string, name: string]} Small */

/** The small watershed by which water leaves a landscape of 10 or 12 digits. @param {Record<string, Small>} water @param {string} code */
export function outletOf(water, code) {
  if (code.length === 12) return water[code] ? code : null;
  const inside = Object.keys(water).filter((c) => c.startsWith(code)), out = inside.filter((c) => !water[c][0].startsWith(code));
  // Most have one way out. Where there are several, the one most of the others drain to.
  const into = (end) => inside.filter((c) => { let at = c; for (let i = 0; i < inside.length && at !== end && water[at]?.[0].startsWith(code); i++) at = water[at][0]; return at === end; }).length;
  return out.sort((a, b) => into(b) - into(a) || a.localeCompare(b))[0] ?? null;
}
const plainName = (s) => String(s ?? '').trim();
const bare = (s) => s.toLowerCase().replace(/\b(river|rivi[eè]re|fleuve|r[ií]o)\b|rivière/g, '').replace(/\s+/g, ' ').trim(), sameRiver = (a, b) => bare(a) === bare(b);
const seaAt = ([lon, lat]) => (lon < -110 ? 'the Pacific' : lat < 31 && lon < -81 ? 'the Gulf' : 'the Atlantic');
/** TS3: how the way ends. */
function ending(last, code, at) {
  if (/^closed/i.test(last)) return { kind: 'closed', sea: '' };
  if (/^ocean/i.test(last)) return { kind: 'sea', sea: seaAt(at) };
  if (/^mexico/i.test(last)) return { kind: 'border', through: 'Mexico', sea: '' };
  if (code.startsWith('04')) return { kind: 'border', through: 'the St. Lawrence River', sea: 'the Atlantic' };
  if (/^canada/i.test(last)) return { kind: 'border', through: 'Canada', sea: '' };
  return { kind: 'edge', sea: '' };
}
const miles = (a, b) => Math.hypot((b[0] - a[0]) * Math.cos(((a[1] + b[1]) / 2) * (Math.PI / 180)), b[1] - a[1]) * 69.05;

/** @returns {{ line: [number, number][], rivers: string[], miles: number, end: { kind: string, sea: string, through?: string }, last: string } | null} */
export function downToSea(water, code) {
  let at = outletOf(water, code);
  if (!at) return null;
  const seen = new Set(), line = [], rivers = []; let far = 0, here = at;
  for (; water[at] && !seen.has(at) && seen.size < MOST; at = water[at][0]) {
    seen.add(at); here = at;
    const [, lon, lat, river] = water[at], p = [lon, lat];
    if (line.length) far += miles(line.at(-1), p);
    line.push(p);
    // A lake the water crosses is in the watershed's name, and a river keeps one name over a border
    for (const name of [plainName(water[at][4]), plainName(river)].filter((n, i) => n && (i || /^Lake [A-Z]\S*$/.test(n)))) if (!rivers.some((r) => sameRiver(r, name))) rivers.push(name);
  }
  return { line, rivers, miles: Math.round(far), end: ending(seen.has(at) ? 'closed' : at, here, line.at(-1)), last: plainName(water[here][4]) };
}

const list = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);
/** A long way keeps its first rivers and its last: the ones people know. */
const some = (rivers) => (rivers.length <= 6 ? rivers : [...rivers.slice(0, 3), ...rivers.slice(-2)]);
/** TS3: the way in words. */
export function seaWords({ rivers, miles: far, end, last }) {
  const named = some(rivers).map((r) => (/^(the )/i.test(r) ? r : /^(lake|lac)\b/i.test(r) ? r : `the ${r}`)), down = named.length ? `runs down ${list(named)}` : 'runs downstream';
  const on = end.kind === 'sea' ? `, and out to ${end.sea}` : end.kind === 'border' ? `, and on through ${end.through}${end.sea ? ` to ${end.sea}` : ''}` : '';
  const way = `Rain that falls here ${down}${on}.`;
  const shut = end.kind === 'closed' ? ` It never reaches the sea. It ends at ${last || 'a low place inland'}.` : '';
  const long = far >= 10 ? ` That is more than ${Math.floor(far / 10) * 10} miles${end.kind === 'border' ? ' before it leaves this map' : ''}.` : '';
  return way + shut + long;
}
