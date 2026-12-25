// The co-op map: one drawing of the land a member may see, so two neighbors can see their pieces
// side by side with the corridor. Drawn in the browser from the member's own view of the co-op;
// no map provider is contacted. Invariants (tests in tests/coop-land-map.test.mjs):
//  LM1 it draws only what the viewer already holds: their own land (for a steward, every record
//      they review), outlines other owners chose to show (SL5, SL6 in lib/shared-land.mjs), the
//      corridor band of the viewer's own kept woods sketch, and the co-op's reviewed corridor;
//  LM2 land that is not shown is said as a count, with why, and never placed;
//  LM3 one projection for everything, north up and to scale, with a scale bar;
//  LM4 "side by side" compares outlines only: two pieces at most NEAR_M apart. It is not a claim
//      about habitat, movement or a legal boundary;
//  LM5 the drawing has a text equivalent with the same facts;
//  LM6 it never throws: a shape that cannot be read is left out and counted as not shown.
import { drawnRing } from './shared-land.mjs';
import { woodlotOptions } from './woodlot-options.mjs';

export const MAP_SIZE = Object.freeze({ width: 720, height: 420, padding: 48 });
export const NEAR_M = 30;
const M_PER_DEG = 111_195;
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const finite = (ring) => Array.isArray(ring) && ring.length >= 4 && ring.every((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]));

const cross = ([ax, ay], [bx, by], [cx, cy], [dx, dy]) => {
  const side = (px, py, qx, qy, rx, ry) => Math.sign((qx - px) * (ry - py) - (qy - py) * (rx - px));
  return side(ax, ay, bx, by, cx, cy) * side(ax, ay, bx, by, dx, dy) < 0 && side(cx, cy, dx, dy, ax, ay) * side(cx, cy, dx, dy, bx, by) < 0;
};
/** The nearest point to p on the segment q to r. */
const onto = ([px, py], [qx, qy], [rx, ry]) => {
  const lx = rx - qx, ly = ry - qy, length = lx * lx + ly * ly;
  const t = length ? Math.max(0, Math.min(1, ((px - qx) * lx + (py - qy) * ly) / length)) : 0;
  return [qx + t * lx, qy + t * ly];
};
const box = (ring) => [Math.min(...ring.map((p) => p[0])), Math.min(...ring.map((p) => p[1])), Math.max(...ring.map((p) => p[0])), Math.max(...ring.map((p) => p[1]))];

/** LM4: where two rings, in metres, come within NEAR_M of each other, or null. */
export function meetingPoint(a, b) {
  const p = box(a), q = box(b);
  if (p[0] - q[2] > NEAR_M || q[0] - p[2] > NEAR_M || p[1] - q[3] > NEAR_M || q[1] - p[3] > NEAR_M) return null;
  const close = [];
  const near = (from, to) => {
    if (Math.hypot(from[0] - to[0], from[1] - to[1]) > NEAR_M) return;
    close.push([(from[0] + to[0]) / 2, (from[1] + to[1]) / 2]);
  };
  for (let i = 0; i + 1 < a.length; i += 1)
    for (let j = 0; j + 1 < b.length; j += 1) {
      if (cross(a[i], a[i + 1], b[j], b[j + 1])) near(a[i], a[i]);
      near(a[i], onto(a[i], b[j], b[j + 1]));
      near(a[i + 1], onto(a[i + 1], b[j], b[j + 1]));
      near(b[j], onto(b[j], a[i], a[i + 1]));
      near(b[j + 1], onto(b[j + 1], a[i], a[i + 1]));
    }
  if (!close.length) return null;
  // the middle of the shared stretch, not just its first corner
  return [close.reduce((n, c) => n + c[0], 0) / close.length, close.reduce((n, c) => n + c[1], 0) / close.length];
}

const polygons = (geometry) => (geometry?.type === 'Polygon' ? [geometry.coordinates] : geometry?.type === 'MultiPolygon' ? geometry.coordinates : []);

/** The member's own corridor band, from the woods sketch they kept last for this land (LM1). */
function band(view, parcel, ring) {
  const sketch = (view.fieldDesigns ?? []).filter((d) => d.parcelId === parcel.id && d.kind === 'woods-corridor' && Number.isFinite(d.widthM)).at(-1);
  if (!sketch || parcel.mine !== true) return [];
  const option = woodlotOptions(ring.slice(0, -1))?.options.find((o) => o.id === sketch.direction);
  const step = option?.steps.find((x) => x.widthM === sketch.widthM);
  return polygons(step?.overlay.collection.features.find((f) => f.properties.kind === 'corridor')?.geometry);
}

