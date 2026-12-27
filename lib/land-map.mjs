// The land map: every piece of land a person may see, in all their co-ops, on one live map. The
// website (/map/) and both phone apps draw the same answer (GET /api/map) and add land the same
// way (POST /api/land). Invariants (tests in tests/land-map.test.mjs; see docs/LAND_MAP.md):
//  MP1 the answer holds what memberView already gives this person and nothing else: their own
//      land, records a steward reviews, outlines other owners chose to show (SL5, SL6 in
//      lib/shared-land.mjs) and the co-op's reviewed corridor. A shown outline carries no name,
//      owner or id, and the rest is a count;
//  MP2 a draft corridor is never in the answer: only the latest reviewed layers of each project;
//  MP3 someone waiting for a steward gets no land at all;
//  MP4 adding land runs the short start's own commands (lib/quick-start.mjs, QS2) with their
//      checks. Nothing is written until every answer is complete, and permission is never assumed;
//  MP5 one request ID covers the whole of adding a piece of land. Each command's ID follows from
//      it, so a phone that lost the answer can ask again and never adds the land twice;
//  MP6 new land is private: a co-op started this way is private, and no outline is shown to other
//      members until its owner chooses it;
//  MP7 a person's own reviewed land says which sides the reviewed corridor runs on past, in the
//      words of WJ4 (lib/corridor-sides.mjs). It is worked out from those two shapes alone and
//      says nothing of whose land is there.
import { memberView, membership } from './network.mjs';
import { DomainError } from './domain-error.mjs';
import { corridorSides, sidesLine } from './corridor-sides.mjs';
import { drawnRing, sharedProject } from './shared-land.mjs';
import { quickStart } from './quick-start.mjs';
import { validateBoundary } from './monitoring.mjs';
import { slimState } from './social-feed.mjs';

/** The parts of a co-op record the map reads. */
export const MAP_KEYS = Object.freeze(['id', 'name', 'region', 'visibility', 'ownerId', 'createdAt', 'members', 'blocks', 'projects', 'parcels', 'woodlandLayers']);
export const MAP_LIMIT = 500;

const finite = (ring) => Array.isArray(ring) && ring.length >= 4 && ring.every((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]));
const pairs = (ring) => ring.map(([x, y]) => [x, y]);
const polygons = (geometry) => (geometry?.type === 'Polygon' ? [geometry.coordinates] : geometry?.type === 'MultiPolygon' ? geometry.coordinates : []);
function squareMetres(ring) {
  try {
    return Math.round(validateBoundary({ type: 'Polygon', coordinates: [pairs(ring)] }).areaSquareMetres);
  } catch {
    return null;
  }
}

/**
 * @param {{ state: any, version: number }[]} rows co-ops this person has any membership in
 * @param {{ userId: string }} options
 */
export function landMap(rows, { userId }) {
  const coops = [], land = [], corridor = [];
  for (const { state, version } of rows) {
    if (!membership(state, userId)) continue;                                        // MP3
    const view = memberView(slimState(state, MAP_KEYS), userId).state;
    const steward = view.members.find((m) => m.isYou)?.role === 'steward';
    const kinds = new Map(view.projects.map((p) => [p.id, p.kind]));
    let hidden = view.sharedLand?.hidden ?? 0;
    // MP2: only the latest reviewed corridor
    const reviewed = view.projects.filter((p) => p.kind === 'woodland').flatMap((p) => {
      const layers = (view.woodlandLayers ?? []).filter((v) => v.projectId === p.id && v.status === 'reviewed').at(-1)?.layers;
      return [...(layers?.retained ?? []), ...(layers?.coreAreas ?? [])];
    });
    for (const parcel of view.parcels) {
      const ring = drawnRing(parcel);
      if (!ring) continue;
      if (!finite(ring)) { hidden += 1; continue; }
      const boundary = parcel.boundaries.at(-1), settled = parcel.status === 'reviewed' && boundary.status === 'reviewed';
      land.push({
        id: parcel.id, coopId: view.id, coopName: view.name, who: parcel.mine ? 'mine' : 'record', name: parcel.name ?? '',
        woods: kinds.get(parcel.projectId) === 'woodland', reviewed: settled,
        shown: parcel.outlineShared === true, squareMetres: squareMetres(ring), ring: pairs(ring),
        // MP7: only for the person's own land, from it and the corridor alone
        ...(parcel.mine && settled && view.visibility !== 'archived' ? { sides: sidesLine(corridorSides(reviewed, boundary.geometry)) } : {}),
      });
    }
    for (const [i, piece] of (view.sharedLand?.others ?? []).entries()) {
      if (!finite(piece.ring)) { hidden += 1; continue; }
      land.push({ id: `${view.id}/shown/${i}`, coopId: view.id, coopName: view.name, who: 'shown', name: '', woods: piece.woods === true, reviewed: false, shown: true, squareMetres: null, ring: pairs(piece.ring) });
    }
    for (const feature of reviewed)
      for (const rings of polygons(feature?.geometry)) if (rings.every(finite)) corridor.push({ coopId: view.id, rings: rings.map(pairs) });
    coops.push({ id: view.id, name: view.name, visibility: view.visibility, steward, version, hidden, canAdd: view.visibility !== 'archived' });
  }
  return { coops, land: land.slice(0, MAP_LIMIT), more: Math.max(0, land.length - MAP_LIMIT), corridor };
}

