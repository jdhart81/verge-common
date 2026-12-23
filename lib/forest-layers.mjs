// Forest blocks and roads for a woodland project: the public record of where forest is unbroken
// and what breaks it. A corridor is worth what it joins, and on real ground the joins that
// matter are the few narrow places where two forest blocks meet across a road. Pure; the screen
// is components/woodland-forest-layers.tsx, the commands are in lib/woodland.mjs, the reading is
// the `joins` analysis (lib/woodland-spine-run.mjs).
// Invariants (tests in tests/forest-layers.test.mjs):
//  FL1 only a steward stores, replaces or removes a project's forest layers, and only once its
//      lines are reviewed;
//  FL2 the layers are public and name no person: a State's map of habitat blocks (forest of any
//      age unbroken by roads, development or farmland) and its road centre lines. They are
//      fetched by the steward's browser on a press, with the box around the project's lines.
//      What is asked for is an outline and a row number for a block, and a line and its road
//      class for a road; nothing else is requested, and the server rebuilds each from numbers alone;
//  FL3 a block is kept only inside the box (FOREST_LIMITS.boxDegrees a side at most), because the
//      roads are known only there: no join is ever read where the roads were not fetched;
//  FL4 limits: FOREST_LIMITS.blocks blocks, .roads roads, .points points in all and .bytes
//      stored. A set that will not fit is refused whole. One record a project; it counts against
//      the corridor budget;
//  FL5 forest layers feed the `joins` analysis, and their roads the `tiein` reading
//      (lib/node-tie.mjs), and nothing else. No corridor check, treatment plan, share or other
//      analysis reads them, and they never stand for a reviewed layer;
//  FL6 a block is forest of any age by its source. Nothing here says where old growth is, and
//      the screen says so;
//  FL7 Vermont only so far: outside a place with both layers nothing is asked for.
import { intersect } from '@turf/intersect';

export const FOREST_SOURCES = Object.freeze([
  Object.freeze({
    id: 'vermont',
    place: 'Vermont',
    box: Object.freeze([-73.45, 42.72, -71.46, 45.02]),
    blocks: Object.freeze({
      host: 'https://anrmaps.vermont.gov/arcgis/rest/services/Open_Data/',
      url: 'https://anrmaps.vermont.gov/arcgis/rest/services/Open_Data/OPENDATA_ANR_ECOLOGIC_SP_NOCACHE_v1/MapServer/169/query',
      fields: 'OBJECTID',
      page: 1000,
      credit: 'Vermont Agency of Natural Resources, Habitat Blocks and Wildlife Corridors (public data)',
    }),
    roads: Object.freeze({
      host: 'https://services1.arcgis.com/BkFxaEFNwHqX3tAw/',
      url: 'https://services1.arcgis.com/BkFxaEFNwHqX3tAw/arcgis/rest/services/FS_VCGI_OPENDATA_Emergency_RoadCenterLine_line_SP_v1_VIEW/FeatureServer/0/query',
      fields: 'OBJECTID,AOTCLASS',
      page: 2000,
      // Agency of Transportation class 30 and above: state and federal highways.
      highway: (properties) => Number(properties?.AOTCLASS) >= 30,
      credit: 'Vermont Center for Geographic Information, E911 road centre lines (public data)',
    }),
    who: 'the Vermont Agency of Natural Resources and the Vermont Center for Geographic Information (whose road map is hosted by Esri)',
  }),
]);
export const FOREST_LIMITS = Object.freeze({ blocks: 300, roads: 4000, points: 60_000, bytes: 600_000, boxDegrees: 0.25, pages: 4 });
export const BLOCK_PREFIX = 'forest-block-';
export const ROAD_PREFIX = 'road-';
export const FOREST_LABEL = 'Fetch forest blocks and roads for this landscape';
export const FOREST_BEFORE = `This asks ${FOREST_SOURCES[0].who} for two public maps in a box around this project’s lines: the State’s habitat blocks (forest unbroken by roads, development or farmland) and its road centre lines. The request holds that box and nothing about you or this co-op. Nothing is asked for until you press the button. Available for ${FOREST_SOURCES.map((s) => s.place).join(', ')} only so far.`;
export const FOREST_OUTSIDE = `Forest blocks and roads are available for ${FOREST_SOURCES.map((s) => s.place).join(', ')} only so far.`;
export const FOREST_NOT_OLD = 'A habitat block is forest of any age. This does not show where old growth is.';

