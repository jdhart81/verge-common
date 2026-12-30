import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { googleMaps, mapFeatures, MAP_NOTICE, polygonsOf } from '../lib/landscape-map.mjs';
import { COVER, coverWords, drawingWords } from '../lib/landscape-words.mjs';
import { valleyPieces } from '../lib/valley-part.mjs';
import { exampleValley } from './helpers/example-valley.mjs';

const text = (file) => readFile(new URL(`../${file}`, import.meta.url), 'utf8');
const square = (x, y, n) => [[x, y], [x + n, y], [x + n, y + n], [x, y + n]];
await test('MV5 a hole stays a hole, an island in it is ground again, and order does not matter', () => {
  const rings = [square(4, 4, 1), square(0, 0, 10), square(20, 0, 5), square(3, 3, 4).reverse()];
  for (const list of [rings, rings.toReversed()]) {
    const got = polygonsOf(list).map((p) => p.length).sort((a, b) => a - b);
    assert.deepEqual(got, [1, 1, 2]);
  }
});
await test('MV1 the map answers to every call the 3D view answers to', async () => {
  const calls = (source) => new Set([...source.slice(source.lastIndexOf('\n  return {')).matchAll(/^ {4}([a-zA-Z]+)(?=[(,])/gm)].map((m) => m[1]));
  const scene = calls(await text('lib/valley-scene.mjs')), map = calls(await text('lib/landscape-map.mjs'));
  assert.ok(scene.size >= 12);
  for (const call of scene) assert.ok(map.has(call), call);
});
await test('MV2 land, corners and marks are drawn with no plan, and pieces with one', () => {
  const kinds = (f) => f.features.map((x) => x.properties.kind);
  assert.deepEqual(kinds(mapFeatures({ ring: square(0, 0, 1), draft: square(0, 0, 1), marks: [{ kind: 'wet', place: [0, 0] }] }, null)), ['mine', 'draft', 'corner', 'corner', 'corner', 'corner', 'mark']);
  const plan = exampleValley(), [w, s, e, n] = plan.box, ring = [[w, s], [e, s], [e, n], [w, n], [w, s]], land = valleyPieces(ring, plan);
  const on = mapFeatures({ ring, land, picks: new Set([0]) }, plan).features.filter((f) => f.properties.kind === 'piece');
  assert.ok(on.some((f) => f.properties.on) && new Set(on.map((f) => f.properties.on)).size === Math.min(2, land.pieces.length));
  for (const f of on) for (const r of f.geometry.coordinates) assert.deepEqual(r[0], r.at(-1));
});
await test('MV3 who sends the map is said before it is asked for, and no map is asked for with an outline', async () => {
  assert.match(MAP_NOTICE, /OpenFreeMap.*Geological Survey.*internet address/);
  const page = await text('components/valley-page.tsx'), door = await text('components/valley-door.tsx');
  assert.match(page, /const wait = flat && !agreed;/); assert.match(page, /\{MAP_NOTICE\}/); assert.match(door, /\{MAP_NOTICE\}/);
  assert.equal(googleMaps([-93.62, 42.03]), 'https://www.google.com/maps/search/?api=1&query=42.03000%2C-93.62000');
  for (const file of ['components/valley-page.tsx', 'lib/landscape-map.mjs']) assert.doesNotMatch(await text(file), /maps\.googleapis|google\.com\/vt/);
});
await test('AN5 open country is never called woods, and says what its widths are worth', () => {
  assert.equal(coverWords({ cover: 'open' }), COVER.open); assert.equal(coverWords({}), COVER.woods); assert.equal(coverWords(null), COVER.woods);
  for (const [key, words] of Object.entries(COVER.open)) if (key !== 'note') assert.doesNotMatch(words, /woods|old-growth|trees/i, key);
  assert.match(COVER.open.note, /only a place to begin.*local ecologist/);
});
await test('AN2 whatever became of the drawing, the words lead on', () => {
  assert.match(drawingWords({ state: 'drawing' }), /do not have to wait/);
  assert.match(drawingWords({ state: 'drawing', slow: true }), /not answering.*do not have to wait/);
  assert.match(drawingWords({ state: 'failed', why: 'Too large.' }), /^Too large\. The map works without it\.$/);
  assert.equal(drawingWords(null), '');
});
