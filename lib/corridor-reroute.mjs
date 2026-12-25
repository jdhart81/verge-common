// Re-routing a corridor around land whose owner said no (docs/WOODLAND.md, "Re-routing").
// Invariants (tests in tests/corridor-reroute.test.mjs):
//  RR1 land counts as "said no" only by its landowner's own act: they declined a consent
//      proposed for it, or they revoked their consent. Silence is not a no: land with no
//      consent yet is left alone. Only reviewed outlines are used, and withdrawn land is not;
//  RR2 after re-routing no spine line (stream or link) comes within the clearance of land that
//      said no. The clearance is half the widest corridor width in the settings plus a margin;
//  RR3 a detour is drawn only for a line that passes through: it starts and ends on the original
//      line and goes the shorter way around. Pieces of land that said no and lie closer together
//      than twice the clearance are treated as one, so a detour never squeezes between them
//      inside the clearance. A line that only ends in such land is cut back, no detour is
//      drawn, and the gap is reported. Nothing is guessed;
//  RR4 the result is a draft of lines and nothing else. It is not saved here; saving goes through
//      the usual new version and a second steward's review, and land a detour crosses still
//      needs its own owner's consent;
//  RR5 the words say what was measured and what was not looked at: a detour is geometry around
//      an outline. It does not know woods, roads, houses or wet ground; structural connectivity
//      only;
//  RR6 places, never people: the result names no parcel, member or owner.
import { buffer } from '@turf/buffer';
import { union } from '@turf/union';

export const REROUTE_MARGIN_M = 5;
/** The pinch margin of @viridis/dfm-core's deriveSpine (tests check the drawn corridors against it). */
const ENGINE_PINCH_MARGIN = 0.1;
export const DETOUR_NAME = 'Detour (draft)';
export const REROUTE_LIMIT =
  'A detour is drawn from the outlines only. It does not know where woods, roads, houses or wet ground are, so walk it and move it before a second steward reviews it. Land a detour crosses needs its own owner’s consent. Structural connectivity only, not a claim about wildlife movement.';
const POLYGONS = new Set(['Polygon', 'MultiPolygon']);
const feature = (geometry, properties = {}) => ({ type: 'Feature', properties, geometry });

/** RR1, RR6: outlines of land in this project whose landowner said no, as bare shapes. `view` is memberView(...).state. */
export function declinedLand(view, projectId) {
  return (view?.parcels ?? [])
    .filter((parcel) => parcel?.projectId === projectId && parcel.status !== 'withdrawn')
    .filter((parcel) => {
      const consent = parcel.consents?.at(-1);
      if (!consent) return false;
      if (consent.status === 'declined') return true;
      return consent.status === 'revoked' && consent.revokedBy === parcel.createdBy;
    })
    .map((parcel) => parcel.boundaries?.at(-1))
    .filter((boundary) => boundary?.status === 'reviewed' && POLYGONS.has(boundary.geometry?.type))
    .map((boundary) => feature(boundary.geometry));
}

/** RR2: how far a line must stay from land that said no, in metres. */
export function clearanceM(params = {}) {
  // Where no width is recorded the engine draws the minimum plus its pinch margin, rounded up to the next 5 m, and
  // streams may have their own widths by order: all of them count towards the widest.
  const drawn = Number.isFinite(params.minWidthM) ? (Math.floor((params.minWidthM * (1 + ENGINE_PINCH_MARGIN)) / 5) + 1) * 5 : undefined;
  const widths = [drawn, params.connectorWidthM, ...Object.values(params.spineWidthByOrderM ?? {})].filter((w) => Number.isFinite(w) && w > 0);
  return (widths.length ? Math.max(...widths) : 30) / 2 + REROUTE_MARGIN_M;
}

