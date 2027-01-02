// The living valley: a first valley plan drawn by the engine alone, from public maps, for a co-op
// that has no reviewed one (docs/LIVING_VALLEY.md). Pure: self-hosted/valley-maker.mjs does the
// asking and the storing. Invariants (tests in tests/valley-maker.test.mjs):
//  LM1 what is asked for is public and names nobody: the watershed around one place rounded to
//      about a kilometre, its streams, and height tiles. No co-op, member or outline is ever sent;
//  LM2 the corridors are dfm-core's own (deriveSpine), one for each mapped stream line inside the
//      watershed, at the published standard widths. Nothing here chooses a route or a width;
//  LM3 corridors that overlap are counted once, on a grid of CELL_M metres, and the plan is the
//      outline of that grid inside the watershed. So sizes are "about";
//      Ponds and lakes of LAKE_KM2 or more are taken out: open water is not woods;
//  LM4 it never passes for a reviewed plan: it carries "living" and no review date, and everything
//      that shows it says nobody has checked it;
//  LM5 the lower 48 states: PLACES. Anywhere else is refused in plain words, before anything is asked for;
//  LM8 the widths were set for temperate forest. The Environmental Protection Agency's own map of
//      ecoregions says what kind of country most of the watershed is in. In forest country the path is
//      drawn as woods. In grassland, desert and scrub the same widths are only a place to begin: the
//      plan is marked "open", nothing calls it woods or draws trees on it, and every view of it says
//      that a local ecologist should set the widths. Where the map has no answer, it is "open" too;
//  LM9 the path follows streams and rivers. Canals, ditches, pipes and drains under the ground are left out;
//  LM6 a watershed too large to draw gives way to the smaller one inside it. One that is still too
//      large, or has no mapped stream, is refused, never cut down in silence;
//  LM7 the same maps give the same plan, and its version is a fingerprint of the corridor. A
//      new drawing that comes out the same keeps its version, so nobody's pick is put on hold.
import { cellRings, lighter, twice } from './cell-rings.mjs';
import { packRing, planFrame } from './valley-plan.mjs';

const WBD = 'https://hydro.nationalmap.gov/arcgis/rest/services/wbd/MapServer';
const STREAMS = 'https://hydro.nationalmap.gov/arcgis/rest/services/NHDPlus_HR/MapServer/3/query';
const LAKES = 'https://hydro.nationalmap.gov/arcgis/rest/services/NHDPlus_HR/MapServer/9/query';
const REGIONS = 'https://geodata.epa.gov/arcgis/rest/services/ORD/USEPA_Ecoregions_Level_III_and_IV/MapServer/11/query';
export const HEIGHTS = 'https://elevation-tiles-prod.s3.amazonaws.com/terrarium';
export const CREDIT = 'Drawn by the DFM engine from public maps: watershed and streams from the US Geological Survey, heights from Terrain Tiles on the AWS Open Data registry. Boundaries are approximate.';
/** WM3: the sources of a landscape outside the United States (docs/WORLD_MAP.md). */
export const WORLD_CREDIT = 'Drawn by the DFM engine from worldwide public maps: streams and watersheds worked out from satellite heights (HydroSHEDS 2), lakes (HydroLAKES), names (GeoNames), heights (Terrain Tiles). Edges are approximate, and a small stream may run a little way from its line.';
export const WIDTHS = Object.freeze({ 1: 115, 2: 140, 3: 180, 4: 180, 5: 220 });
export const WIDTH_SOURCE = 'DFM standard corridor widths, temperate forest, version 1 (24 December 2026), a floor.';
export const CELL_M = 8, LAKE_KM2 = 0.05;
export const LIMITS = Object.freeze({ hectares: 60_000, degrees: 0.6, pages: 8, page: 1000, lines: 4000, batch: 1500, tiles: 30 });
/** LM5. Boxes: west, south, east, north. */
export const PLACES = Object.freeze([
  Object.freeze({ id: 'vermont', name: 'Vermont', box: Object.freeze([-73.45, 42.72, -71.46, 45.02]), hectares: LIMITS.hectares, cover: 'woods' }),
  // The forests of the Flathead. The open valley floor there is drawn too, and the widths were not set for it.
  Object.freeze({ id: 'flathead', name: 'the Flathead in Montana', box: Object.freeze([-114.95, 47.85, -113.4, 49]), hectares: 85_000, cover: 'woods' }),
  Object.freeze({ id: 'states', name: 'the lower 48 states', box: Object.freeze([-124.85, 24.4, -66.88, 49.4]), hectares: LIMITS.hectares }),
]);
/** LM8: the parts of the continent whose natural cover is forest, by the EPA's level I numbers. */
export const FOREST_REGIONS = Object.freeze(['5', '6', '7', '8', '13']);
const placeAt = ([lon, lat]) => PLACES.find(({ box: [w, s, e, n] }) => lon >= w && lon <= e && lat >= s && lat <= n);
export const OUTSIDE = 'We can draw places in the lower 48 United States so far. Everywhere else, the map works without the drawing.';
const no = (message, status = 409) => { throw Object.assign(new Error(message), { status }); };

