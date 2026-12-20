// Public parcel lines as a starting outline. The landscape's plan comes first and each owner's
// land is a node in it, so an owner who joins should find their boundary already on the map and
// only confirm or correct it (docs/WOODLAND.md, "The landscape first"). Pure: the screen is
// components/boundary-map.tsx.
// Invariants (tests in tests/public-parcels.test.mjs):
//  PP1 nothing is fetched until the member presses the button, and the note beside it says who
//      is contacted. The request carries a box about 2 km across around the middle of the map,
//      rounded outward to a hundredth of a degree, and nothing else;
//  PP2 only outlines are asked for. The one field requested is the service's own row number.
//      Owner names, addresses, values and the parcel's tax id are never requested, so they never
//      reach the browser;
//  PP3 the lines are offered only where a source is named (Vermont so far). Elsewhere the member
//      is told so and no request is made;
//  PP4 nothing fetched is kept or sent to VergeCommon. The lines are drawn in this browser. Only
//      the one outline the member chooses becomes their draft, which they save as they would a
//      drawn one;
//  PP5 a chosen outline is changed only as far as the boundary rules need, and the member is
//      told how: the outer ring is used (holes are dropped), one piece of a parcel in several
//      pieces, and corners are thinned by the smallest tolerance from OUTLINE_TOLERANCES_M that
//      brings it to MAX_CORNERS or fewer. An outline that cannot be brought within the rules is
//      refused in plain words;
//  PP6 a public line is a tax map, not a survey. It never replaces corners the member has
//      placed: it is offered only while the draft is empty, and the words that come with it say
//      to check it;
//  PP7 the source is credited where its lines are shown.
import { MAX_BOUNDARY_BYTES, MAX_CORNERS, draftText } from './boundary-editor.mjs';
import { validateBoundary } from './monitoring.mjs';

export const PARCEL_SOURCES = Object.freeze([
  Object.freeze({
    id: 'vermont',
    place: 'Vermont',
    // west, south, east, north
    box: Object.freeze([-73.45, 42.72, -71.46, 45.02]),
    host: 'https://services1.arcgis.com/BkFxaEFNwHqX3tAw/',
    url: 'https://services1.arcgis.com/BkFxaEFNwHqX3tAw/arcgis/rest/services/FS_VCGI_OPENDATA_Cadastral_VTPARCELS_poly_standardized_parcels_SP_v1/FeatureServer/0/query',
    field: 'OBJECTID',
    credit: 'Vermont Center for Geographic Information, Vermont Parcel Program (public data)',
    who: 'the Vermont Center for Geographic Information, whose parcel map is hosted by Esri',
  }),
]);
export const PARCEL_HALF_BOX_DEGREES = 0.005;
export const PARCEL_MAX_RESULTS = 300;
export const PARCEL_MIN_ZOOM = 13;
export const OUTLINE_TOLERANCES_M = Object.freeze([0, 1, 2, 4, 8, 16, 32]);
export const PARCELS_LABEL = 'Show public parcel lines';
export const PARCELS_OUTSIDE = 'Public parcel lines are available for Vermont only so far. Draw your outline by tapping its corners.';
export const PARCELS_ZOOM = 'Zoom in to your land first, then show the parcel lines.';
export const PARCELS_DRAFT = 'Clear your outline first. A public line never replaces corners you placed.';
export const parcelsNotice = (source) =>
  `This asks ${source.who}, for the parcel outlines in a box about 2 km across around the middle of the map. They will see your internet address and that box. Only outlines are asked for: no owner names, addresses or values. Nothing is saved until you choose an outline and save it yourself.`;

// PP1: shown beside the button before it is pressed.
export const PARCELS_BEFORE = `${PARCELS_LABEL} starts your outline from the public parcel map where there is one (${PARCEL_SOURCES.map((s) => s.place).join(', ')} so far). ${parcelsNotice(PARCEL_SOURCES[0])}`;

const inBox = ([west, south, east, north], [lon, lat]) => lon >= west && lon <= east && lat >= south && lat <= north;
const finite = (p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]);

/** PP3: the source that covers a point, or null. */
export const parcelSource = (point) => (finite(point) ? (PARCEL_SOURCES.find((s) => inBox(s.box, point)) ?? null) : null);

/** PP1: the box to ask about, [west, south, east, north], around the middle of the map. */
export function parcelBox(centre) {
  if (!finite(centre)) throw new Error('The map has no middle to ask about yet.');
  const down = (v) => Math.floor((v - PARCEL_HALF_BOX_DEGREES) * 100 + 1e-9) / 100, up = (v) => Math.ceil((v + PARCEL_HALF_BOX_DEGREES) * 100 - 1e-9) / 100;
  return [down(centre[0]), down(centre[1]), up(centre[0]), up(centre[1])];
}

/** PP1, PP2: the address of the request. It holds the box, and asks for outlines and a row number. */
export function parcelQuery(source, box) {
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
    geometryPrecision: '6',
    resultRecordCount: String(PARCEL_MAX_RESULTS),
  });
  return `${source.url}?${q}`;
}

const r6 = (v) => Math.round(v * 1e6) / 1e6;
const metres = (ring) => {
  const k = Math.cos((ring[0][1] * Math.PI) / 180) * 111320;
  return ring.map(([x, y]) => [x * k, y * 111320]);
};
/** Area of an open ring in square metres. */
export function ringAreaM2(ring) {
  if (!ring?.length) return 0;
  const m = metres(ring);
  let twice = 0;
  for (let i = 0; i < m.length; i++) { const a = m[i], b = m[(i + 1) % m.length]; twice += a[0] * b[1] - b[0] * a[1]; }
  return Math.abs(twice) / 2;
}
const openRing = (ring) => {
  const pts = (Array.isArray(ring) ? ring : []).filter(finite).map(([x, y]) => [r6(x), r6(y)]);
  const out = [];
  for (const p of pts) if (!out.length || out.at(-1)[0] !== p[0] || out.at(-1)[1] !== p[1]) out.push(p);
  if (out.length > 1 && out[0][0] === out.at(-1)[0] && out[0][1] === out.at(-1)[1]) out.pop();
  return out;
};

