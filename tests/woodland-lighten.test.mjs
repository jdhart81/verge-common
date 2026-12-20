// Drafted spine corridors are stored with lighter outlines (lib/woodland-editor.mjs, LT1 to LT3).
import test from 'node:test';
import assert from 'node:assert/strict';
import { deriveSpine, checkConnectivitySync, spineNetwork } from '@viridis/dfm-core';
import { LIGHTEN_M, lightenOutline, mergeSpineDraft } from '../lib/woodland-editor.mjs';
import { round7 } from '../lib/woodland-input.mjs';
import { watershed, withAges } from './dfm-watershed-fixture.mjs';

const fixture = watershed({ treatments: [] });
const drafted = deriveSpine(fixture);
const corners = (features) => features.reduce((n, f) => n + f.geometry.coordinates.flat().length, 0);
const M = 111320;
/** Distance in meters from a point to the nearest edge of a ring. */
function toRing(p, ring) {
  const k = Math.cos((p[1] * Math.PI) / 180) * M;
  let near = Infinity;
  for (let i = 0; i + 1 < ring.length; i++) {
    const ax = ring[i][0] * k, ay = ring[i][1] * M, dx = ring[i + 1][0] * k - ax, dy = ring[i + 1][1] * M - ay, px = p[0] * k - ax, py = p[1] * M - ay;
    const t = Math.max(0, Math.min(1, (px * dx + py * dy) / (dx * dx + dy * dy || 1)));
    near = Math.min(near, Math.hypot(px - t * dx, py - t * dy));
  }
  return near;
}
/** Shoelace area of a ring in square meters. */
function area(ring) {
  const k = Math.cos((ring[0][1] * Math.PI) / 180) * M;
  let twice = 0;
  for (let i = 0; i + 1 < ring.length; i++) twice += ring[i][0] * k * ring[i + 1][1] * M - ring[i + 1][0] * k * ring[i][1] * M;
  return Math.abs(twice) / 2;
}

await test('LT1 every kept corner is the engine’s, every dropped one is within half a meter of the kept outline', () => {
  assert.equal(drafted.status, 'ok');
  assert.equal(LIGHTEN_M, 0.5);
  let before = 0, after = 0;
  for (const f of drafted.features) {
    const light = lightenOutline(f.geometry);
    assert.equal(light.type, f.geometry.type);
    f.geometry.coordinates.forEach((ring, r) => {
      const kept = light.coordinates[r], set = new Set(ring.map((p) => p.join()));
      before += ring.length; after += kept.length;
      for (const p of kept) assert.ok(set.has(p.join()), 'a kept corner is one the engine drafted');
      for (const p of ring) assert.ok(toRing(p, kept) <= LIGHTEN_M + 1e-6, `${toRing(p, kept)} m`);
      // The area a corridor covers moves by well under one percent.
      assert.ok(Math.abs(area(kept) - area(ring)) / area(ring) < 0.005, `${area(kept)} against ${area(ring)}`);
    });
  }
  // The point of it: far fewer corners to store and to analyze.
  assert.ok(after < before / 2, `${after} of ${before}`);
});

await test('LT2 rings stay closed with at least four positions; small ones are left whole', () => {
  for (const f of drafted.features)
    for (const ring of lightenOutline(f.geometry).coordinates) {
      assert.ok(ring.length >= 4);
      assert.deepEqual(ring[0], ring.at(-1));
    }
  const square = { type: 'Polygon', coordinates: [[[0, 0], [0.001, 0], [0.001, 0.001], [0, 0.001], [0, 0]]] };
  assert.deepEqual(lightenOutline(square), square);
  // A sliver whose corners all lie within half a meter of one another keeps a valid ring.
  const sliver = { type: 'Polygon', coordinates: [[[0, 0], [0.000001, 0], [0.000002, 0.000001], [0.000003, 0], [0.000002, -0.000001], [0.000001, -0.000001], [0, 0]]] };
  const lightSliver = lightenOutline(sliver).coordinates[0];
  assert.ok(lightSliver.length >= 4);
  assert.deepEqual(lightSliver[0], lightSliver.at(-1));
  // Both shapes of outline are handled; anything else is returned as it came.
  const multi = { type: 'MultiPolygon', coordinates: [drafted.features[0].geometry.coordinates, square.coordinates] };
  const lightMulti = lightenOutline(multi);
  assert.equal(lightMulti.coordinates.length, 2);
  assert.ok(lightMulti.coordinates[0][0].length < multi.coordinates[0][0].length);
  const line = { type: 'LineString', coordinates: [[0, 0], [1, 1]] };
  assert.equal(lightenOutline(line), line);
});

await test('LT3 only drafted spine corridors are lightened, and the engine’s answers on them do not change', () => {
  const drawn = { type: 'Feature', properties: { dfm_id: 'drawn-1', name: 'Hand-drawn buffer' }, geometry: drafted.features[0].geometry };
  const merged = mergeSpineDraft([drawn], drafted.features, fixture.streams);
  assert.deepEqual(merged[0], drawn, 'a drawn feature is kept exactly');
  const spine = merged.slice(1);
  assert.equal(spine.length, drafted.features.length);
  assert.ok(corners(spine) < corners(drafted.features) / 2);
  // The same network, the same check: lightened corridors against the engine's own, as stored.
  const full = { ...fixture, retained: withAges(round7(drafted.features)) };
  const light = { ...fixture, retained: withAges(spine) };
  const a = checkConnectivitySync(full), b = checkConnectivitySync(light);
  assert.equal(b.status, a.status);
  assert.deepEqual(b.lostLinks, a.lostLinks);
  assert.deepEqual(b.pinchedLinks, a.pinchedLinks);
  const na = spineNetwork(full, { cuts: true }), nb = spineNetwork(light, { cuts: true });
  assert.equal(nb.status, 'ok');
  for (const k of ['sections', 'cores', 'linkedPairs', 'robustPairs', 'totalPairs', 'dendritic'])
    assert.deepEqual(nb.summary[k], na.summary[k], k);
});