// ---- plane geometry in metres around a local origin -------------------------------------
const plane = (origin) => {
  const k = Math.cos((origin[1] * Math.PI) / 180) * 111_320, m = 110_540;
  return {
    to: ([lon, lat]) => [(lon - origin[0]) * k, (lat - origin[1]) * m],
    from: ([x, y]) => [Math.round((origin[0] + x / k) * 1e7) / 1e7, Math.round((origin[1] + y / m) * 1e7) / 1e7],
  };
};
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const length = (points) => points.slice(1).reduce((sum, p, i) => sum + dist(points[i], p), 0);
/** Where segment ab meets segment cd: { t, u } along each, or null. */
function meet(a, b, c, d) {
  const rx = b[0] - a[0], ry = b[1] - a[1], sx = d[0] - c[0], sy = d[1] - c[1];
  const den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-12) return null;
  const t = ((c[0] - a[0]) * sy - (c[1] - a[1]) * sx) / den, u = ((c[0] - a[0]) * ry - (c[1] - a[1]) * rx) / den;
  return t >= 0 && t <= 1 && u >= 0 && u < 1 ? { t, u } : null;
}
function inside(point, ring) {
  let within = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (yi > point[1] !== yj > point[1] && point[0] < ((xj - xi) * (point[1] - yi)) / (yj - yi) + xi) within = !within;
  }
  return within;
}
/** Every place a line crosses a closed ring, in order along the line. */
function crossings(line, ring) {
  const found = [];
  for (let i = 0; i < line.length - 1; i++)
    for (let j = 0; j < ring.length - 1; j++) {
      const hit = meet(line[i], line[i + 1], ring[j], ring[j + 1]);
      if (hit) found.push({ at: i + hit.t, ring: j + hit.u, point: [line[i][0] + (line[i + 1][0] - line[i][0]) * hit.t, line[i][1] + (line[i + 1][1] - line[i][1]) * hit.t] });
    }
  return found.sort((a, b) => a.at - b.at);
}
/** The part of a line between two positions along it. */
function slice(line, from, to) {
  const at = (pos) => {
    const i = Math.min(Math.floor(pos), line.length - 2), t = pos - i;
    return [line[i][0] + (line[i + 1][0] - line[i][0]) * t, line[i][1] + (line[i + 1][1] - line[i][1]) * t];
  };
  const points = [at(from)];
  for (let i = Math.floor(from) + 1; i <= Math.ceil(to) - 1; i++) points.push(line[i]);
  points.push(at(to));
  return points.filter((p, i) => i === 0 || dist(p, points[i - 1]) > 1e-6);
}
/** The two ways around a closed ring from one ring position to another. */
function around(ring, a, b) {
  const open = ring.slice(0, -1), n = open.length;
  const walk = (start, end, step) => {
    const points = [start.point];
    let i = step > 0 ? Math.floor(start.ring) + 1 : Math.floor(start.ring);
    const stop = step > 0 ? Math.floor(end.ring) : Math.floor(end.ring) + 1;
    const forwardSameSegment = step > 0 && Math.floor(start.ring) === Math.floor(end.ring) && end.ring >= start.ring;
    const backSameSegment = step < 0 && Math.floor(start.ring) === Math.floor(end.ring) && end.ring <= start.ring;
    if (!forwardSameSegment && !backSameSegment)
      for (let count = 0; count < n; count++) {
        points.push(open[((i % n) + n) % n]);
        if ((((i - stop) % n) + n) % n === 0) break;
        i += step;
      }
    points.push(end.point);
    return points.filter((p, k) => k === 0 || dist(p, points[k - 1]) > 1e-6);
  };
  return [walk(a, b, 1), walk(a, b, -1)];
}

/**
 * RR2 to RR4: the spine lines re-routed around land that said no.
 * `layers` holds `streams` and `connectors` (LineString features); `declined` is declinedLand(...).
 * Returns { changed, streams, connectors, detours, gaps, removed, addedM, obstacles }.
 */