/**
 * PP2, PP5: the answer as outlines to draw and choose from. One entry per piece of land: a parcel
 * in several pieces gives several, each saying how many pieces its parcel has. Only the ring
 * survives; every property of the answer is dropped here.
 * Returns { outlines: [{ ring, holes, pieces }], more } where `more` is true when the service
 * held back results.
 */
export function parcelsFromAnswer(answer) {
  const outlines = [];
  for (const f of answer?.features ?? []) {
    const g = f?.geometry;
    const polygons = g?.type === 'Polygon' ? [g.coordinates] : g?.type === 'MultiPolygon' ? g.coordinates : [];
    const parts = [];
    for (const polygon of polygons) {
      const ring = openRing(polygon?.[0]);
      if (ring.length >= 3 && ringAreaM2(ring) > 0) parts.push({ ring, holes: Math.max(0, (polygon?.length ?? 1) - 1) });
    }
    for (const part of parts) outlines.push({ ...part, pieces: parts.length });
  }
  return { outlines, more: answer?.exceededTransferLimit === true || answer?.properties?.exceededTransferLimit === true };
}

const inside = (ring, [x, y]) => {
  let within = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) within = !within;
  }
  return within;
};
/** The outline a point lies in; where outlines overlap, the smallest. -1 when none. */
export function outlineAt(outlines, point) {
  let best = -1, least = Infinity;
  (outlines ?? []).forEach((o, i) => {
    if (!inside(o.ring, point)) return;
    const area = ringAreaM2(o.ring);
    if (area < least) { least = area; best = i; }
  });
  return best;
}

// Keep the fewest points of an open line that stay within `tolerance` metres of it.
function thinLine(m, a, b, tolerance, keep) {
  const spans = [[a, b]];
  while (spans.length) {
    const [s, e] = spans.pop();
    const ax = m[s][0], ay = m[s][1], dx = m[e][0] - ax, dy = m[e][1] - ay, length = Math.hypot(dx, dy);
    let far = -1, most = 0;
    for (let i = s + 1; i < e; i++) {
      const px = m[i][0] - ax, py = m[i][1] - ay;
      const d = length ? Math.abs(px * dy - py * dx) / length : Math.hypot(px, py);
      if (d > most) { most = d; far = i; }
    }
    if (most > tolerance) { keep.add(far); spans.push([s, far], [far, e]); }
  }
}
/** A closed ring thinned to within `tolerance` metres. Its first corner and the one farthest from it stay. */
export function thinRing(ring, tolerance) {
  if (!(tolerance > 0) || ring.length <= 4) return ring.map((p) => [...p]);
  const m = metres(ring);
  let far = 1, most = -1;
  for (let i = 1; i < m.length; i++) { const d = Math.hypot(m[i][0] - m[0][0], m[i][1] - m[0][1]); if (d > most) { most = d; far = i; } }
  const closed = [...m, m[0]], keep = new Set([0, far]);
  thinLine(closed, 0, far, tolerance, keep);
  thinLine(closed, far, closed.length - 1, tolerance, keep);
  return ring.filter((_, i) => keep.has(i)).map((p) => [...p]);
}

/**
 * PP5: a chosen outline as a draft boundary. Returns { text, points, toleranceM, holes, pieces }
 * or throws, in words for the member, when no tolerance brings it within the boundary rules.
 */
export function outlineForDraft(outline) {
  for (const toleranceM of OUTLINE_TOLERANCES_M) {
    const points = thinRing(outline.ring, toleranceM);
    if (points.length < 3 || points.length > MAX_CORNERS) continue;
    const text = draftText(points);
    if (new TextEncoder().encode(text).length > MAX_BOUNDARY_BYTES) continue;
    try { validateBoundary(JSON.parse(text)); } catch { continue; }
    return { text, points, toleranceM, holes: outline.holes ?? 0, pieces: outline.pieces ?? 1 };
  }
  throw new Error('That parcel’s public outline is too detailed to use here. Draw your outline by tapping its corners instead.');
}

/** PP7: what to say once the lines are on the map. */
export function parcelsNote(source, { outlines, more }) {
  if (!outlines.length) return `No parcel outlines came back for this spot. Move the map to your land and try again, or draw your outline. Source: ${source.credit}.`;
  const parts = [`${outlines.length} parcel ${outlines.length === 1 ? 'outline' : 'outlines'} shown. Tap inside yours to use it as your outline.`];
  if (more) parts.push('There are more than the map can show at once: zoom in to your land and show them again.');
  parts.push(`These are tax-map lines, not a survey. Source: ${source.credit}.`);
  return parts.join(' ');
}
/** PP5, PP6: what to say once an outline is chosen. */
export function chosenNote(draft) {
  const parts = [`Your outline now follows the public parcel line (${draft.points.length} corners).`];
  if (draft.toleranceM) parts.push(`Corners were thinned to stay within ${draft.toleranceM} m of it.`);
  if (draft.holes) parts.push(`The public outline has ${draft.holes === 1 ? 'a hole' : `${draft.holes} holes`} that ${draft.holes === 1 ? 'was' : 'were'} left out.`);
  if (draft.pieces > 1) parts.push(`This parcel is mapped in ${draft.pieces} pieces; only the piece you tapped was used.`);
  parts.push('It is a tax-map line, not a survey: check it against your land and drag any corner that is wrong.');
  return parts.join(' ');
}
