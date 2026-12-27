// Walking the edge of a piece of land (lib/walk-land.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { WALK, metresBetween, walkedCorners, walkedLine, walkedMetres, withFix } from '../lib/walk-land.mjs';
import { validateBoundary } from '../lib/monitoring.mjs';
import { middle, sizeWords } from '../lib/coverage.mjs';
import { MAX_DRAWN_HECTARES } from '../lib/draw-land.mjs';

const LAT = 44.2, LON = -72.8, NORTH = 1 / 111195, EAST = NORTH / Math.cos((LAT * Math.PI) / 180);
let seed = 7;
const noise = () => { seed = (seed * 16807) % 2147483647; return (seed / 2147483647 - 0.5) * 2; };
/** Walk a polygon given in metres at 1.2 m/s, one fix a second, with `wobble` metres of noise. */
function walk(points, wobble = 1.5) {
  const fixes = []; let at = 0;
  const ring = [...points, points[0]];
  for (let i = 0; i + 1 < ring.length; i += 1) {
    const [ax, ay] = ring[i], [bx, by] = ring[i + 1], n = Math.ceil(Math.hypot(bx - ax, by - ay) / 1.2);
    for (let k = 0; k < n; k += 1) { at += 1000; fixes.push({ lon: LON + (ax + ((bx - ax) * k) / n + noise() * wobble) * EAST, lat: LAT + (ay + ((by - ay) * k) / n + noise() * wobble) * NORTH, accuracy: 6, at }); }
  }
  return fixes;
}
const keep = (fixes) => fixes.reduce(withFix, []);
const area = (corners) => validateBoundary({ type: 'Polygon', coordinates: [[...corners, corners[0]]] }).areaSquareMetres;
const FIELD = [[0, 0], [300, 0], [300, 200], [140, 260], [0, 200]];

await test('WK1 standing still, a weak fix and a jump add nothing', () => {
  const first = { lon: LON, lat: LAT, accuracy: 5, at: 1000 };
  const path = withFix([], first);
  assert.equal(path.length, 1);
  assert.equal(withFix(path, { ...first, lon: LON + 3 * EAST, at: 5000 }), path);
  assert.equal(withFix(path, { ...first, lon: LON + 20 * EAST, accuracy: 60, at: 60_000 }), path);
  assert.equal(withFix(path, { ...first, lon: LON + 20 * EAST, accuracy: -1, at: 60_000 }), path);
  assert.equal(withFix(path, { ...first, lon: LON + 400 * EAST, at: 2000 }), path);
  assert.equal(withFix(path, { ...first, lon: NaN, at: 9000 }), path);
  assert.equal(withFix(path, { ...first, lon: LON + 20 * EAST, at: 20_000 }).length, 2);
});
await test('WK2 WK3 a walked field comes back as a few corners and nearly its true size', () => {
  const path = keep(walk(FIELD));
  const corners = walkedCorners(path);
  assert.ok(corners.length >= 5 && corners.length <= 12, `${corners.length} corners`);
  const truth = 300 * 200 + (300 * 60) / 2;
  assert.ok(Math.abs(area(corners) / truth - 1) < 0.03, `${area(corners)} for ${truth}`);
  assert.ok(metresBetween(corners[0], corners.at(-1)) > WALK.closeMetres);
  assert.ok(Math.abs(walkedMetres(path) / 1100 - 1) < 0.1);
});
await test('WK2 a long crooked walk still fits what the server accepts', () => {
  const star = Array.from({ length: 700 }, (_, i) => { const a = (i / 700) * 2 * Math.PI, r = i % 2 ? 2000 : 2040; return [r * Math.cos(a), r * Math.sin(a)]; });
  const corners = walkedCorners(keep(walk(star, 0)));
  assert.ok(corners.length > 8 && corners.length <= WALK.maxCorners);
  assert.ok(area(corners) > 0);
});
await test('a walked line keeps both its ends', () => {
  const path = keep(walk([[0, 0], [200, 0], [200, 150]], 0)).slice(0, 60), line = walkedLine(path);
  assert.deepEqual(line[0], [path[0].lon, path[0].lat].map((n) => Number(n.toFixed(6)))); assert.deepEqual(line.at(-1), [path.at(-1).lon, path.at(-1).lat].map((n) => Number(n.toFixed(6)))); assert.ok(line.length <= 5);
});
await test('a walk too short to be land gives what there is, never a made-up shape', () => {
  assert.deepEqual(walkedCorners([]), []);
  assert.equal(walkedCorners(keep(walk([[0, 0], [12, 0]], 0)).slice(0, 2)).length, 2);
});
/** What the phones must say about an outline: too few corners, crossed, too big, or its size. */
function verdict(corners) {
  if (corners.length < 3) return { corners, problem: 'few' };
  try {
    const m2 = area(corners);
    return m2 > MAX_DRAWN_HECTARES * 10000 ? { corners, problem: 'big' } : { corners, problem: '', squareMetres: Math.round(m2), size: sizeWords(m2, middle(corners)) };
  } catch { return { corners, problem: 'crossed' }; }
}
const OUTLINES = [
  [[-72.8, 44.2], [-72.79, 44.2]],
  [[-72.8, 44.2], [-72.79, 44.2], [-72.79, 44.21], [-72.8, 44.21]],
  [[-72.8, 44.2], [-72.79, 44.21], [-72.79, 44.2], [-72.8, 44.21]],
  [[-72.8, 44.2], [-72.79, 44.2], [-72.8, 44.2], [-72.8, 44.21]],
  [[-72.8, 44.2], [-72.79, 44.2], [-72.78, 44.2]],
  [[-73, 44], [-72, 44], [-72, 45], [-73, 45]],
  [[-3.2, 55.9], [-3.1995, 55.9], [-3.1995, 55.9004]],
  [[36.8, -1.3], [36.85, -1.3], [36.85, -1.26], [36.8, -1.26]],
];
await test('the phones answer the same (shared fixture)', () => {
  const path = new URL('../ios/CoreTests/Fixtures/land-walk.json', import.meta.url);
  if (process.env.VERGE_WRITE_FIXTURE === '1') {
    const fixes = walk(FIELD.map(([x, y]) => [x / 2, y / 2])).map((f) => ({ lon: Number(f.lon.toFixed(7)), lat: Number(f.lat.toFixed(7)), accuracy: f.accuracy, at: f.at }));
    fixes[40].accuracy = 80; fixes[90] = { ...fixes[90], lon: Number((fixes[90].lon + 0.01).toFixed(7)) };
    const kept = keep(fixes);
    writeFileSync(path, `${JSON.stringify({ fixes, kept: kept.length, metres: Math.round(walkedMetres(kept)), corners: walkedCorners(kept), line: walkedLine(kept.slice(0, 60)), outlines: OUTLINES.map(verdict) })}\n`);
  }
  const f = JSON.parse(readFileSync(path, 'utf8')), kept = keep(f.fixes);
  assert.equal(kept.length, f.kept); assert.deepEqual(walkedCorners(kept), f.corners); assert.deepEqual(walkedLine(kept.slice(0, 60)), f.line); assert.equal(Math.round(walkedMetres(kept)), f.metres);
  assert.deepEqual(OUTLINES.map(verdict), f.outlines);
});
