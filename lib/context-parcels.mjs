// Public parcel outlines kept with a landscape. The landscape's plan comes first, and it crosses
// land whose owners have not joined; so that a co-op can see what the plan asks of every parcel,
// a steward may store the public parcel map's outlines for the project's area. This is the one
// place VergeCommon holds anything about land whose owner has not joined, on the owner's
// decision of 20 December 2026: the shape and a number, nothing else. Pure: the screen is
// components/woodland-context-parcels.tsx, the commands are in lib/woodland.mjs.
// Invariants (tests in tests/context-parcels.test.mjs):
//  CX1 only a steward stores, replaces or removes a woodland project's public outlines;
//  CX2 what is stored for a parcel is a ring of longitude and latitude pairs and nothing else.
//      Its number is its place in the list. The record around them holds the source's name and
//      credit, the box that was asked about and the date. No owner name, address, value, tax
//      id or service row number is requested or stored, and no member's id is stored with it;
//      the server rebuilds every ring from numbers alone, so nothing else can ride along;
//  CX3 limits: CONTEXT_LIMITS.outlines outlines and CONTEXT_LIMITS.bytes stored, each ring 3 to
//      CONTEXT_LIMITS.corners corners inside the source's own area, rounded to 1e-5 degrees
//      (about 1 m). A whole answer that will not fit is refused, never silently cut;
//  CX4 one record per project. Saving replaces it, removing deletes it, and it counts against
//      the co-op's corridor budget (lib/workspace-capacity.mjs);
//  CX5 a public outline is context. It never carries consent, never enters a corridor check, a
//      treatment plan, the shares or any analysis but the landscape plan, and there it is
//      reported apart from the co-op's woodlots;
//  CX6 a public outline that a member's reviewed woodlot covers is that woodlot: it is counted
//      as joined and left out of the public rows, so no land is counted twice;
//  CX7 the fetch is the steward's own browser asking the public parcel map, only on a press,
//      with a box around the project's lines rounded outward to a hundredth of a degree. The
//      note beside the button says who is contacted;
//  CX8 the outlines are never public: they are in no public profile, invitation or agent tool.
//      Members of the co-op see them on the map, as they could on the state's own map.
import { PARCEL_SOURCES, parcelSource, ringAreaM2, thinRing } from './public-parcels.mjs';

export const CONTEXT_LIMITS = Object.freeze({
  // Set by time: the landscape plan on 61 real lines with 1,313 real outlines took 2.5 s on a
  // development machine, about 10 s on the production server, against a 25 s deadline.
  outlines: 2000,
  bytes: 450_000,
  corners: 120,
  pageSize: 500,
  // The largest box a fetch may ask about, in degrees a side (about 20 km).
  boxDegrees: 0.25,
  rows: 60,
});
export const CONTEXT_THIN_M = 3;
export const CONTEXT_PREFIX = 'public:';
export const CONTEXT_LABEL = 'Fetch public parcel lines for this landscape';
export const contextNotice = (source) =>
  `This asks ${source.who}, for the parcel outlines in a box around this project’s lines. They will see your internet address and that box. Only outlines are asked for: no owner names, addresses or values. The outlines are then stored with this project (each as a shape and a number) so the landscape plan can show what it asks of every parcel, including land whose owner has not joined. Members of this co-op can see them; no one else can. You can remove them at any time.`;
export const CONTEXT_BEFORE = `Public parcel lines are available where there is a public parcel map (${PARCEL_SOURCES.map((s) => s.place).join(', ')} so far). ${contextNotice(PARCEL_SOURCES[0])}`;

const fail = (message, status = 400) => { throw Object.assign(new Error(message), { status }); };
const r5 = (v) => Math.round(v * 1e5) / 1e5;
const bytes = (value) => new TextEncoder().encode(JSON.stringify(value)).length;
const finite = (p) => Array.isArray(p) && p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]);
const inBox = ([w, s, e, n], [x, y]) => x >= w && x <= e && y >= s && y <= n;

