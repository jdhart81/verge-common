// Corridor sides: which sides of a member's own land the co-op's mapped corridor runs on past,
// for the "Bring in a neighbor" card. Invariants (tests in tests/corridor-sides.test.mjs):
//  WJ4 it is worked out in the member's browser from exactly two things: the latest reviewed
//      corridor shapes and the member's own reviewed outline. It never reads other members' land,
//      so it never shows where the open stretches are (OS2: those stay steward-only). Nothing
//      is stored or sent. The words carry the standing limit: structural connectivity only. With
//      no outline or no corridor there is no sides line.
//
// Method: points just outside the outline (each boundary point pushed a little further from the
// land's middle) are tested against the corridor shapes. A side is named when the corridor lies
// just beyond that part of the boundary. Measured in a local flat frame, which is accurate enough
// at the scale of one property.
import { coopNetwork } from './woodlot-network.mjs';

const SIDES = ['north', 'east', 'south', 'west'];
const SHAPES = new Set(['Polygon', 'MultiPolygon', 'LineString', 'MultiLineString']);
const M_PER_DEG_LAT = 110_540;
const M_PER_DEG_LON = 111_320;
const SAMPLES = 96;

export const SIDES_LIMIT = '(This is about the map’s shapes only, structural connectivity only, not about the land or anyone’s plans.)';

const geometryOf = (item) => (item?.type === 'Feature' ? item.geometry : item);
const polygonsOf = (g) => (g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []);
const linesOf = (g) => (g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : []);

function inRing(point, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (yi > point[1] !== yj > point[1] && point[0] < ((xj - xi) * (point[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
const inPolygon = (point, rings) => inRing(point, rings[0]) && !rings.slice(1).some((hole) => inRing(point, hole));
function segmentDistance(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const len = dx * dx + dy * dy;
  const t = len ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len)) : 0;
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

/** Points along a closed ring, about evenly spaced. */
function densify(ring, count) {
  const edges = [];
  let total = 0;
  for (let i = 1; i < ring.length; i++) {
    const length = Math.hypot(ring[i][0] - ring[i - 1][0], ring[i][1] - ring[i - 1][1]);
    edges.push([ring[i - 1], ring[i], length]);
    total += length;
  }
  if (!total) return [];
  const points = [];
  for (let k = 0; k < count; k++) {
    let d = (k / count) * total;
    for (const [a, b, length] of edges) {
      if (d <= length) {
        const t = length ? d / length : 0;
        points.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
        break;
      }
      d -= length;
    }
  }
  return points;
}

/**
 * WJ4: the sides of the outline the corridor runs on past, in the order north, east, south,
 * west. `corridors` is an array of corridor shapes (GeoJSON geometries or features: polygons or
 * lines); `outline` is one Polygon or MultiPolygon, the member's own land. Nothing else is read.
 */
export function corridorSides(corridors, outline) {
  if (!Array.isArray(corridors)) throw new TypeError('Pass the corridor shapes as a list.');
  const shapes = corridors.map((item) => {
    if (item && (('createdBy' in item) || ('boundaries' in item) || ('parcelId' in item)))
      throw new TypeError('Corridor sides read corridor shapes only, never land records.');
    const g = geometryOf(item);
    return g && SHAPES.has(g.type) ? g : null;
  }).filter(Boolean);
  const land = geometryOf(outline);
  if (!shapes.length || !land || !['Polygon', 'MultiPolygon'].includes(land.type)) return [];
  const landPolygons = polygonsOf(land).filter((rings) => rings?.[0]?.length >= 4);
  if (!landPolygons.length) return [];

  // a local flat frame in metres around the land's middle
  const all = landPolygons.flatMap((rings) => rings[0]);
  const lon0 = all.reduce((s, p) => s + p[0], 0) / all.length;
  const lat0 = all.reduce((s, p) => s + p[1], 0) / all.length;
  const k = Math.cos((lat0 * Math.PI) / 180);
  const local = ([lon, lat]) => [(lon - lon0) * k * M_PER_DEG_LON, (lat - lat0) * M_PER_DEG_LAT];
  const landLocal = landPolygons.map((rings) => rings.map((ring) => ring.map(local)));
  const outer = landLocal.flatMap((rings) => rings[0]);
  const middle = [outer.reduce((s, p) => s + p[0], 0) / outer.length, outer.reduce((s, p) => s + p[1], 0) / outer.length];
  const radius = Math.max(...outer.map((p) => Math.hypot(p[0] - middle[0], p[1] - middle[1])));
  if (!(radius > 0)) return [];
  const step = Math.max(5, radius * 0.08);

  const corridorPolygons = shapes.flatMap((g) => polygonsOf(g)).map((rings) => rings.map((ring) => ring.map(local)));
  const corridorLines = shapes.flatMap((g) => linesOf(g)).map((line) => line.map(local));
  const onCorridor = (p) =>
    corridorPolygons.some((rings) => inPolygon(p, rings)) ||
    corridorLines.some((line) => line.some((a, i) => i > 0 && segmentDistance(p, line[i - 1], a) <= step));
  const onLand = (p) => landLocal.some((rings) => inPolygon(p, rings));

  const found = new Set();
  for (const rings of landLocal)
    for (const point of densify(rings[0], SAMPLES)) {
      const dx = point[0] - middle[0], dy = point[1] - middle[1];
      const length = Math.hypot(dx, dy);
      if (!length) continue;
      const probe = [point[0] + (dx / length) * step, point[1] + (dy / length) * step];
      if (onLand(probe) || !onCorridor(probe)) continue;
      const bearing = (Math.atan2(dx, dy) * 180) / Math.PI;                    // 0 = north, 90 = east
      found.add(SIDES[Math.round(((bearing + 360) % 360) / 90) % 4]);
    }
  return SIDES.filter((side) => found.has(side));
}

const list = (sides) =>
  sides.length <= 1 ? sides.join('') : `${sides.slice(0, -1).join(', ')} and ${sides.at(-1)}`;

/** WJ4: the line on the card, or '' when there are no sides to name. */
export function sidesLine(sides) {
  if (!Array.isArray(sides) || !sides.length) return '';
  return `The mapped corridor runs on past the ${list(sides)} ${sides.length === 1 ? 'side' : 'sides'} of your land. The neighbors there are the ones to ask first. ${SIDES_LIMIT}`;
}

/**
 * WJ4: from the member view, only the two inputs: the latest reviewed corridor layers
 * (coopNetwork) and the member's own latest reviewed outline. Other land is never passed on.
 */
export function memberSides(view) {
  const corridors = coopNetwork(view).features.map((f) => f.geometry);
  const own = (view?.parcels ?? [])
    .filter((parcel) => parcel?.mine === true && parcel.status !== 'withdrawn')
    .map((parcel) => parcel.boundaries?.at(-1))
    .find((boundary) => boundary?.status === 'reviewed' && ['Polygon', 'MultiPolygon'].includes(boundary.geometry?.type));
  if (!own || !corridors.length) return [];
  return corridorSides(corridors, own.geometry);
}
