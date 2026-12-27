// Slope, contours and where water gathers on one piece of land, read off public elevation. It is
// worked out once, on the server, and the website and both phone apps draw the same answer, so the
// same land has the same figures everywhere and a phone can keep them for places with no signal.
// Pure: the caller fetches and decodes the tiles.
//
// Invariants (tests in tests/land-terrain.test.mjs; see docs/LAND_MAP.md):
//  LT1 what is sent is map tile numbers and nothing else: no outline, name, member or co-op. A tile
//      is over a kilometre across at 45 degrees. Never more than MAX_TILES;
//  LT2 the grid reaches MARGIN_M past the land, so water that arrives from next door is counted,
//      but nothing outside the outline is in a figure, and no contour or water line is drawn there;
//  LT3 slope is rise over run at each cell (Horn 1981), in percent. The shares of the land in
//      CLASSES add up to 100;
//  LT4 a contour is drawn at round heights only, in feet in the United States and metres elsewhere,
//      at the smallest of INTERVALS that gives at most MAX_LEVELS of them, and every point of one lies at its height on the smoothed grid;
//  LT5 the water lines are dfm-core's, with the drainage area recorded, and say they are where
//      water would gather, not a stream that was seen;
//  LT6 the answer says how coarse the grid is and that it is a terrain model, not a survey. A grid
//      too coarse for the land gives no figures at all;
//  LT7 it is worked out only when the person who recorded the land asks (server/terrain.ts), and the
//      words are written here once, so the website and the phones say the same.
import { surveyCovers } from './coverage.mjs';
import { ELEVATION_SOURCE, TILE_SIZE } from './public-elevation.mjs';

export const MAX_TILES = 16, MARGIN_M = 200, GRID_CELLS = 40_000, ZOOM = 14, MIN_ZOOM = 9, FINEST_M = 10, FEWEST_CELLS = 12;
export const INTERVALS = Object.freeze({ m: Object.freeze([1, 2, 5, 10, 20, 50, 100, 200, 500]), feet: Object.freeze([5, 10, 20, 40, 100, 200, 500, 1000]) });
export const MAX_LEVELS = 25;
/** Where water gathers: the land draining to a point before a line starts there. */
export const WATER_HA = Object.freeze([1, 2, 5, 10, 20, 50, 100]);
export const CLASSES = Object.freeze([
  { key: 'gentle', words: 'Gentle, under 8%', under: 8 },
  { key: 'moderate', words: 'Moderate, 8 to 20%', under: 20 },
  { key: 'steep', words: 'Steep, 20 to 40%', under: 40 },
  { key: 'very', words: 'Very steep, over 40%', under: Infinity },
]);
const D2R = Math.PI / 180, M = 111_320;
const lonToX = (lon, z) => ((lon + 180) / 360) * 2 ** z;
const latToY = (lat, z) => ((1 - Math.log(Math.tan(lat * D2R) + 1 / Math.cos(lat * D2R)) / Math.PI) / 2) * 2 ** z;
const r6 = (v) => Math.round(v * 1e6) / 1e6;

