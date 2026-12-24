// Ground a member will keep: a patch inside their own woodlot that they mean to leave to grow
// old. It is the member's node in the network. When a woodlot has one, the tie-in reading ties
// that patch, not the whole woodlot, back into the plan. Pure; the commands are in
// lib/woodland.mjs, the screen is components/woodland-kept-ground.tsx.
// Invariants (tests in tests/kept-ground.test.mjs):
//  KG1 only the member who recorded a woodlot marks, redraws or removes kept ground on it. A
//      steward cannot for them;
//  KG2 kept ground is one outline without holes, of at most 200 corners, lying inside the
//      woodlot's reviewed boundary (KEPT_LIMITS.insideShare of its area at least). The server
//      rebuilds it from numbers alone; one a woodlot;
//  KG3 it is a statement of intent, kept with the date. It protects nothing by itself: it
//      changes no reviewed layer, corridor check, treatment plan or share, and the screen says so;
//  KG4 it feeds the tie-in reading (lib/node-tie.mjs) and nothing else: there it is the node in
//      place of the whole woodlot, and the row says which was used;
//  KG5 it is seen as its woodlot's outline is: by the member who recorded the woodlot and by
//      stewards. It goes when the woodlot is withdrawn or the member's account is erased.
import { intersect } from '@turf/intersect';
import { validateBoundary } from './monitoring.mjs';
import { ringAreaM2 } from './public-parcels.mjs';

export const KEPT_LIMITS = Object.freeze({ corners: 200, insideShare: 0.98, perWorkspace: 2000 });
export const KEPT_NOTE = 'Marking ground you will keep is a statement of intent. It protects nothing by itself and changes no corridor check, plan or share; it is the ground the tie-in reading joins to the plan.';

const fail = (message, status = 400) => { throw Object.assign(new Error(message), { status }); };
const r6 = (v) => Math.round(v * 1e6) / 1e6;

/** KG2: the ring the server stores, checked against the woodlot's outline. */
export function cleanKeptGround(geometry, woodlotGeometry) {
  let checked;
  try { checked = validateBoundary(geometry, { maxCorners: KEPT_LIMITS.corners }); } catch (e) { fail(e.message); }
  const g = checked?.geometry ?? (geometry?.type === 'Feature' ? geometry.geometry : geometry);
  const ring = g.coordinates[0].map((p) => [r6(p[0]), r6(p[1])]);
  const area = ringAreaM2(ring.slice(0, -1));
  if (!(area >= 100)) fail('Kept ground must be at least 100 square metres.');
  let inside = null;
  try { inside = intersect({ type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } }, { type: 'Feature', properties: {}, geometry: woodlotGeometry }] }); } catch { inside = null; }
  const polys = !inside ? [] : inside.geometry.type === 'Polygon' ? [inside.geometry.coordinates] : inside.geometry.coordinates;
  const insideArea = polys.reduce((t, poly) => t + ringAreaM2(poly[0].slice(0, -1)), 0);
  if (insideArea < area * KEPT_LIMITS.insideShare) fail('Draw the ground you will keep inside your woodlot’s boundary.');
  return { ring, areaM2: Math.round(area) };
}

/** The kept ground of a woodlot, or null. */
export const keptRecord = (s, parcelId) => (s?.keptGround ?? []).find((k) => k.parcelId === parcelId) ?? null;

/** KG4: for the tie-in, each woodlot's kept ground as a ring, by woodlot id. */
export function keptForTieIn(s, parcelIds) {
  const out = {};
  for (const id of parcelIds ?? []) { const k = keptRecord(s, id); if (k) out[id] = k.ring; }
  return out;
}

export function keptWords(record) {
  if (!record) return 'No ground is marked as kept on this woodlot.';
  const day = new Date(record.at).toISOString().slice(0, 10);
  return `${(record.areaM2 / 1e4).toFixed(2)} ha is marked as ground you will keep (${day}).`;
}