/** CX7: the box to ask about, around the lines and areas of the project's layers. */
export function contextBox(layers) {
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  const visit = (c) => {
    if (finite(c) && typeof c[0] === 'number') { w = Math.min(w, c[0]); e = Math.max(e, c[0]); s = Math.min(s, c[1]); n = Math.max(n, c[1]); }
    else if (Array.isArray(c)) c.forEach(visit);
  };
  for (const key of ['streams', 'connectors', 'coreAreas', 'retained']) for (const f of layers?.[key] ?? []) visit(f?.geometry?.coordinates);
  if (!Number.isFinite(w)) fail('Save and review the project’s lines first: the box to ask about is drawn around them.');
  const box = [Math.floor(w * 100 + 1e-9) / 100, Math.floor(s * 100 + 1e-9) / 100, Math.ceil(e * 100 - 1e-9) / 100, Math.ceil(n * 100 - 1e-9) / 100];
  if (box[2] - box[0] > CONTEXT_LIMITS.boxDegrees + 1e-9 || box[3] - box[1] > CONTEXT_LIMITS.boxDegrees + 1e-9)
    fail('This project’s lines cover too large an area to fetch parcel lines for in one go (about 20 km a side at most).');
  return box;
}

/** CX2, CX7: one page of the request. It holds the box, and asks for outlines and a row number to page by. */
export function contextQuery(source, box, offset = 0) {
  const q = new URLSearchParams({
    f: 'geojson',
    where: '1=1',
    geometry: box.join(','),
    geometryType: 'esriGeometryEnvelope',
    inSR: '4326',
    outSR: '4326',
    spatialRel: 'esriSpatialRelIntersects',
    outFields: source.field,
    returnGeometry: 'true',
    geometryPrecision: '5',
    maxAllowableOffset: '0.00003',
    orderByFields: source.field,
    resultOffset: String(offset),
    resultRecordCount: String(CONTEXT_LIMITS.pageSize),
  });
  return `${source.url}?${q}`;
}
/** How many pages may be asked for before the answer cannot fit (CX3). */
export const CONTEXT_PAGES = Math.ceil(CONTEXT_LIMITS.outlines / CONTEXT_LIMITS.pageSize) + 1;

// A ring as it is stored: open, rounded, thinned, no repeats. null when it is not a usable shape.
function storedRing(ring) {
  const out = [];
  for (const p of Array.isArray(ring) ? ring : []) {
    if (!finite(p)) return null;
    const q = [r5(Number(p[0])), r5(Number(p[1]))];
    if (!out.length || out.at(-1)[0] !== q[0] || out.at(-1)[1] !== q[1]) out.push(q);
  }
  if (out.length > 1 && out[0][0] === out.at(-1)[0] && out[0][1] === out.at(-1)[1]) out.pop();
  if (out.length < 3) return null;
  let thin = out;
  for (const tolerance of [CONTEXT_THIN_M, 6, 12, 25, 50, 100]) {
    thin = thinRing(out, tolerance);
    if (thin.length <= CONTEXT_LIMITS.corners) break;
  }
  return thin.length >= 3 && thin.length <= CONTEXT_LIMITS.corners && ringAreaM2(thin) >= 1 ? thin : null;
}

/**
 * CX2: the pages of an answer as rings to store. Every property is dropped here; a parcel in
 * several pieces gives one ring a piece; holes are left out. Returns { outlines, skipped }.
 */
export function contextFromAnswers(answers) {
  const outlines = [];
  let skipped = 0;
  for (const answer of answers ?? [])
    for (const f of answer?.features ?? []) {
      const g = f?.geometry;
      const polygons = g?.type === 'Polygon' ? [g.coordinates] : g?.type === 'MultiPolygon' ? g.coordinates : [];
      for (const polygon of polygons) {
        const ring = storedRing(polygon?.[0]);
        if (ring) outlines.push(ring); else skipped += 1;
      }
    }
  return { outlines, skipped };
}
export const answerHasMore = (answer) => answer?.exceededTransferLimit === true || answer?.properties?.exceededTransferLimit === true;

/**
 * CX2, CX3: what the server stores from a save command, rebuilt from numbers alone.
 * `payload` is { source, box, outlines }; anything else in it is ignored.
 */