/** LT1, LT2: the tiles to ask for and the grid to read from them, for a closed or open ring. */
export function terrainPlan(ring) {
  const lons = ring.map((p) => p[0]), lats = ring.map((p) => p[1]);
  const mid = (Math.min(...lats) + Math.max(...lats)) / 2;
  if (Math.abs(mid) > 75) throw new Error('Elevation is not read this close to the poles.');
  const kx = M * Math.cos(mid * D2R);
  const west = Math.min(...lons) - MARGIN_M / kx, east = Math.max(...lons) + MARGIN_M / kx;
  const south = Math.min(...lats) - MARGIN_M / M, north = Math.max(...lats) + MARGIN_M / M;
  // One cell size in degrees, as the engine reads it: FINEST_M north to south, coarser on large land.
  const cellDeg = Math.max(FINEST_M / M, Math.sqrt(((east - west) * (north - south)) / GRID_CELLS));
  const cols = Math.max(3, Math.floor((east - west) / cellDeg)), rows = Math.max(3, Math.floor((north - south) / cellDeg));
  for (let zoom = ZOOM; zoom >= MIN_ZOOM; zoom -= 1) {
    const x0 = Math.floor(lonToX(west, zoom)), x1 = Math.floor(lonToX(east, zoom)), y0 = Math.floor(latToY(north, zoom)), y1 = Math.floor(latToY(south, zoom));
    if ((x1 - x0 + 1) * (y1 - y0 + 1) > MAX_TILES) continue;
    const tiles = [];
    for (let y = y0; y <= y1; y += 1) for (let x = x0; x <= x1; x += 1) tiles.push({ z: zoom, x, y, url: ELEVATION_SOURCE.tiles.replace('{z}', zoom).replace('{x}', x).replace('{y}', y) });
    const pixelM = (360 / (TILE_SIZE * 2 ** zoom)) * kx;
    return { zoom, tiles, grid: { west, south, cellDeg, cols, rows }, cellM: Math.max(1, Math.round(Math.max(cellDeg * M, pixelM))) };
  }
  throw new Error('That land is too large to read at once.');
}

