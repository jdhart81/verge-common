import assert from 'node:assert/strict';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { downToSea, outletOf, seaWords } from '../lib/to-the-sea.mjs';
import { createToTheSea, townsAlong } from '../self-hosted/to-the-sea.mjs';

const water = {
  '010100010101': ['010100010102', -72, 44, 'Little Brook', 'Upper'], '010100010102': ['010100010103', -72.1, 44.1, 'Clear River', 'Middle'],
  '010100010199': ['010100010102', -72, 44.2, 'Side Brook', 'Side'], '010100010103': ['010100020101', -72.2, 44.2, 'Clear River', 'Lower'],
  '010100020101': ['010100020102', -71, 43.5, 'Clear River', 'Lake Example'], '010100020102': ['OCEAN', -70, 43, 'Great River', 'Mouth'],
  '160100010101': ['CLOSED BASIN', -115, 39, 'Dry Creek', 'Salt Flat'], '040100010101': ['CANADA', -73, 45, 'Rivière Claire', 'Border'],
  '100100010101': ['100100010102', -110, 45, '', 'A'], '100100010102': ['100100010101', -110.1, 45, '', 'B'],
};
await test('TS1, TS2 it leaves the landscape by its outlet and goes down one small watershed at a time', () => {
  assert.equal(outletOf(water, '0101000101'), '010100010103');
  assert.equal(outletOf(water, '010100010199'), '010100010199'); assert.equal(outletOf(water, '9999999999'), null);
  const way = downToSea(water, '0101000101');
  assert.deepEqual(way.line, [[-72.2, 44.2], [-71, 43.5], [-70, 43]]);
  assert.deepEqual(way.rivers, ['Clear River', 'Lake Example', 'Great River']);
  assert.deepEqual(way.end, { kind: 'sea', sea: 'the Atlantic' });
  assert.equal(downToSea(water, '9999999999'), null);
});
await test('TS3 the words say no more than is known', () => {
  assert.equal(seaWords(downToSea(water, '0101000101')), 'Rain that falls here runs down the Clear River, Lake Example and the Great River, and out to the Atlantic. That is more than 130 miles.');
  assert.equal(seaWords(downToSea(water, '160100010101')), 'Rain that falls here runs down the Dry Creek. It never reaches the sea. It ends at Salt Flat.');
  assert.equal(seaWords(downToSea(water, '040100010101')), 'Rain that falls here runs down the Rivière Claire, and on through the St. Lawrence River to the Atlantic.');
  assert.equal(downToSea(water, '100100010101').line.length, 2, 'a ring in the data ends');
  assert.equal(downToSea({ a1: ['OCEAN', -120, 40, '', ''], '180100010101': ['OCEAN', -124, 40, 'Mad River', 'x'] }, '180100010101').end.sea, 'the Pacific');
});
await test('TS1 a river keeps one name over a border, and a long way names its first and last', () => {
  const two = { '040100010101': ['040100010102', -73, 45, 'Richelieu River', 'x'], '040100010102': ['CANADA', -73, 46, 'Rivière Richelieu', 'y'] };
  assert.deepEqual(downToSea(two, '040100010101').rivers, ['Richelieu River']);
  const words = seaWords({ rivers: ['A River', 'B River', 'C River', 'D River', 'E River', 'F River', 'G River'], miles: 1204, end: { kind: 'sea', sea: 'the Gulf' }, last: '' });
  assert.equal(words, 'Rain that falls here runs down the A River, the B River, the C River, the F River and the G River, and out to the Gulf. That is more than 1200 miles.');
});
await test('TS2 the server answers a landscape by name, and nothing when it has no water file', async () => {
  const root = await mkdtemp(join(tmpdir(), 'sea-')), plans = { get: async (s) => (s === 'reviewed' ? { box: [-73, 44, -72, 45] } : null) }, ready = { holding: async () => ({ slug: 'living-0101000101' }) };
  const sea = createToTheSea({ root, plans, ready });
  assert.equal(await sea.find('living-0101000101'), null);
  await mkdir(join(root, 'ready')); await writeFile(join(root, 'ready', 'water.json'), JSON.stringify(water));
  assert.equal((await sea.find('living-0101000101')).end.kind, 'sea');
  assert.equal((await sea.find('reviewed')).end.kind, 'sea');
  for (const bad of [null, '', '../x', 'living-1', 'living-9999999999']) assert.equal(await sea.find(bad), null);
  const near = ([lon]) => [{ label: `small ${lon}`, size: 1 }, { label: `big ${Math.round(lon)}`, size: 9 }];
  assert.ok(townsAlong(Array.from({ length: 300 }, (_, i) => [-100 + i / 10, 40]), near).length <= 8);
});