/** LM1, LM5: the place to ask about, rounded to a hundredth of a degree. */
export function askPlace(place) {
  if (!Array.isArray(place) || place.length !== 2 || !place.every(Number.isFinite)) no('Say where your landscape is first.', 400);
  const [lon, lat] = place.map((v) => Math.round(v * 100) / 100);
  if (!placeAt([lon, lat])) no(OUTSIDE);
  return [lon, lat];
}
/** WM6: any place on Earth, rounded the same way. It may lie in a ready landscape where nothing can be drawn on request. */
export function placeOnEarth(place) {
  if (!Array.isArray(place) || place.length !== 2 || !place.every(Number.isFinite) || Math.abs(place[0]) > 180 || Math.abs(place[1]) > 90) no('Say where your landscape is first.', 400);
  return place.map((v) => Math.round(v * 100) / 100);
}
/** LM5: whether a landscape can be drawn there on request. */
export const canDraw = (place) => { try { askPlace(place); return true; } catch { return false; } };
/** WM3: a landscape read from the worldwide maps (scripts/world-map). Its code is the place of its foot, thirteen digits, which no US code has. */
export function worldShed(unit, room = LIMITS.hectares) {
  if (!/^\d{13}$/.test(unit?.code ?? '') || !Array.isArray(unit.rings) || !unit.rings.length) no('That landscape is not whole.');
  const shed = shedOf({ code: unit.code, name: typeof unit.name === 'string' && unit.name.trim() ? unit.name : 'Unnamed', rings: unit.rings }, room);
  if (!shed) return null;
  const title = !unit.name ? 'A landscape with no name yet' : unit.named === 'stream' ? `${shed.name} watershed` : `The land around ${shed.name}`;
  return { ...shed, title, place: !unit.name ? 'this landscape' : unit.named === 'stream' ? `the ${shed.name} watershed` : `the land around ${shed.name}`, credit: WORLD_CREDIT };
}
/** LM6: how large a watershed may be there. */
export const roomAt = (place) => placeAt(place)?.hectares ?? LIMITS.hectares;
/** LM8: what is already known of the cover there, or null when the ecoregion map has to be asked. */
export const coverAt = (place) => placeAt(place)?.cover ?? null;
export const regionQuery = ([lon, lat]) => `${REGIONS}?${new URLSearchParams({ f: 'json', geometry: `${lon},${lat}`, geometryType: 'esriGeometryPoint', inSR: '4326', spatialRel: 'esriSpatialRelIntersects', outFields: 'US_L3NAME,NA_L1CODE', returnGeometry: 'false' })}`;
/** LM8: up to fifteen places spread over a watershed, so that a town at the foot of forested hills does not decide for all of them. */
export function samplePlaces({ rings, box: [w, s, e, n] }) {
  const out = [];
  for (const v of [1, 3, 5]) for (const u of [1, 3, 5, 7, 9]) { const at = [w + ((e - w) * u) / 10, s + ((n - s) * v) / 6].map((x) => Math.round(x * 100) / 100); if (inside(rings, at[0], at[1])) out.push(at); }
  return out;
}
/** LM8: what most of the places say. As many of each is open country, which promises less. */
export function mostly(found) {
  const cover = found.filter((f) => f.cover === 'woods').length * 2 > found.length ? 'woods' : 'open', names = found.filter((f) => f.cover === cover && f.region).map((f) => f.region);
  const region = names.toSorted((a, b) => names.filter((x) => x === b).length - names.filter((x) => x === a).length)[0];
  return { cover, ...(region ? { region } : {}) };
}
/** LM8 @returns {{ cover: 'woods' | 'open', region?: string }} */
export function regionFrom(answer) {
  const a = answer?.features?.[0]?.attributes, name = typeof a?.US_L3NAME === 'string' ? a.US_L3NAME.trim().slice(0, 80) : '';
  return { cover: FOREST_REGIONS.includes(String(a?.NA_L1CODE ?? '')) ? 'woods' : 'open', ...(name ? { region: name } : {}) };
}
/** LM1: the address that asks for the watershed around a place. Level 5 is the larger one, 6 the smaller. */
export function shedQuery([lon, lat], level) {
  return `${WBD}/${level}/query?${new URLSearchParams({ f: 'geojson', geometry: `${lon},${lat}`, geometryType: 'esriGeometryPoint', inSR: '4326', outSR: '4326', spatialRel: 'esriSpatialRelIntersects', outFields: `name,huc${level * 2}`, geometryPrecision: '5' })}`;
}
/** A watershed's name at a length a plan file takes, cut between words: some are whole lists of canals. */
export function shortName(name, most = 45) {
  const whole = name.trim().replace(/^(City|Town|Village) of /, '');
  return whole.length <= most ? whole : whole.slice(0, most + 1).replace(/[\s-]+[^\s-]*$/, '').slice(0, most);
}
/** LM6: the watershed of an answer, or null when it is too large to draw. */
export function shedFrom(answer, level, room = LIMITS.hectares) {
  const f = answer?.features?.[0], g = f?.geometry, code = f?.properties?.[`huc${level * 2}`], name = f?.properties?.name;
  const polygons = g?.type === 'Polygon' ? [g.coordinates] : g?.type === 'MultiPolygon' ? g.coordinates : [];
  if (!polygons.length || !/^\d{10,12}$/.test(code ?? '') || typeof name !== 'string') no('The public watershed map has nothing at that place.');
  return shedOf({ code, name, rings: polygons.flat() }, room);
}
/** LM6: a watershed from its outline, or null when it is too large to draw. */
export function shedOf({ code, name, rings: outline }, room = LIMITS.hectares) {
  const rings = outline.map((ring) => ring.map(([x, y]) => [x, y])), xs = rings.flat().map((p) => p[0]), ys = rings.flat().map((p) => p[1]);
  const pad = 0.008, r3 = (v, up) => (up ? Math.ceil(v * 1000) : Math.floor(v * 1000)) / 1000;
  const box = [r3(Math.min(...xs) - pad, false), r3(Math.min(...ys) - pad, false), r3(Math.max(...xs) + pad, true), r3(Math.max(...ys) + pad, true)];
  const frame = planFrame(box), hectares = Math.abs(rings.reduce((t, r) => t + twice(r.map(frame.toMetres)), 0)) / 20_000;
  if (hectares > room || box[2] - box[0] > LIMITS.degrees || box[3] - box[1] > LIMITS.degrees) return null;
  return { code, name: shortName(name), rings, box, hectares };
}
/** LM6: a box as squares small enough for the stream map to answer. It is slow with a whole valley, and with any filter. */
export function squares([west, south, east, north], step = 0.16) {
  const nx = Math.ceil((east - west) / step - 1e-9), ny = Math.ceil((north - south) / step - 1e-9), r4 = (v) => Math.round(v * 1e4) / 1e4;
  return Array.from({ length: nx * ny }, (_, i) => { const x = i % nx, y = Math.floor(i / nx); return [r4(west + ((east - west) * x) / nx), r4(south + ((north - south) * y) / ny), r4(west + ((east - west) * (x + 1)) / nx), r4(south + ((north - south) * (y + 1)) / ny)]; });
}
export function streamsQuery(box, page) {
  return `${STREAMS}?${new URLSearchParams({ f: 'geojson', where: '1=1', geometry: box.join(','), geometryType: 'esriGeometryEnvelope', inSR: '4326', outSR: '4326', spatialRel: 'esriSpatialRelIntersects', outFields: 'streamorde,ftype', geometryPrecision: '5', orderByFields: 'OBJECTID', resultRecordCount: String(LIMITS.page), resultOffset: String(page * LIMITS.page) })}`;
}

