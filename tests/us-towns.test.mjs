import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import '../lib/us-towns.mjs';
import { allTowns, townIn, townNear, townOf, TOWNS, townsLike, townsNear, townsWithin } from '../lib/valley-towns.mjs';

await test('TW5 the whole country is known on the server, every town by a label of its own', () => {
  const all = allTowns();
  assert.ok(all.length > 38_000); assert.equal(new Set(all.map((t) => t.label)).size, all.length); assert.equal(new Set(all.map((t) => t.state)).size, 52);
  for (const t of all) { assert.equal(townOf(t.label), t); assert.equal(townIn(t.label), t, t.label); }
  // The phone apps that are out already pass on only labels of this shape (AB1)
  for (const t of all) assert.match(t.label, /^[\p{L}.' -]{1,60}, [A-Za-z ]{2,30}$/u);
  for (const t of TOWNS) assert.equal(townOf(t.label), t, 'the lists a person read stay as they were');
});
await test('TW1 outside those lists a town must stand by itself before its state', () => {
  for (const [said, label] of [['Boone, NC', 'Boone, North Carolina'], ['Tucson and Marana, Arizona', 'Tucson, Arizona'], ['Charleston, West Virginia', 'Charleston, West Virginia'], ['Kansas City, Missouri', 'Kansas City, Missouri'], ['Whitefish and Kalispell, MT', 'Whitefish, Montana']]) assert.equal(townIn(said)?.label, label, said);
  for (const said of ['Bay Area, California', 'Northern California', 'Boone', 'Keswick, England']) assert.equal(townIn(said), null, said);
});
await test('AN1 a town is found as it is typed, with its state in full or in two letters, and by a rounded place', () => {
  assert.equal(townsLike('portland, or')[0].label, 'Portland, Oregon');
  assert.equal(townsLike('springfield il')[0].label, 'Springfield, Illinois');
  assert.equal(townsLike('waitsf')[0].label, 'Waitsfield, Vermont');
  assert.equal(townNear([-93.62, 42.03], townsNear([-93.6, 42])).label, 'Ames, Iowa');
  assert.deepEqual(townsNear([-3.1, 54.6]), []);
  assert.ok(townsWithin([-73, 44, -72.7, 44.3]).some((t) => t.name === 'Waitsfield'));
});
await test('TW5 no page carries the list', async () => {
  for (const file of ['valley-door', 'valley-page', 'quick-start', 'network-app']) assert.doesNotMatch(await readFile(new URL(`../components/${file}.tsx`, import.meta.url), 'utf8'), /us-towns/);
});