const fail = (message, status = 400) => { throw Object.assign(new Error(message), { status }); };
const r5 = (v) => Math.round(v * 1e5) / 1e5;
const bytes = (value) => new TextEncoder().encode(JSON.stringify(value)).length;
const finite = (p) => Array.isArray(p) && p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]) && Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90;
const boxFeature = ([w, s, e, n]) => ({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] } });

/** FL7: the source whose place holds the whole box, or null. */
export const forestSource = (box) =>
  Array.isArray(box) && box.length === 4 && box.every(Number.isFinite)
    ? (FOREST_SOURCES.find((s) => box[0] >= s.box[0] && box[1] >= s.box[1] && box[2] <= s.box[2] && box[3] <= s.box[3]) ?? null)
    : null;

/** FL2: one page of a request. It holds the box and asks for geometry and the named fields only. */
export function forestQuery(layer, box, offset = 0) {
  const q = new URLSearchParams({
    f: 'geojson',
    where: '1=1',
    geometry: box.join(','),
    geometryType: 'esriGeometryEnvelope',
    inSR: '4326',
    outSR: '4326',
    spatialRel: 'esriSpatialRelIntersects',
    outFields: layer.fields,
    returnGeometry: 'true',
    geometryPrecision: '5',
    orderByFields: 'OBJECTID',
    resultOffset: String(offset),
    resultRecordCount: String(layer.page),
  });
  return `${layer.url}?${q}`;
}
export const forestHasMore = (answer) => answer?.exceededTransferLimit === true || answer?.properties?.exceededTransferLimit === true;

/** The fetched answers as what a save command carries: rings for blocks, lines and a highway flag for roads. */
export function forestFromAnswers(source, blockAnswers, roadAnswers) {
  const blocks = [];
  for (const answer of blockAnswers ?? []) for (const f of answer?.features ?? []) {
    const polys = f?.geometry?.type === 'Polygon' ? [f.geometry.coordinates] : f?.geometry?.type === 'MultiPolygon' ? f.geometry.coordinates : [];
    for (const rings of polys) blocks.push({ rings });
  }
  const roads = [];
  for (const answer of roadAnswers ?? []) for (const f of answer?.features ?? []) {
    const lines = f?.geometry?.type === 'LineString' ? [f.geometry.coordinates] : f?.geometry?.type === 'MultiLineString' ? f.geometry.coordinates : [];
    for (const line of lines) roads.push({ line, highway: source.roads.highway(f.properties) });
  }
  return { blocks, roads };
}

const cleanLine = (line, what) => {
  const out = [];
  for (const p of Array.isArray(line) ? line : []) {
    if (!finite(p)) fail(`${what} is not usable.`);
    const q = [r5(p[0]), r5(p[1])];
    if (!out.length || out.at(-1)[0] !== q[0] || out.at(-1)[1] !== q[1]) out.push(q);
  }
  return out;
};

/**
 * FL2 to FL4: what the server stores from a save command, rebuilt from numbers alone.
 * `payload` is { box, blocks: [{ rings }], roads: [{ line, highway }] }.
 */