export function rerouteAround(layers, declined, { params = {}, newId = () => crypto.randomUUID() } = {}) {
  const streams = layers?.streams ?? [], connectors = layers?.connectors ?? [];
  const nothing = { changed: false, streams, connectors, detours: 0, gaps: [], removed: 0, addedM: 0, obstacles: 0 };
  if (!declined?.length || !(streams.length + connectors.length)) return nothing;
  const clearance = clearanceM(params);
  const padded = declined.map((f) => buffer(f, clearance, { units: 'meters', steps: 6 })).filter(Boolean);
  if (!padded.length) return nothing;
  const whole = padded.length === 1 ? padded[0] : union({ type: 'FeatureCollection', features: padded });
  const outer = (whole.geometry.type === 'Polygon' ? [whole.geometry.coordinates] : whole.geometry.coordinates).map((polygon) => polygon[0]);
  const { to, from } = plane(outer[0][0]);
  const rings = outer.map((ring) => ring.map(to));
  const out = { streams: [], connectors: [] }, extra = [], gaps = [];
  let detours = 0, removed = 0, addedM = 0, changed = false;

  for (const layer of ['streams', 'connectors'])
    for (const line of layers[layer] ?? []) {
      let pieces = [line.geometry.coordinates.map(to)];
      let touched = false;
      for (const ring of rings) {
        const next = [];
        for (const piece of pieces) {
          const hits = crossings(piece, ring);
          const startsInside = inside(piece[0], ring);
          if (!hits.length) {
            if (startsInside) {
              touched = true;                      // the whole piece lies on land that said no
              continue;
            }
            next.push(piece);
            continue;
          }
          touched = true;
          const marks = [{ at: 0 }, ...hits, { at: piece.length - 1 }];
          let within = startsInside;
          for (let i = 0; i < marks.length - 1; i++) {
            const a = marks[i], b = marks[i + 1];
            if (!within) {
              if (b.at - a.at > 1e-9) next.push(slice(piece, a.at, b.at));
            } else if (a.point && b.point) {
              // RR3: a through crossing. Go around on the shorter side that is clear of the rest.
              const skipped = length(slice(piece, a.at, b.at));
              // The padded outlines were merged, so a way along one of them is clear of the rest.
              const way = around(ring, a, b).sort((x, y) => length(x) - length(y))[0];
              extra.push(way);
              detours++;
              addedM += Math.max(0, length(way) - skipped);
            } else gaps.push('A line ends in land that said no. It was cut back to the edge and no detour was drawn.');
            within = !within;
          }
        }
        pieces = next;
      }
      if (!touched) {
        out[layer].push(line);
        continue;
      }
      changed = true;
      const kept = pieces.filter((piece) => piece.length >= 2 && length(piece) >= 1);
      if (!kept.length) removed++;
      kept.forEach((piece, i) =>
        out[layer].push({ ...line, properties: { ...line.properties, dfm_id: i === 0 ? line.properties.dfm_id : newId() }, geometry: { type: 'LineString', coordinates: piece.map(from) } }),
      );
    }
  for (const way of extra)
    out.connectors.push(feature({ type: 'LineString', coordinates: way.map(from) }, { dfm_id: newId(), name: DETOUR_NAME, kind: 'planned' }));
  if (!changed) return { ...nothing, obstacles: rings.length };
  return { changed: true, streams: out.streams, connectors: out.connectors, detours, gaps: [...new Set(gaps)], removed, addedM: Math.round(addedM), obstacles: rings.length };
}

/** RR5: what to tell the steward. */
export function rerouteWords(result) {
  if (!result?.obstacles) return 'No landowner in this project has said no, so there is nothing to route around.';
  if (!result.changed) return 'No stream or link line comes close to land that said no. Nothing was changed.';
  const parts = [`Lines were cut back from land that said no${result.detours ? `, and ${result.detours} ${result.detours === 1 ? 'detour was' : 'detours were'} drawn around it (about ${result.addedM} m longer in all)` : ''}.`];
  if (result.removed) parts.push(`${result.removed} ${result.removed === 1 ? 'line lay' : 'lines lay'} wholly on that land and ${result.removed === 1 ? 'was' : 'were'} removed.`);
  parts.push(...result.gaps);
  parts.push('This is a draft: check it on the map, then save it for a second steward’s review.');
  parts.push(REROUTE_LIMIT);
  return parts.join(' ');
}