export function lakesQuery(box, page) {
  return `${LAKES}?${new URLSearchParams({ f: 'geojson', where: `areasqkm >= ${LAKE_KM2} AND ftype IN (390, 436)`, geometry: box.join(','), geometryType: 'esriGeometryEnvelope', inSR: '4326', outSR: '4326', spatialRel: 'esriSpatialRelIntersects', outFields: 'ftype', geometryPrecision: '5', orderByFields: 'OBJECTID', resultRecordCount: '500', resultOffset: String(page * 500) })}`;
}
/** Each lake as its rings. */
export const lakesFrom = (pages) => pages.flatMap((page) => (page?.features ?? []).flatMap((f) => (f.geometry?.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry?.type === 'MultiPolygon' ? f.geometry.coordinates : [])));

const inside = (rings, x, y) => {
  let is = false;
  for (const ring of rings) for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i++) { const [a, b] = ring[i], [c, d] = ring[j]; if (b > y !== d > y && x < ((c - a) * (y - b)) / (d - b) + a) is = !is; }
  return is;
};
/** LM9: the Survey's own numbers for canals and ditches, pipes, and drains under the ground. */
export const NOT_STREAMS = Object.freeze([336, 420, 428]);
/** LM2, LM9: the Survey's lines inside the watershed, pieces of one stream of the same order joined end to end. */
export function streamLines(pages, shed) {
  const key = (p) => `${p[0].toFixed(5)},${p[1].toFixed(5)}`, seen = new Set(), pieces = [];
  for (const page of pages) for (const f of page?.features ?? []) {
    const order = f?.properties?.streamorde, g = f?.geometry;
    if (!Number.isInteger(order) || order < 1 || order > 12 || NOT_STREAMS.includes(f.properties.ftype)) continue;
    for (const line of g?.type === 'LineString' ? [g.coordinates] : g?.type === 'MultiLineString' ? g.coordinates : []) {
      const at = line.map(([x, y]) => [x, y]), mid = at[at.length >> 1], mark = `${key(at[0])}>${key(at.at(-1))}>${at.length}`;
      if (at.length < 2 || seen.has(mark) || !inside(shed.rings, mid[0], mid[1])) continue;
      seen.add(mark); pieces.push({ order, at });
    }
  }
  const ends = new Map(), put = (p, i) => ends.set(key(p), [...(ends.get(key(p)) ?? []), i]);
  pieces.forEach((p, i) => { put(p.at[0], i); put(p.at.at(-1), i); });
  const used = new Set(), out = [];
  const on = (i, p) => { const two = ends.get(key(p)); if (two.length !== 2) return -1; const j = two[0] === i ? two[1] : two[0]; return j === i || used.has(j) || pieces[j].order !== pieces[i].order ? -1 : j; };
  pieces.forEach((piece, start) => {
    if (used.has(start)) return;
    used.add(start);
    let at = piece.at;
    for (const back of [false, true]) {
      if (back) at = at.toReversed();
      for (let i = start, j; (j = on(i, at.at(-1))) >= 0; i = j) { used.add(j); const next = pieces[j].at; at = at.concat((key(next[0]) === key(at.at(-1)) ? next : next.toReversed()).slice(1)); }
    }
    out.push({ order: piece.order, at: at.toReversed() });
  });
  if (!out.length) no('The public stream map has no stream there.');
  if (out.length > LIMITS.lines) no('That landscape has more streams than can be drawn at once.');
  return out.map(({ order, at }, i) => ({ type: 'Feature', properties: { dfm_id: `s${i + 1}`, stream_order: order }, geometry: { type: 'LineString', coordinates: at } }));
}

