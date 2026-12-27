// Field marks: a person's own trees, places, lines and areas on their land map. The phone apps
// write them with no signal and send them later; the website shows and edits the same ones.
// Invariants (tests in tests/land-marks.test.mjs; see docs/LAND_MAP.md):
//  FM1 marks belong to one person. Nobody else is ever sent one: no steward, no co-op, no public page;
//  FM2 the device that makes a mark gives it its ID. Sending the same mark again changes nothing
//      and answers the same, so a lost answer never makes a second one;
//  FM3 a change names the version it was made from. If the mark has changed since on another
//      device, nothing is overwritten: the answer is a conflict with the mark as it stands;
//  FM4 removing a mark removes its content and keeps only its ID, so a late copy from another
//      device cannot bring it back;
//  FM5 each mark in a batch stands alone: one that is refused says why and stops no other;
//  FM6 marks go with the account when it is deleted, also when a backup is restored.
import { metresBetween } from './walk-land.mjs';
import { validateBoundary } from './monitoring.mjs';
import { surveyCovers } from './coverage.mjs';
import { MAX_DRAWN_HECTARES } from './draw-land.mjs';

export const MARK_KINDS = Object.freeze(['tree', 'point', 'line', 'area']);
export const MARK_LIMIT = 2000, MARK_BATCH = 50, MARK_POINTS = 200;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const words = (value, most, what) => {
  const text = value === undefined || value === null ? '' : value;
  if (typeof text !== 'string') throw new Error(`Write ${what} in words.`);
  const clean = text.trim();
  if (clean.length > most) throw new Error(`Keep ${what} to ${most} characters.`);
  return clean;
};

/** One mark, checked and in one fixed shape, or an Error that says what is wrong. */
export function markContent(input) {
  const kind = input?.kind;
  if (!MARK_KINDS.includes(kind)) throw new Error('Choose a tree, a place, a line or an area.');
  if (!Array.isArray(input.points) || input.points.some((p) => !Array.isArray(p) || p.length !== 2 || !p.every(Number.isFinite) || Math.abs(p[0]) > 180 || Math.abs(p[1]) > 90))
    throw new Error('That place on the map cannot be read.');
  const points = input.points.map((p) => p.map((n) => Number(n.toFixed(6)) + 0));
  const least = kind === 'line' ? 2 : kind === 'area' ? 3 : 1;
  if (points.length < least) throw new Error(kind === 'line' ? 'A line needs at least 2 places.' : kind === 'area' ? 'An area needs at least 3 corners.' : 'Place it on the map.');
  if (points.length > (least === 1 ? 1 : MARK_POINTS)) throw new Error(least === 1 ? 'That is more than one place.' : `Use at most ${MARK_POINTS} places.`);
  if (kind === 'area' && validateBoundary({ type: 'Polygon', coordinates: [[...points, points[0]]] }).areaSquareMetres > MAX_DRAWN_HECTARES * 10000) throw new Error('That area is far larger than one piece of land.');
  if (kind === 'line' && lineMetres(points) > 100_000) throw new Error('That line is far longer than one piece of land.');
  const markedAt = input.markedAt;
  if (!Number.isInteger(markedAt) || markedAt < 0 || markedAt > 8.64e15) throw new Error('The date of this mark cannot be read.');
  const trunk = kind === 'tree' && input.trunkCm !== undefined && input.trunkCm !== null ? input.trunkCm : null;
  if (trunk !== null && (!Number.isFinite(trunk) || trunk <= 0 || trunk > 1500)) throw new Error('Give the trunk’s width in centimetres, up to 1,500.');
  return {
    kind, points, name: words(input.name, 100, 'the name'), note: words(input.note, 1000, 'the note'),
    species: kind === 'tree' ? words(input.species, 80, 'the kind of tree') : '', trunkCm: trunk === null ? null : Number(trunk.toFixed(1)), markedAt,
  };
}
export const lineMetres = (points) => points.reduce((n, p, i) => (i ? n + metresBetween(points[i - 1], p) : 0), 0);

/** A length in the units people use there: feet and miles first in the United States. */
export function lengthWords(metres, at) {
  const near = (n) => (n >= 1000 ? Math.round(n).toLocaleString('en-US') : String(Math.round(n)));
  const metric = metres >= 1000 ? `${(metres / 1000).toFixed(2)} km` : `${near(metres)} m`;
  const feet = metres / 0.3048;
  const us = feet >= 5280 ? `${(feet / 5280).toFixed(2)} miles` : `${near(feet)} feet`;
  return at && surveyCovers(at) ? `${us} (${metric})` : `${metric} (${us})`;
}
const GEOMETRY = { tree: 'Point', point: 'Point', line: 'LineString', area: 'Polygon' };
/** Marks as map features, for the website's map. */
export const markFeatures = (marks) => marks.map((m) => ({
  type: 'Feature', properties: { id: m.id, who: m.kind === 'tree' ? 'tree' : 'mark', name: m.name || m.species },
  geometry: { type: GEOMETRY[m.kind], coordinates: m.kind === 'line' ? m.points : m.kind === 'area' ? [[...m.points, m.points[0]]] : m.points[0] },
}));

/** A stored row as its owner reads it. */
export const markView = (row) => ({ id: row.id, version: row.version, ...JSON.parse(row.content) });

/**
 * FM2 to FM5: what one change does to the stored row.
 * @param {any} input `{ id, base, removed?, ...content }`; `base` is the version it was made from, 0 for a new mark
 * @param {{ id: string, user_id: string, version: number, content: string | null } | null} row
 * @returns {{ status: 'saved' | 'conflict' | 'refused', id: string, error?: string, write?: { version: number, content: string | null }, row?: any }}
 */
export function decideMark(input, row, userId, { count = 0 } = {}) {
  const id = typeof input?.id === 'string' ? input.id : '';
  const refused = (error) => ({ status: 'refused', id, error });
  if (!UUID.test(id)) return refused('This mark has no readable ID.');
  if (row && row.user_id !== userId) return refused('This mark cannot be saved. Make it again.');   // FM1: says nothing of whose it is
  if (!Number.isInteger(input.base) || input.base < 0) return refused('This mark has no readable version.');
  if (input.removed === true) {
    if (!row) return { status: 'saved', id, write: { version: 1, content: null } };                 // FM4: a late create cannot arrive after
    if (row.content === null) return { status: 'saved', id, row };
    if (input.base !== row.version) return { status: 'conflict', id, row };
    return { status: 'saved', id, write: { version: row.version + 1, content: null } };
  }
  let content;
  try { content = JSON.stringify(markContent(input)); } catch (error) { return refused(error.message); }
  if (!row) {
    if (count >= MARK_LIMIT) return refused(`You can keep up to ${MARK_LIMIT.toLocaleString('en-US')} marks. Remove some first.`);
    return { status: 'saved', id, write: { version: 1, content } };
  }
  if (row.content === content) return { status: 'saved', id, row };                                   // FM2
  if (row.content === null || input.base !== row.version) return { status: 'conflict', id, row };     // FM3, FM4
  return { status: 'saved', id, write: { version: row.version + 1, content } };
}