/** The map for one member's view of a co-op (memberView(...).state), or null with no land to draw. */
export function coopLandMap(view) {
  const land = [];
  let unreadable = 0;
  const kinds = new Map((view?.projects ?? []).map((project) => [project.id, project.kind]));
  for (const parcel of view?.parcels ?? []) {
    const ring = drawnRing(parcel);
    if (!ring) continue;
    if (!finite(ring)) { unreadable += 1; continue; }
    let own = [];
    try { own = band(view, parcel, ring); } catch { own = []; }                       // LM6
    land.push({ ring, who: parcel.mine === true ? 'mine' : 'record', name: parcel.name ?? '', woods: kinds.get(parcel.projectId) === 'woodland', band: own });
  }
  for (const piece of view?.sharedLand?.others ?? []) {
    if (!finite(piece?.ring)) { unreadable += 1; continue; }
    land.push({ ring: piece.ring, who: 'shown', name: '', woods: piece.woods === true, band: [] });
  }
  const hidden = (view?.sharedLand?.hidden ?? 0) + unreadable;
  if (!land.length) return null;

  // LM3: a local projection in metres, then one scale
  const all = land.flatMap((piece) => piece.ring);
  const [west, south, east, north] = box(all);
  const midLat = (south + north) / 2, midLon = (west + east) / 2;
  const east1 = M_PER_DEG * Math.max(1e-6, Math.cos((midLat * Math.PI) / 180));
  const metres = ([lon, lat]) => [(lon - midLon) * east1, (midLat - lat) * M_PER_DEG];
  const { width, height, padding } = MAP_SIZE;
  const spanX = Math.max(1, (east - west) * east1), spanY = Math.max(1, (north - south) * M_PER_DEG);
  const scale = Math.min((width - 2 * padding) / spanX, (height - 2 * padding) / spanY);
  const at = (point) => { const [x, y] = metres(point); return [width / 2 + x * scale, height / 2 + y * scale]; };
  const path = (rings) => rings.map((ring) => `M${ring.map((p) => at(p).map((v) => v.toFixed(1)).join(' ')).join('L')}Z`).join('');

  const pieces = land.map((piece) => {
    const [x0, y0, x1, y1] = box(piece.ring.map(at));
    return { who: piece.who, name: piece.name, woods: piece.woods, d: path([piece.ring]), band: path(piece.band.flat()), at: [(x0 + x1) / 2, (y0 + y1) / 2], top: y0, bottom: y1 };
  });
  const inMetres = land.map((piece) => piece.ring.map(metres));
  const meets = [];
  for (let i = 0; i < land.length; i += 1)
    for (let j = i + 1; j < land.length; j += 1) {
      const point = meetingPoint(inMetres[i], inMetres[j]);
      if (point) meets.push([width / 2 + point[0] * scale, height / 2 + point[1] * scale]);
    }

  // The co-op's reviewed corridor, as far as the drawing reaches
  let network = '';
  for (const project of view.projects ?? []) {
    if (project.kind !== 'woodland') continue;
    const layers = (view.woodlandLayers ?? []).filter((v) => v.projectId === project.id && v.status === 'reviewed').at(-1)?.layers;
    for (const feature of [...(layers?.retained ?? []), ...(layers?.coreAreas ?? [])])
      for (const rings of polygons(feature?.geometry)) if (rings.every((ring) => finite(ring))) network += path(rings);
  }

  const steps = [10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000];
  const bar = steps.filter((m) => m * scale <= width / 4).at(-1) ?? steps[0];
  const lines = [
    `${plural(pieces.length, 'piece', 'pieces')} of land on this map`,
    ...(meets.length ? [meets.length === 1 ? 'Two of them sit side by side' : `${meets.length} pairs sit side by side`] : []),
    ...(hidden ? [hidden === 1 ? '1 more piece is not shown, because its owner has not chosen to show it' : `${hidden} more pieces are not shown, because their owners have not chosen to show them`] : []),
  ];
  return {
    ...MAP_SIZE, pieces, meets, network, hidden, lines,
    scaleBar: { px: bar * scale, words: bar >= 1000 ? `${bar / 1000} km` : `${bar} m` },
    label: `Map of the co-op’s land, north at the top. ${lines.join('. ')}.${network ? ' The reviewed corridor is drawn too.' : ''}`,
  };
}

/** SL5: this member's own drawn land, with whether other members see its outline. */
export const ownOutlines = (view) =>
  (view?.parcels ?? [])
    .filter((parcel) => parcel.mine === true && drawnRing(parcel))
    .map((parcel) => ({ id: parcel.id, name: parcel.name ?? 'Your land', shown: parcel.outlineShared === true }));