const inside = (ring, x, y) => {
  let is = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) is = !is;
  }
  return is;
};
/** The parts of a line inside a ring, cut where it crosses the outline (LT2). */
export function clipLine(line, ring) {
  const parts = []; let part = [];
  const end = () => { if (part.length > 1) parts.push(part); part = []; };
  for (let i = 1; i < line.length; i += 1) {
    const [a, b] = [line[i - 1], line[i]], cuts = [0, 1];
    for (let k = 0, m = ring.length - 1; k < ring.length; m = k, k += 1) {
      const [c, d] = [ring[m], ring[k]];
      const den = (b[0] - a[0]) * (d[1] - c[1]) - (b[1] - a[1]) * (d[0] - c[0]);
      if (den === 0) continue;
      const t = ((c[0] - a[0]) * (d[1] - c[1]) - (c[1] - a[1]) * (d[0] - c[0])) / den, u = ((c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])) / den;
      if (t > 0 && t < 1 && u >= 0 && u <= 1) cuts.push(t);
    }
    cuts.sort((p, q) => p - q);
    const at = (t) => (t === 0 ? a : t === 1 ? b : [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    for (let k = 1; k < cuts.length; k += 1) {
      if (cuts[k] === cuts[k - 1]) continue;
      const half = at((cuts[k - 1] + cuts[k]) / 2);
      if (inside(ring, half[0], half[1])) { if (!part.length) part.push(at(cuts[k - 1])); part.push(at(cuts[k])); } else end();
    }
  }
  end();
  return parts;
}

/** A light 3 by 3 smoothing, so contours follow the ground and not the grid. */
function smoothed({ values, cols, rows }) {
  const out = new Float64Array(cols * rows);
  for (let r = 0; r < rows; r += 1) for (let c = 0; c < cols; c += 1) {
    let sum = 0, weight = 0;
    for (let dr = -1; dr <= 1; dr += 1) for (let dc = -1; dc <= 1; dc += 1) {
      const y = r + dr, x = c + dc;
      if (y < 0 || x < 0 || y >= rows || x >= cols) continue;
      const w = (dr === 0 ? 2 : 1) * (dc === 0 ? 2 : 1);
      sum += values[y * cols + x] * w; weight += w;
    }
    out[r * cols + c] = sum / weight;
  }
  return out;
}

/** LT4: the contour at one height over the whole grid, as lines of [column, row] (marching squares). */
export function contourAt(z, cols, rows, level) {
  // A cell exactly at the height counts as above it, so no line passes through a corner twice.
  const above = (i) => z[i] >= level;
  const next = new Map(), ends = new Map();
  const link = (a, b) => { for (const [p, q] of [[a, b], [b, a]]) { const list = next.get(p.key); if (list) list.push(q.key); else next.set(p.key, [q.key]); ends.set(p.key, p.at); } };
  const cross = (i, j) => { const t = (level - z[i]) / (z[j] - z[i]), xi = i % cols, yi = (i / cols) | 0, xj = j % cols, yj = (j / cols) | 0; return { key: `${Math.min(i, j)}-${Math.max(i, j)}`, at: [xi + (xj - xi) * t, yi + (yj - yi) * t] }; };
  for (let r = 0; r < rows - 1; r += 1) for (let c = 0; c < cols - 1; c += 1) {
    const a = r * cols + c, b = a + 1, d = a + cols, e = d + 1;
    const sides = [[a, b], [b, e], [e, d], [d, a]].filter(([i, j]) => above(i) !== above(j)).map(([i, j]) => cross(i, j));
    if (sides.length === 2) link(sides[0], sides[1]);
    else if (sides.length === 4) {
      // A saddle: the middle of the square says which corners are joined.
      const high = (z[a] + z[b] + z[d] + z[e]) / 4 >= level;
      if (high === above(a)) { link(sides[0], sides[1]); link(sides[2], sides[3]); } else { link(sides[3], sides[0]); link(sides[1], sides[2]); }
    }
  }
  const lines = [], used = new Set();
  const walk = (start) => {
    const line = [ends.get(start)]; let at = start; used.add(start);
    for (;;) {
      const to = next.get(at).find((k) => !used.has(k));
      if (to === undefined) { if (line.length > 2 && next.get(at).includes(start) && next.get(start).length === 2) line.push(ends.get(start)); break; }
      used.add(to); line.push(ends.get(to)); at = to;
    }
    if (line.length > 1) lines.push(line);
  };
  for (const [key, list] of next) if (list.length === 1 && !used.has(key)) walk(key);
  for (const key of next.keys()) if (!used.has(key)) walk(key);
  return lines;
}

/** LT2 to LT6: the answer for one ring from its grid. `linesFromElevation` is dfm-core's. */
export function terrainOf(ring, plan, grid, linesFromElevation) {
  const { west, south, cellDeg, cols, rows } = grid, north = south + rows * cellDeg;
  const lon = (c) => west + (c + 0.5) * cellDeg, lat = (r) => north - (r + 0.5) * cellDeg;
  const dy = cellDeg * M, dx = dy * Math.cos(((south + north) / 2) * D2R);
  const z = smoothed(grid), raw = grid.values;
  const own = [];
  for (let r = 1; r < rows - 1; r += 1) for (let c = 1; c < cols - 1; c += 1) if (inside(ring, lon(c), lat(r))) own.push(r * cols + c);
  const base = { source: ELEVATION_SOURCE.credit, cellMetres: plan.cellM };
  if (own.length < FEWEST_CELLS) return { ...base, status: 'coarse', note: `This land is too small for the public elevation map here, which has one height about every ${plan.cellM} metres.` };
  const counts = CLASSES.map(() => 0); let sum = 0, most = 0, low = Infinity, high = -Infinity;
  for (const i of own) {
    const ex = (raw[i - cols + 1] + 2 * raw[i + 1] + raw[i + cols + 1] - raw[i - cols - 1] - 2 * raw[i - 1] - raw[i + cols - 1]) / (8 * dx);
    const ey = (raw[i + cols - 1] + 2 * raw[i + cols] + raw[i + cols + 1] - raw[i - cols - 1] - 2 * raw[i - cols] - raw[i - cols + 1]) / (8 * dy);
    const slope = Math.hypot(ex, ey) * 100;
    counts[CLASSES.findIndex((k) => slope < k.under)] += 1; sum += slope; most = Math.max(most, slope);
    low = Math.min(low, raw[i]); high = Math.max(high, raw[i]);
  }
  // Whole percents that add up to 100: the largest remainders get what rounding left over.
  const exact = counts.map((n) => (n / own.length) * 100), shares = exact.map(Math.floor);
  exact.map((v, i) => [v - shares[i], i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).slice(0, 100 - shares.reduce((a, b) => a + b, 0)).forEach(([, i]) => { shares[i] += 1; });
  const span = own.reduce(([l, h], i) => [Math.min(l, z[i]), Math.max(h, z[i])], [Infinity, -Infinity]);
  const at = ring[0], us = surveyCovers(at), unit = us ? 0.3048 : 1, steps = us ? INTERVALS.feet : INTERVALS.m;
  const lowest = span[0] / unit, highest = span[1] / unit;
  const interval = steps.find((step) => Math.floor(highest / step) - Math.ceil(lowest / step) + 1 <= MAX_LEVELS) ?? steps.at(-1);
  const contours = [];
  for (let level = Math.ceil(lowest / interval) * interval; level <= highest; level += interval)
    for (const line of contourAt(z, cols, rows, level * unit))
      for (const part of clipLine(line.map(([c, r]) => [lon(c), lat(r)]), ring)) contours.push({ height: level, label: `${level.toLocaleString('en-US')} ${us ? 'ft' : 'm'}`, line: part.map(([x, y]) => [r6(x), r6(y)]) });
  const cellHa = (dx * dy) / 10_000, start = WATER_HA.find((ha) => ha / cellHa >= 30);
  const found = start ? linesFromElevation(grid, { streamAreaM2: start * 10_000, streamAreaSource: `VergeCommon land map: smallest of its settings with at least 30 cells of ${plan.cellM} m; not checked against mapped streams`, ridges: false, saddles: 0 }) : null;
  const water = (found?.status === 'ok' ? found.streams : []).flatMap((f) => clipLine(f.geometry.coordinates, ring).map((line) => ({ hectares: Math.round(f.properties.drainage_m2 / 1000) / 10, line: line.map(([x, y]) => [r6(x), r6(y)]) })));
  const feet = (m) => Math.round(m / 0.3048).toLocaleString('en-US'), metres = (m) => Math.round(m).toLocaleString('en-US');
  const acres = start ? Number((start * 2.47105).toPrecision(2)) : 0;
  const heights = us ? `${feet(low)} to ${feet(high)} feet (${metres(low)} to ${metres(high)} m)` : `${metres(low)} to ${metres(high)} m (${feet(low)} to ${feet(high)} feet)`;
  return {
    ...base, status: 'ok',
    words: [
      `Average slope ${Math.round(sum / own.length)}%, steepest ${Math.round(most)}%.`,
      `Heights from ${heights}.`,
      CLASSES.map((k, i) => (shares[i] ? `${k.words}: ${shares[i]}%` : '')).filter(Boolean).join('. ') + '.',
      contours.length ? `Brown contours every ${us ? `${feet(interval * unit)} feet (${Number((interval * unit).toPrecision(2))} m)` : `${interval} m (${Number((interval / 0.3048).toPrecision(2))} feet)`}.` : 'Too level here for contours.',
      water.length ? 'Blue lines show where water would gather.' : 'No place on this land gathers enough water for a line.',
    ],
    slope: { average: Math.round(sum / own.length), steepest: Math.round(most), shares: CLASSES.map((k, i) => ({ key: k.key, words: k.words, percent: shares[i] })) },
    heights: { lowest: Math.round(low), highest: Math.round(high) },
    contours, contourMetres: interval * unit, water, waterHectares: found?.status === 'ok' ? start : null,
    short: 'From a public terrain model, not a survey.',
    note: `Read off a public terrain model with one height about every ${plan.cellM} metres, not a survey.${start ? ` A blue line starts where ${us ? `${acres} acres (${start} ${start === 1 ? 'hectare' : 'hectares'})` : `${start} ${start === 1 ? 'hectare' : 'hectares'} (${acres} acres)`} or more drain to one place. It is not a stream anyone has seen.` : ''} Check the ground.`,
  };
}

/** The lines as map features, for the website's map. */
export const terrainFeatures = (t) => (t?.status !== 'ok' ? [] : [['contour', t.contours], ['water', t.water]].flatMap(([who, lines]) =>
  lines.map((l) => ({ type: 'Feature', properties: { id: '', who, name: '', label: l.label ?? '' }, geometry: { type: 'LineString', coordinates: l.line } }))));
