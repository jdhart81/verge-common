// "Where to invite next": the stretches of the co-op's corridor network that no member's land
// lies on yet, for stewards who are bringing in neighbors.
// Invariants (tests in tests/open-stretches.test.mjs; see docs/NEIGHBOR_INVITES.md):
//  OS1 it reads only the co-op's latest reviewed corridor layers and the reviewed outlines of
//      recorded land. A draft map is never used;
//  OS2 it is worked out in a steward's browser. Nothing is stored or sent, and a member who is
//      not a steward is not shown it, because where the open stretches are shows where
//      neighbors' land is;
//  OS3 places, never people. A stretch has a number, a size and a shape. Nothing in the result
//      names a parcel, a member or an owner, and the app looks nobody up;
//  OS4 the figures are measured from the shapes: open and covered add up to the mapped network,
//      stretches are listed largest first, and a sliver too small to list is still counted;
//  OS5 the words say what was measured and carry the standing limit: structural connectivity
//      only. The largest stretch is the largest piece of mapped corridor without member land,
//      not a judgment of the land or of anyone's willingness.
import { area } from '@turf/area';
import { difference } from '@turf/difference';
import { union } from '@turf/union';
import { coopNetwork } from './woodlot-network.mjs';

const collection = (features) => ({ type: 'FeatureCollection', features });
const POLYGONS = new Set(['Polygon', 'MultiPolygon']);
const feature = (geometry) => ({ type: 'Feature', properties: {}, geometry });
export const MIN_STRETCH_M2 = 500;
export const MAX_LISTED = 12;
export const STRETCH_LIMIT = 'Measured from the mapped shapes: structural connectivity only, not a claim about wildlife movement, and no judgment of the land or its owner.';

/** OS1: the reviewed outlines of land recorded in the co-op, as bare shapes (no ids). `view` is memberView(...).state. */
export function recordedLand(view) {
  return (view?.parcels ?? [])
    .filter((parcel) => parcel?.status !== 'withdrawn')
    .map((parcel) => parcel.boundaries?.at(-1))
    .filter((boundary) => boundary?.status === 'reviewed' && POLYGONS.has(boundary.geometry?.type))
    .map((boundary) => feature(boundary.geometry));
}

const merged = (features) => {
  if (!features.length) return null;
  if (features.length === 1) return feature(features[0].geometry);
  try {
    return union(collection(features));
  } catch {
    return null;
  }
};
const pieces = (geometry) => (geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates).map((coordinates) => ({ type: 'Polygon', coordinates }));
const round = (value, step) => Math.round(value / step) * step;

/** The vertex of the outer ring nearest the ring's middle: a point on the stretch to hang its number on. */
function anchor(polygon) {
  const ring = polygon.coordinates[0];
  const mid = ring.reduce((sum, [x, y]) => [sum[0] + x / ring.length, sum[1] + y / ring.length], [0, 0]);
  return ring.reduce((best, p) => ((p[0] - mid[0]) ** 2 + (p[1] - mid[1]) ** 2 < (best[0] - mid[0]) ** 2 + (best[1] - mid[1]) ** 2 ? p : best), ring[0]).slice(0, 2);
}

/**
 * OS3, OS4: the open stretches. `network` is coopNetwork(view); `land` is recordedLand(view).
 * Returns { mapped, totalM2, coveredM2, openM2, openShare, stretches, unlisted } where each
 * stretch is { rank, areaM2, geometry, anchor }.
 */