export function cleanForestLayers(payload, now) {
  const box = Array.isArray(payload?.box) && payload.box.length === 4 && payload.box.every(Number.isFinite) ? payload.box.map((v) => Math.round(v * 100) / 100) : fail('The box that was asked about is required.');
  if (!(box[2] > box[0]) || !(box[3] > box[1]) || box[2] - box[0] > FOREST_LIMITS.boxDegrees + 1e-9 || box[3] - box[1] > FOREST_LIMITS.boxDegrees + 1e-9) fail('The box is too large (about 20 km a side at most).');
  const source = forestSource(box) ?? fail(FOREST_OUTSIDE);
  if (!Array.isArray(payload?.blocks) || !payload.blocks.length) fail('No forest blocks were sent.');
  if (!Array.isArray(payload?.roads)) fail('No roads were sent.');
  if (payload.blocks.length > FOREST_LIMITS.blocks * 4) fail(`There are too many forest blocks in this area. Fetch a smaller landscape.`, 413);
  if (payload.roads.length > FOREST_LIMITS.roads) fail(`There are more than ${FOREST_LIMITS.roads.toLocaleString('en-US')} roads in this area. Fetch a smaller landscape.`, 413);
  const frame = boxFeature(box);
  const blocks = [];
  let points = 0;
  payload.blocks.forEach((block, i) => {
    const rings = (Array.isArray(block?.rings) ? block.rings : []).map((ring) => cleanLine(ring, `Forest block ${i + 1}`)).filter((ring) => ring.length >= 4);
    if (!rings.length) return;
    for (const ring of rings) if (ring[0][0] !== ring.at(-1)[0] || ring[0][1] !== ring.at(-1)[1]) fail(`Forest block ${i + 1} is not a closed outline.`);
    // FL3: only the part inside the box.
    let inside;
    try { inside = intersect({ type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: rings } }, frame] }); } catch { inside = null; }
    if (!inside) return;
    const polys = inside.geometry.type === 'Polygon' ? [inside.geometry.coordinates] : inside.geometry.coordinates;
    for (const poly of polys) {
      const kept = poly.map((ring) => cleanLine(ring, `Forest block ${i + 1}`)).filter((ring) => ring.length >= 4);
      if (!kept.length) continue;
      points += kept.reduce((t, ring) => t + ring.length, 0);
      blocks.push({ rings: kept });
    }
  });
  if (!blocks.length) fail('No forest block lies inside the box.');
  if (blocks.length > FOREST_LIMITS.blocks) fail(`There are more than ${FOREST_LIMITS.blocks} forest blocks in this area. Fetch a smaller landscape.`, 413);
  const roads = [];
  payload.roads.forEach((road, i) => {
    const line = cleanLine(road?.line, `Road ${i + 1}`);
    if (line.length < 2) return;
    points += line.length;
    roads.push(road?.highway === true ? { line, highway: true } : { line });
  });
  if (points > FOREST_LIMITS.points) fail(`These layers have more than ${FOREST_LIMITS.points.toLocaleString('en-US')} points. Fetch a smaller landscape.`, 413);
  const record = { source: source.id, credits: [source.blocks.credit, source.roads.credit], box, fetchedAt: now, blocks, roads };
  if (bytes(record) > FOREST_LIMITS.bytes) fail(`These layers are too large to store (over ${FOREST_LIMITS.bytes / 1000} KB). Fetch a smaller landscape.`, 413);
  return record;
}

/** The record a project holds, or null. */
export const forestRecord = (s, projectId) => (s?.forestLayers ?? []).find((r) => r.projectId === projectId) ?? null;
export const blockId = (index) => `${BLOCK_PREFIX}${index + 1}`;
export const roadId = (index) => `${ROAD_PREFIX}${index + 1}`;

/** FL3, FL5: what the joins analysis reads: cores, barriers and the landscape they are known in. */
export function forestInputFor(record) {
  return {
    landscape: { ...boxFeature(record.box), properties: { dfm_id: 'forest-box' } },
    cores: record.blocks.map((b, i) => ({ type: 'Feature', properties: { dfm_id: blockId(i) }, geometry: { type: 'Polygon', coordinates: b.rings } })),
    barriers: record.roads.map((r, i) => ({ type: 'Feature', properties: { dfm_id: roadId(i), barrier: 'crossing' }, geometry: { type: 'LineString', coordinates: r.line } })),
    highways: record.roads.map((r, i) => (r.highway ? roadId(i) : null)).filter(Boolean),
    stored: { blocks: record.blocks.length, roads: record.roads.length, fetchedAt: record.fetchedAt, box: record.box, credits: record.credits },
  };
}

/** What the screen says about a project's stored forest layers. */
export function forestWords(record) {
  if (!record) return 'No forest blocks or roads are stored for this project.';
  const day = new Date(record.fetchedAt).toISOString().slice(0, 10);
  const highways = record.roads.filter((r) => r.highway).length;
  return `${record.blocks.length} forest ${record.blocks.length === 1 ? 'block' : 'blocks'} and ${record.roads.length.toLocaleString('en-US')} road lines (${highways} of them state highway) are stored for this project, inside the box around its lines (fetched ${day}). ${FOREST_NOT_OLD} Sources: ${record.credits.join('; ')}.`;
}