/** LM2: one corridor for each line, in the engine's own words. `deriveSpine` is dfm-core's. */
export function corridorsOf(lines, deriveSpine) {
  const out = [];
  for (let i = 0; i < lines.length; i += LIMITS.batch) {
    const made = deriveSpine({ streams: lines.slice(i, i + LIMITS.batch), params: { minWidthM: WIDTHS[1], minWidthSource: WIDTH_SOURCE, spineWidthByOrderM: WIDTHS, spineWidthSource: WIDTH_SOURCE } });
    if (made.status !== 'ok') no(`The engine could not draw this landscape: ${made.reasons?.[0] ?? 'no reason given'}`);
    out.push(...made.features);
  }
  return out;
}

/** The cells of a grid inside rings of metres, by the even-odd rule, set in `grid`. */
function paint(grid, nx, ny, rings, value) {
  let low = Infinity, high = -Infinity;
  for (const r of rings) for (const p of r) { low = Math.min(low, p[1]); high = Math.max(high, p[1]); }
  for (let row = Math.max(0, Math.floor(low / CELL_M)); row <= Math.min(ny - 1, Math.ceil(high / CELL_M)); row++) {
    const y = (row + 0.5) * CELL_M, xs = [];
    for (const ring of rings) for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i++) { const [a, b] = ring[i], [c, d] = ring[j]; if (b > y !== d > y) xs.push(a + ((y - b) / (d - b)) * (c - a)); }
    xs.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2) for (let c = Math.max(0, Math.ceil(xs[k] / CELL_M - 0.5)); c < nx && (c + 0.5) * CELL_M < xs[k + 1]; c++) value(row * nx + c);
  }
}
/** LM3: the plan's shapes from the corridors. */
export function planShapes(shed, corridors, lakes = []) {
  const frame = planFrame(shed.box), nx = Math.ceil(frame.width / CELL_M), ny = Math.ceil(frame.height / CELL_M);
  const land = new Uint8Array(nx * ny), grid = new Uint8Array(nx * ny);
  paint(land, nx, ny, shed.rings.map((r) => r.map(frame.toMetres)), (i) => { land[i] = 1; });
  for (const f of corridors) for (const polygon of f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates) paint(grid, nx, ny, polygon.map((r) => r.map(frame.toMetres)), (i) => { if (land[i]) grid[i] = 1; });
  for (const lake of lakes) paint(grid, nx, ny, lake.map((r) => r.map(frame.toMetres)), (i) => { grid[i] = 0; });
  let cells = 0; for (const v of grid) cells += v;
  if (!cells) no('No path could be drawn there.');
  const packed = (of) => cellRings((i) => of[i] === 1, nx, ny).filter((r) => Math.abs(twice(r)) / 2 > 6).map((r) => lighter(r, 0.8)).filter((r) => r.length > 3).sort((a, b) => Math.abs(twice(b)) - Math.abs(twice(a))).map((r) => packRing(r.map(([x, y]) => frame.toLonLat([x * CELL_M, y * CELL_M])), shed.box));
  return { corridor: packed(grid), shed: packed(land), m2: cells * CELL_M * CELL_M };
}