export function openStretches(network, land = []) {
  const empty = { mapped: false, totalM2: 0, coveredM2: 0, openM2: 0, openShare: 0, stretches: [], unlisted: 0 };
  if (!network?.mapped) return empty;
  const whole = merged(network.features);
  if (!whole) return empty;
  const totalM2 = area(whole);
  let open = whole;
  if (land.length) {
    try {
      open = difference(collection([whole, ...land]));
    } catch {
      return { ...empty, mapped: true, totalM2: Math.round(totalM2), failed: true };   // never guessed at
    }
  }
  const openM2 = open ? area(open) : 0;
  const all = open ? pieces(open.geometry).map((geometry) => ({ geometry, areaM2: area(feature(geometry)) })) : [];
  const listed = all.filter((piece) => piece.areaM2 >= MIN_STRETCH_M2).sort((a, b) => b.areaM2 - a.areaM2);
  const stretches = listed.slice(0, MAX_LISTED).map((piece, i) => ({ rank: i + 1, areaM2: Math.round(piece.areaM2), geometry: piece.geometry, anchor: anchor(piece.geometry) }));
  return {
    mapped: true,
    totalM2: Math.round(totalM2),
    coveredM2: Math.round(totalM2 - openM2),
    openM2: Math.round(openM2),
    openShare: totalM2 > 0 ? Math.min(1, round(openM2 / totalM2, 0.001)) : 0,
    stretches,
    unlisted: all.length - stretches.length,
  };
}

const hectares = (m2) => (m2 >= 10_000 ? `${Math.round(m2 / 1000) / 10} ha` : `${round(m2, 100)} m²`);

/** OS5: the words for a steward. */
export function stretchWords(result) {
  if (!result?.mapped) return { headline: 'Your co-op has not mapped its corridor network yet.', detail: 'Once a second steward has reviewed a corridor map, the stretches without member land show here.', rows: [] };
  if (result.failed) return { headline: 'The open stretches could not be measured from these shapes.', detail: 'Nothing is shown rather than guessed. Check the corridor map and the reviewed outlines for a broken shape.', rows: [] };
  const percent = Math.round(result.openShare * 100);
  if (!result.stretches.length)
    return { headline: 'Member land lies on all of the mapped corridor network.', detail: STRETCH_LIMIT, rows: [] };
  const count = result.stretches.length;
  return {
    headline: `About ${percent}% of the mapped corridor network has no member land on it yet, in ${count} ${count === 1 ? 'stretch' : 'stretches'}${result.unlisted ? ' and some smaller pieces' : ''}.`,
    detail: `Largest first. The number marks a place on the map, never a person: you know your neighbors, and the app looks nobody up. ${STRETCH_LIMIT}`,
    rows: result.stretches.map((stretch) => ({ rank: stretch.rank, size: hectares(stretch.areaM2) })),
  };
}

/** A drawing of the network, the recorded land and the open stretches, as SVG path data in a box. */
export function stretchDrawing(network, land, result, { width = 640, height = 420, pad = 18 } = {}) {
  const shapes = [...(network?.features ?? []), ...land];
  const points = [];
  const walk = (c) => (typeof c[0] === 'number' ? points.push(c) : c.forEach(walk));
  for (const f of shapes) walk(f.geometry.coordinates);
  if (!points.length) return null;
  const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const k = Math.cos((((minY + maxY) / 2) * Math.PI) / 180);
  const spanX = Math.max((maxX - minX) * k, 1e-9), spanY = Math.max(maxY - minY, 1e-9);
  const scale = Math.min((width - 2 * pad) / spanX, (height - 2 * pad) / spanY);
  const offX = (width - spanX * scale) / 2, offY = (height - spanY * scale) / 2;
  const at = ([x, y]) => [Math.round((offX + (x - minX) * k * scale) * 10) / 10, Math.round((offY + (maxY - y) * scale) * 10) / 10];
  const ring = (r) => `M${r.map((p) => at(p).join(' ')).join('L')}Z`;
  const path = (geometry) => (geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates).map((polygon) => polygon.map(ring).join('')).join('');
  return {
    width,
    height,
    network: (network?.features ?? []).map((f) => path(f.geometry)).join(''),
    land: land.map((f) => path(f.geometry)).join(''),
    stretches: (result?.stretches ?? []).map((stretch) => ({ rank: stretch.rank, d: path(stretch.geometry), at: at(stretch.anchor) })),
  };
}

/** Everything the steward's card needs, from the member view. Returns null for anyone who is not a steward (OS2). */
export function inviteNext(view, { steward = false } = {}) {
  if (!steward || !view || view.visibility === 'archived') return null;
  const network = coopNetwork(view);
  const land = recordedLand(view);
  const result = openStretches(network, land);
  return { result, words: stretchWords(result), drawing: result.mapped && !result.failed ? stretchDrawing(network, land, result) : null };
}