export const JOIN_LIMITS = Object.freeze({ maxLinkM: 300, maxGapM: 150, spacingM: 300, perPair: 3, places: 80 });
/**
 * The `joins` result as kept and shown (JN1 to JN4, tests in tests/forest-layers.test.mjs):
 *   JN1 it is the engine's own reading: coreJoins and crossingPlaces of dfm-core, on the lines of
 *       the landscape plan (the plan lines when stored, else the reviewed lines), the stored
 *       blocks and the stored roads, inside the stored box;
 *   JN2 what is kept is numbers and points: no block outline, no road line. Each join and place
 *       is a point, its length, how many roads are on it and whether one is a state highway; a
 *       join also carries its two ends, so a steward can put it in a draft (lib/offered-links.mjs);
 *   JN3 every member of the co-op sees the same result: it is drawn from public maps and the
 *       co-op's reviewed lines, and names no woodlot and no person;
 *   JN4 it proposes nothing into the project. A join is a place to go and look at.
 */
export function joinsResult(joins, places, forest, plan = null) {
  if (joins?.status !== 'ok') return { status: joins?.status ?? 'incomplete', reasons: joins?.reasons ?? ['The joins could not be read.'], warnings: [] };
  const highway = new Set(forest.highways);
  const onHighway = (ids) => (ids ?? []).some((id) => highway.has(id));
  const mid = (f) => { const [a, b] = f.geometry.coordinates; return [r5((a[0] + b[0]) / 2), r5((a[1] + b[1]) / 2)]; };
  const ends = (f) => f.geometry.coordinates.map((c) => [r5(c[0]), r5(c[1])]);
  const linkOf = new Map(joins.links.map((f) => [f.properties.dfm_id, f]));
  const proposed = joins.gaps.filter((g) => g.state === 'proposed').map((g) => ({ gapM: g.gapM, at: mid(linkOf.get(g.link)), ends: ends(linkOf.get(g.link)), roads: (g.crossings ?? []).length, highway: onHighway(g.crossings) }));
  const every = places?.status === 'ok' ? places.pairs.flatMap((p) => p.places) : [];
  const shown = every.map((p) => ({ kind: p.kind, gapM: p.gapM, at: p.at, roads: (p.crossings ?? []).length, highway: onHighway(p.crossings) }))
    .sort((a, b) => a.roads - b.roads || (a.kind === b.kind ? 0 : a.kind === 'stream' ? -1 : 1) || a.gapM - b.gapM || a.at[0] - b.at[0] || a.at[1] - b.at[1]);
  const a = joins.account, s = joins.summary;
  return {
    status: 'ok',
    engine: joins.engine,
    reasons: [],
    warnings: joins.warnings.filter((w) => /remain apart|blocks/.test(w)),
    summary: {
      blocks: s.cores, blocksReached: a.reached, blocksUnreached: a.unreached,
      groupsBefore: s.groupsBefore, largestBefore: s.largestBefore, groupsAfter: s.groupsAfter,
      joins: proposed.length, joinsKm: s.linkKm, joinsCrossingARoad: proposed.filter((j) => j.roads).length, joinsOnAHighway: proposed.filter((j) => j.highway).length,
      corridorHa: a.planHa, insideHa: a.insideHa, betweenHa: a.betweenHa, insideShare: a.insideShare,
      pairsClose: places?.status === 'ok' ? places.summary.pairs : 0,
      places: every.length, streamPlaces: every.filter((p) => p.kind === 'stream').length,
      placesCrossingNoRoad: shown.filter((p) => !p.roads).length, placesOnAHighway: shown.filter((p) => p.highway).length,
    },
    joins: proposed,
    places: shown.slice(0, JOIN_LIMITS.places),
    stored: forest.stored,
    ...(plan?.planLines ? { planLines: plan.planLines } : {}),
    limitations: [
      FOREST_NOT_OLD,
      'A join or a place is a point on a map to go and look at. Nothing is known here about the culvert or bridge, the traffic, the banks or who owns the ground, and only the narrowest place between two blocks is tried for a join.',
      'Blocks are joined on the map. Nothing is claimed for how any species moves.',
    ],
  };
}