export function cleanContext(payload, now) {
  const source = PARCEL_SOURCES.find((s) => s.id === payload?.source) ?? fail('Choose a public parcel map this service names.');
  const box = Array.isArray(payload?.box) && payload.box.length === 4 && payload.box.every(Number.isFinite) ? payload.box.map((v) => Math.round(v * 100) / 100) : fail('The box that was asked about is required.');
  if (!(box[0] < box[2] && box[1] < box[3]) || box[2] - box[0] > CONTEXT_LIMITS.boxDegrees + 1e-9 || box[3] - box[1] > CONTEXT_LIMITS.boxDegrees + 1e-9) fail('The box that was asked about is not usable.');
  if (!parcelSource([box[0], box[1]]) || !parcelSource([box[2], box[3]])) fail(`That box is outside ${source.place}’s parcel map.`);
  if (!Array.isArray(payload?.outlines) || !payload.outlines.length) fail('No parcel outlines were sent.');
  if (payload.outlines.length > CONTEXT_LIMITS.outlines) fail(`There are more than ${CONTEXT_LIMITS.outlines} parcel outlines in this area. Fetch a smaller landscape.`, 413);
  // A parcel that crosses the box may reach beyond it, but not beyond the source's own area.
  const outlines = payload.outlines.map((ring, i) => {
    const stored = storedRing(ring) ?? fail(`Parcel outline ${i + 1} is not a usable shape.`);
    if (!stored.every((p) => inBox(source.box, p))) fail(`Parcel outline ${i + 1} is outside ${source.place}’s parcel map.`);
    return stored;
  });
  const record = { source: source.id, credit: source.credit, box, fetchedAt: now, outlines };
  if (bytes(record) > CONTEXT_LIMITS.bytes) fail(`These parcel outlines are too large to store (over ${CONTEXT_LIMITS.bytes / 1000} KB). Fetch a smaller landscape.`, 413);
  return record;
}

/** The record a project holds, or null. */
export const contextRecord = (s, projectId) => (s?.contextParcels ?? []).find((r) => r.projectId === projectId) ?? null;
export const contextId = (index) => `${CONTEXT_PREFIX}${index + 1}`;
export const isContextId = (id) => typeof id === 'string' && id.startsWith(CONTEXT_PREFIX);

const inside = (ring, [x, y]) => {
  let within = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) within = !within;
  }
  return within;
};
// A point that is inside a ring: the middle of the widest run of its mid-height line.
function innerPoint(ring) {
  let s = Infinity, n = -Infinity;
  for (const p of ring) { s = Math.min(s, p[1]); n = Math.max(n, p[1]); }
  const y = (s + n) / 2 + 1.23e-7, xs = [];
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (yi > y !== yj > y) xs.push(((xj - xi) * (y - yi)) / (yj - yi) + xi);
  }
  xs.sort((a, b) => a - b);
  let best = null, widest = -1;
  for (let i = 0; i + 1 < xs.length; i += 2) if (xs[i + 1] - xs[i] > widest) { widest = xs[i + 1] - xs[i]; best = [(xs[i] + xs[i + 1]) / 2, y]; }
  return best ?? ring[0];
}
const outerRings = (geometry) =>
  (geometry?.type === 'Polygon' ? [geometry.coordinates] : geometry?.type === 'MultiPolygon' ? geometry.coordinates : [])
    .map((polygon) => (polygon?.[0] ?? []).slice(0, -1)).filter((ring) => ring.length >= 3);

/**
 * CX5, CX6: the public outlines as parcels for the landscape plan, each with an id that marks
 * it public, leaving out every outline a member's woodlot covers. `woodlots` are the project's
 * reviewed parcel features. Returns { features, joined } where joined counts the outlines left out.
 */
export function contextForLandscape(record, woodlots) {
  if (!record?.outlines?.length) return { features: [], joined: 0 };
  const rings = (woodlots ?? []).flatMap((f) => outerRings(f?.geometry));
  const points = rings.map(innerPoint);
  const features = [];
  let joined = 0;
  record.outlines.forEach((ring, i) => {
    const middle = innerPoint(ring);
    if (rings.some((w) => inside(w, middle)) || points.some((p) => inside(ring, p))) { joined += 1; return; }
    features.push({ type: 'Feature', properties: { dfm_id: contextId(i) }, geometry: { type: 'Polygon', coordinates: [[...ring, ring[0]]] } });
  });
  return { features, joined };
}

/** What the screen says about a project's stored outlines. */
export function contextWords(record) {
  if (!record) return 'No public parcel lines are stored for this project.';
  const day = new Date(record.fetchedAt).toISOString().slice(0, 10);
  return `${record.outlines.length} public parcel ${record.outlines.length === 1 ? 'outline is' : 'outlines are'} stored for this project (fetched ${day}). Each is a shape and a number: nothing about an owner is held. Tax-map lines, not a survey. Source: ${record.credit}.`;
}
