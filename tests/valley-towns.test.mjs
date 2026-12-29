import assert from 'node:assert/strict';
import test from 'node:test';
import { quickStart } from '../lib/quick-start.mjs';
import { askPlace } from '../lib/valley-maker.mjs';
import { TOWNS, townIn, townWords, valleyPlaceOf } from '../lib/valley-towns.mjs';

await test('TW1 a town is known from its name and its state together, and the first one written counts', () => {
  for (const [said, label] of [
    ['Elmore, Vermont', 'Elmore, Vermont'], ['Elmore, VT', 'Elmore, Vermont'], ['the hills of elmore vermont', 'Elmore, Vermont'],
    ['Columbia Falls and Teakettle Mountain, Montana', 'Columbia Falls, Montana'], ['Barre Town, Vermont', 'Barre Town, Vermont'], ['Whitefish and Kalispell, MT', 'Whitefish, Montana'],
  ]) assert.equal(townIn(said)?.label, label, said);
  for (const said of ['Elmore', 'Arlington, Massachusetts', 'Elmore, Ohio', 'A valley in Vermont', 'Not set yet', '', null, 'Vermont, Elmore', 'Whitefish, Vermont', 'x'.repeat(300)]) assert.equal(townIn(said), null, String(said));
});
await test('TW1 every town can be asked for, and its label names it alone', () => {
  assert.equal(new Set(TOWNS.map((t) => t.label)).size, TOWNS.length);
  for (const t of TOWNS) { assert.doesNotThrow(() => askPlace([...t.place]), t.label); assert.equal(townIn(t.label), t, t.label); }
});
await test('TW2, TW3 a place comes from a steward or from the region, never from land', () => {
  const parcels = [{ boundaries: [{ geometry: { type: 'Polygon', coordinates: [[[-72.5, 44.5], [-72.4, 44.5], [-72.4, 44.6], [-72.5, 44.5]]] } }] }];
  assert.equal(valleyPlaceOf({ region: 'Not set yet', parcels }), null);
  assert.equal(valleyPlaceOf({ region: 'Elmore, Vermont', parcels }).town, 'Elmore, Vermont');
  assert.deepEqual(valleyPlaceOf({ region: 'Elmore, Vermont', livingValley: { place: [-73, 44], at: 1 } }).place, [-73, 44]);
});
await test('GS5 a short start writes the state of a town its land is near, and keeps the co-op’s name short', () => {
  const [lon, lat] = TOWNS.find((t) => t.label === 'Elmore, Vermont').place;
  const at = (x, y) => ({ type: 'Polygon', coordinates: [[[x, y], [x + 0.002, y], [x + 0.002, y + 0.002], [x, y + 0.002], [x, y]]] });
  const face = (place, geometry) => { let n = 0; return quickStart({ landName: 'Back woods', land: 'woods', geometry, confirmed: true, share: { place }, newId: () => `id-${++n}` }).steps.find((s) => s.op === 'update_coop').payload; };
  assert.deepEqual([face('Elmore', at(lon, lat)).name, face('Elmore', at(lon, lat)).region], ['Elmore Woods', 'Elmore, Vermont']);
  assert.deepEqual([face('Elmore, Vermont', at(lon, lat)).name, face('Elmore, Vermont', at(lon, lat)).region], ['Elmore Woods', 'Elmore, Vermont']);
  assert.deepEqual([face('Elmore', at(-114.1, 48.4)).name, face('Elmore', at(-114.1, 48.4)).region], ['Elmore Woods', 'Elmore']);
  assert.equal(townWords('Our valley', [lon, lat]).region, 'Our valley');
});
