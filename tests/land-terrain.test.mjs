import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { linesFromElevation } from '@viridis/dfm-core';
import { CLASSES, clipLine, contourAt, MARGIN_M, MAX_LEVELS, MAX_TILES, terrainOf, terrainPlan } from '../lib/land-terrain.mjs';

const LON = -72.8, LAT = 44.2, M = 111_320, KX = M * Math.cos((LAT * Math.PI) / 180);
const square = (w, h = w) => [[0, 0], [w, 0], [w, h], [0, h]].map(([x, y]) => [LON + x / KX, LAT + y / M]);
/** A grid filled from a height at each metre east and north of the land's corner. */
const filled = (plan, height) => {
  const { west, south, cellDeg, cols, rows } = plan.grid, values = [];
  for (let r = 0; r < rows; r += 1) for (let c = 0; c < cols; c += 1) values.push(height((west + (c + 0.5) * cellDeg - LON) * KX, (south + (rows - r - 0.5) * cellDeg - LAT) * M));
  return { ...plan.grid, values };
};
const read = (ring, height) => { const plan = terrainPlan(ring); return terrainOf(ring, plan, filled(plan, height), linesFromElevation); };

void test('LT1 only tile numbers are asked for, and never too many', () => {
  for (const size of [50, 400, 3000, 14_000]) {
    const plan = terrainPlan(square(size));
    assert.ok(plan.tiles.length <= MAX_TILES && plan.tiles.length > 0, `${size}: ${plan.tiles.length}`);
    for (const t of plan.tiles) assert.match(t.url, /^https:\/\/elevation-tiles-prod\.s3\.amazonaws\.com\/terrarium\/\d+\/\d+\/\d+\.png$/);
    assert.ok(plan.grid.west < LON - (MARGIN_M - 1) / KX);
  }
  assert.throws(() => terrainPlan([[0, 80], [1, 80], [1, 81]]), /poles/);
});
void test('LT3 a plane has one slope everywhere, whichever way it faces', () => {
  for (const [a, b] of [[0.1, 0], [0, 0.1], [0.06, -0.08]]) {
    const t = read(square(400), (x, y) => 300 + a * x + b * y);
    assert.equal(t.slope.average, 10); assert.equal(t.slope.steepest, 10);
    assert.deepEqual(t.slope.shares.map((s) => s.percent), [0, 100, 0, 0]);
  }
  const mixed = read(square(600), (x) => 300 + (x / 40) ** 2);
  assert.equal(mixed.slope.shares.reduce((n, s) => n + s.percent, 0), 100);
  assert.equal(mixed.slope.shares.length, CLASSES.length);
});
void test('LT4 contours lie at their height, at round heights in the units used there, and stay few', () => {
  const height = (x, y) => 300 + 0.1 * x + 0.05 * y, ft = 0.3048;
  const check = (t, unit, step, word, at) => {
    assert.ok(Math.abs(t.contourMetres - step * unit) < 1e-9, `${t.contourMetres}`);
    assert.ok(t.contours.length && new Set(t.contours.map((c) => c.height)).size <= MAX_LEVELS);
    for (const c of t.contours) { assert.equal(c.height % step, 0); assert.match(c.label, word); for (const [lon, lat] of c.line) assert.ok(Math.abs(at(lon, lat) - c.height * unit) < 0.05, c.label); }
  };
  check(read(square(500), height), ft, 10, / ft$/, (lon, lat) => height((lon - LON) * KX, (lat - LAT) * M));
  // the same ground in Scotland, in metres
  const LO = -4.2, LA = 57, K = M * Math.cos((LA * Math.PI) / 180), ring = [[0, 0], [500, 0], [500, 500], [0, 500]].map(([x, y]) => [LO + x / K, LA + y / M]), plan = terrainPlan(ring);
  const { west, south, cellDeg, cols, rows } = plan.grid, there = (lon, lat) => height((lon - LO) * K, (lat - LA) * M), values = [];
  for (let r = 0; r < rows; r += 1) for (let c = 0; c < cols; c += 1) values.push(there(west + (c + 0.5) * cellDeg, south + (rows - r - 0.5) * cellDeg));
  const t = terrainOf(ring, plan, { ...plan.grid, values }, linesFromElevation);
  check(t, 1, 5, / m$/, there); assert.match(t.words[1], /^Heights from \d+ to \d+ m \(/); assert.match(t.note, /where 1 hectare \(2\.5 acres\) or more/);
  const cliff = read(square(500), (x) => 300 + 3 * x);
  assert.ok(new Set(cliff.contours.map((c) => c.height)).size <= MAX_LEVELS);
});
void test('LT4 a hill gives closed rings and a saddle never crosses itself', () => {
  const n = 21, hill = Float64Array.from({ length: n * n }, (_, i) => 100 - Math.hypot((i % n) - 10, ((i / n) | 0) - 10));
  const [ring, ...more] = contourAt(hill, n, n, 94.5);
  assert.equal(more.length, 0); assert.deepEqual(ring[0], ring.at(-1));
  for (const [x, y] of ring) assert.ok(Math.abs(Math.hypot(x - 10, y - 10) - 5.5) < 0.1);
  assert.equal(contourAt(Float64Array.from([1, 0, 0, 1]), 2, 2, 0.5).length, 2);
  assert.equal(contourAt(Float64Array.from([5, 5, 5, 5]), 2, 2, 5).length, 0);
});
void test('LT5 water gathers in the valley and nowhere on a plain slope to it', () => {
  // A valley running south through the middle, falling as it goes.
  const t = read(square(600), (x, y) => 200 + 0.15 * Math.abs(x - 300) + 0.03 * y);
  assert.ok(t.water.length >= 1); assert.equal(t.waterHectares, 1);
  for (const w of t.water.filter((l) => l.hectares > 5)) for (const [lon] of w.line) assert.ok(Math.abs((lon - LON) * KX - 300) < 25);
  assert.match(t.words[3], /^Brown contours every (5 feet \(1\.5 m\)|10 feet \(3 m\))\.$/);
  assert.match(t.note, /not a survey/); assert.match(t.note, /not a stream anyone has seen/); assert.match(t.words[0], /^Average slope \d+%, steepest \d+%\.$/); assert.match(t.words[1], /feet \(\d+ to \d+ m\)/);
});
void test('LT2 nothing outside the outline is drawn or counted', () => {
  // Steep ground starts just past the land's east side.
  const ring = square(400), t = read(ring, (x, y) => 300 + 0.02 * y + (x > 430 ? (x - 430) * 2 : 0));
  assert.equal(t.slope.shares[0].percent, 100);
  for (const l of [...t.contours, ...t.water]) for (const [lon, lat] of l.line) { const x = (lon - LON) * KX, y = (lat - LAT) * M; assert.ok(x > -0.2 && x < 400.2 && y > -0.2 && y < 400.2, `${x},${y}`); }
  assert.deepEqual(clipLine([[-1, 1], [5, 1]], [[0, 0], [2, 0], [2, 2], [0, 2]]), [[[0, 1], [2, 1]]]);
  const u = [[0, 0], [6, 0], [6, 4], [4, 4], [4, 2], [2, 2], [2, 4], [0, 4]];
  assert.equal(clipLine([[-1, 3], [7, 3]], u).length, 2, 'a line across a U-shaped outline comes in two parts');
});
void test('LT6 land smaller than the grid can show gets no figures', () => {
  const t = read(square(25), () => 300);
  assert.equal(t.status, 'coarse'); assert.equal(t.slope, undefined); assert.match(t.note, /too small/);
});
void test('LT7 both phone apps read the same file this makes', () => {
  // UPDATE_FIXTURES=1 writes it again
  const path = new URL('../ios/CoreTests/Fixtures/land-terrain.json', import.meta.url);
  const made = { landId: '6f0c9a52-0f7e-4c55-8a64-2d6b1c9f0a11', ...read(square(300), (x, y) => 200 + 0.12 * Math.abs(x - 150) + 0.02 * y) };
  if (process.env.UPDATE_FIXTURES) writeFileSync(path, `${JSON.stringify(made)}\n`);
  assert.deepEqual(JSON.parse(readFileSync(path, 'utf8')), JSON.parse(JSON.stringify(made)));
  assert.ok(made.contours.length && made.water.length && made.words.length === 5 && made.short);
});