/** The answer as one feature collection for the website's map (LV1). */
export const landFeatures = ({ land = [], corridor = [] } = {}) => ({
  type: 'FeatureCollection',
  features: [
    ...land.map((piece) => ({ type: 'Feature', properties: { id: piece.id, who: piece.who, name: piece.name }, geometry: { type: 'Polygon', coordinates: [piece.ring] } })),
    ...corridor.map((piece) => ({ type: 'Feature', properties: { id: '', who: 'corridor', name: '' }, geometry: { type: 'Polygon', coordinates: piece.rings } })),
  ],
});

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** MP5: the ID of one step, from the ID of the whole. */
export async function stepId(requestId, step) {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${requestId}\n${step}`)));
  const hex = Array.from(hash.subarray(0, 16), (b) => b.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

/**
 * MP4, MP5: add one piece of land. `run` does the reading and writing, each answering { state, version }:
 *   run.load(id); run.create(requestId, payload) -> id; run.command(id, op, payload, requestId, version).
 * A save by a neighbor in between fails with a conflict; the caller runs the whole thing again.
 * @returns {Promise<{ coopId: string, landId: string }>}
 */
export async function addLand(input, userId, run, { woodland = true } = {}) {
  if (!UUID.test(input?.requestId ?? '')) throw new DomainError('A request ID is required.');
  const joined = input.coopId !== undefined && input.coopId !== null;
  if (joined && !UUID.test(input.coopId)) throw new DomainError('Co-op not found.', 404);
  let at = joined ? await run.load(input.coopId) : null;
  if (at && !membership(at.state, userId)) throw new DomainError('Active co-op membership is required.', 403);
  const plan = quickStart({
    landName: input.name, land: input.land, geometry: input.geometry, confirmed: input.confirmed === true, outside: input.outside === true,
    locale: typeof input.locale === 'string' ? input.locale.slice(0, 40) : '', woodland, joined, share: null,
  });
  if (!plan.ok) throw new DomainError(plan.error);
  const payload = Object.fromEntries(plan.steps.map((step) => [step.op, step.payload]));
  const coopId = joined ? input.coopId : await run.create(await stepId(input.requestId, 'create'), payload.create);
  at ??= await run.load(coopId);
  const save = async (op, value, requestId) => { at = await run.command(coopId, op, value, requestId, at.version); };
  const landId = await stepId(input.requestId, 'record_parcel');
  // a retry finds the land where the first attempt put it, whatever projects there are now
  let projectId = at.state.parcels.find((p) => p.id === landId)?.projectId ?? sharedProject(at.state.projects, input.land === 'woods' && woodland ? 'woods' : 'open')?.id;
  if (!projectId) await save('create_project', payload.create_project, (projectId = await stepId(input.requestId, 'create_project')));
  await save('record_parcel', { ...payload.record_parcel, projectId }, landId);
  await save('save_boundary', { ...payload.save_boundary, parcelId: landId }, await stepId(input.requestId, 'save_boundary'));
  return { coopId, landId };
}