/** LM1: the height tiles for a box: the finest zoom, up to 12, that needs few enough. */
export function heightTiles([west, south, east, north]) {
  for (let z = 12; z > 7; z--) {
    const X = (lon) => ((lon + 180) / 360) * 2 ** z, Y = (lat) => ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * 2 ** z;
    const x0 = Math.floor(X(west)), x1 = Math.floor(X(east)), y0 = Math.floor(Y(north)), y1 = Math.floor(Y(south));
    if ((x1 - x0 + 1) * (y1 - y0 + 1) > LIMITS.tiles) continue;
    const tiles = [];
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) tiles.push({ key: `${x}/${y}`, url: `${HEIGHTS}/${z}/${x}/${y}.png` });
    return { z, x0, y0, wide: x1 - x0 + 1, high: y1 - y0 + 1, X, Y, tiles };
  }
  return no('That landscape is too large to draw.');
}
/** Heights in metres on `nx` by `ny` places spread over the box, first row north. `pixels` maps a tile's key to its RGBA bytes. */
export function heightGrid(box, plan, pixels, nx, ny) {
  const P = 256, wide = plan.wide * P, high = plan.high * P, whole = new Float32Array(wide * high);
  plan.tiles.forEach(({ key }, n) => {
    const data = pixels.get(key), ox = (n % plan.wide) * P, oy = Math.floor(n / plan.wide) * P;
    for (let y = 0; y < P; y++) for (let x = 0; x < P; x++) { const i = (y * P + x) * 4; whole[(oy + y) * wide + ox + x] = data[i] * 256 + data[i + 1] + data[i + 2] / 256 - 32768; }
  });
  const out = new Float32Array(nx * ny), get = (x, y) => whole[Math.min(high - 1, Math.max(0, y)) * wide + Math.min(wide - 1, Math.max(0, x))];
  for (let r = 0; r < ny; r++) {
    const fy = (plan.Y(box[3] - ((box[3] - box[1]) * r) / (ny - 1)) - plan.y0) * P - 0.5, y = Math.floor(fy), t = fy - y;
    for (let c = 0; c < nx; c++) { const fx = (plan.X(box[0] + ((box[2] - box[0]) * c) / (nx - 1)) - plan.x0) * P - 0.5, x = Math.floor(fx), s = fx - x; out[r * nx + c] = (get(x, y) * (1 - s) + get(x + 1, y) * s) * (1 - t) + (get(x, y + 1) * (1 - s) + get(x + 1, y + 1) * s) * t; }
  }
  return out;
}
/** The heights picture the 3D view reads: metres above the lowest place, times 50, in red and green. */
export function heightPicture(grid) {
  let low = Infinity; for (const h of grid) low = Math.min(low, h);
  const out = new Uint8Array(grid.length * 3);
  grid.forEach((h, i) => { const v = Math.min(65535, Math.round((h - low) * 50)); out[i * 3] = v >> 8; out[i * 3 + 1] = v & 255; });
  return out;
}
export const SHADES = 48;
/** The ground picture as places in a small palette: shaded relief, with streams in blue over it. */
export function groundPicture(grid, nx, ny, box, lines) {
  const frame = planFrame(box), dx = frame.width / (nx - 1), dy = frame.height / (ny - 1), out = new Uint8Array(nx * ny);
  const g = (x, y) => grid[Math.min(ny - 1, Math.max(0, y)) * nx + Math.min(nx - 1, Math.max(0, x))];
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
    const ex = (g(x + 1, y) - g(x - 1, y)) / (2 * dx), ey = (g(x, y + 1) - g(x, y - 1)) / (2 * dy), k = 1.6;
    const light = (0.5 * k * ex + 0.5 * k * ey + 0.7071) / Math.sqrt(1 + k * k * (ex * ex + ey * ey)); // the sun in the north-west, as on paper maps
    out[y * nx + x] = Math.max(0, Math.min(SHADES - 1, Math.round((0.25 + 0.75 * Math.max(0, light)) * (SHADES - 1) * 1.12)));
  }
  for (const f of lines) {
    const thick = f.properties.stream_order >= 4 ? 1 : 0;
    if (f.properties.stream_order < 2) continue;
    const at = f.geometry.coordinates.map((p) => { const [x, y] = frame.toMetres(p); return [x / dx, y / dy]; });
    for (let i = 1; i < at.length; i++) {
      const [a, b] = [at[i - 1], at[i]], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 1.5));
      for (let k = 0; k <= n; k++) { const x = Math.round(a[0] + ((b[0] - a[0]) * k) / n), y = Math.round(a[1] + ((b[1] - a[1]) * k) / n); for (let v = 0; v <= thick; v++) for (let u = 0; u <= thick; u++) if (x + u >= 0 && y + v >= 0 && x + u < nx && y + v < ny) out[(y + v) * nx + x + u] = SHADES; }
    }
  }
  return out;
}
/** The palette of the ground picture: paper-green relief from dark to light, then water. */
export function groundPalette() {
  const dark = [122, 118, 98], light = [238, 235, 216], out = [];
  for (let i = 0; i < SHADES; i++) { const t = i / (SHADES - 1); for (let c = 0; c < 3; c++) out.push(Math.round(dark[c] + (light[c] - dark[c]) * t)); }
  return Uint8Array.from([...out, 74, 118, 148]);
}
