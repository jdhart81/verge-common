// The co-op map (lib/coop-land-map.mjs, LM1 to LM6).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MAP_SIZE, coopLandMap, meetingPoint, ownOutlines } from '../lib/coop-land-map.mjs';
import { woodlotOptions } from '../lib/woodlot-options.mjs';

const ring = (west, south = 44.2, w = 0.004, h = 0.004) => [[west, south], [west + w, south], [west + w, south + h], [west, south + h], [west, south]];
const parcel = (id, west, extra = {}) => ({ id, name: `Land ${id}`, mine: true, status: 'submitted', projectId: 'w', boundaries: [{ status: 'submitted', geometry: { type: 'Polygon', coordinates: [ring(west)] } }], ...extra });
const base = (extra = {}) => ({ projects: [{ id: 'w', kind: 'woodland' }], parcels: [parcel('a', -72.8)], fieldDesigns: [], sharedLand: { total: 1, hidden: 0, others: [] }, ...extra });

await test('LM1 LM2 it draws what the viewer holds and only counts the rest', () => {
  const map = coopLandMap(base({ sharedLand: { total: 4, hidden: 2, others: [{ ring: ring(-72.7958), woods: true }] } }));
  assert.deepEqual(map.pieces.map((p) => [p.who, p.name]), [['mine', 'Land a'], ['shown', '']]);
  assert.deepEqual(map.lines, ['2 pieces of land on this map', 'Two of them sit side by side', '2 more pieces are not shown, because their owners have not chosen to show them']);
  assert.match(coopLandMap(base({ sharedLand: { total: 2, hidden: 1, others: [] } })).lines[1], /^1 more piece is not shown, because its owner/);
  assert.equal(coopLandMap(base({ parcels: [parcel('a', -72.8, { mine: false })] })).pieces[0].who, 'record');
  for (const none of [undefined, {}, base({ parcels: [] }), base({ parcels: [parcel('a', -72.8, { status: 'withdrawn' })] })]) assert.equal(coopLandMap(none), null);
});

await test('LM1 the band is the viewer’s own kept sketch, never a neighbor’s', () => {
  const option = woodlotOptions(ring(-72.8).slice(0, -1)).options[0], step = option.steps[option.start];
  const design = { parcelId: 'a', kind: 'woods-corridor', direction: option.id, widthM: step.widthM };
  assert.ok(coopLandMap(base({ fieldDesigns: [design] })).pieces[0].band);
  assert.equal(coopLandMap(base()).pieces[0].band, '');
  assert.equal(coopLandMap(base({ parcels: [parcel('a', -72.8, { mine: false })], fieldDesigns: [design] })).pieces[0].band, '');
});

await test('LM1 only the reviewed corridor is drawn', () => {
  const layers = { retained: [{ geometry: { type: 'Polygon', coordinates: [ring(-72.799, 44.201, 0.001, 0.001)] } }] };
  assert.ok(coopLandMap(base({ woodlandLayers: [{ projectId: 'w', status: 'reviewed', layers }] })).network);
  assert.equal(coopLandMap(base({ woodlandLayers: [{ projectId: 'w', status: 'submitted', layers }] })).network, '');
});

await test('LM3 one scale, inside the frame, north up', () => {
  const map = coopLandMap(base({ parcels: [parcel('a', -72.8), parcel('b', -72.79)] }));
  for (const piece of map.pieces) for (const pair of piece.d.replace(/[MZ]/g, '').split('L')) {
    const [x, y] = pair.split(' ').map(Number);
    assert.ok(x >= MAP_SIZE.padding - 1 && x <= MAP_SIZE.width - MAP_SIZE.padding + 1 && y >= MAP_SIZE.padding - 1 && y <= MAP_SIZE.height - MAP_SIZE.padding + 1);
  }
  assert.ok(map.pieces[0].at[0] < map.pieces[1].at[0], 'west is left');
  // 0.014 degrees of longitude at 44.2 north is about 1,116 m across the drawn width
  const metresPerPx = Number(map.scaleBar.words.split(' ')[0]) / map.scaleBar.px;
  assert.ok(Math.abs(metresPerPx * (MAP_SIZE.width - 2 * MAP_SIZE.padding) - 1116) < 12);
});

await test('LM4 side by side means outlines within 30 metres', () => {
  const box = (x, y = 0) => [[x, y], [x + 100, y], [x + 100, y + 100], [x, y + 100], [x, y]];
  assert.deepEqual(meetingPoint(box(0), box(120)), [110, 50]);
  assert.ok(meetingPoint(box(0), box(130)), 'exactly 30 m');
  assert.equal(meetingPoint(box(0), box(131)), null);
  assert.ok(meetingPoint(box(0), box(50)), 'overlapping outlines count');
  assert.equal(coopLandMap(base({ parcels: [parcel('a', -72.8), parcel('b', -72.79)] })).meets.length, 0);
});

await test('LM5 LM6 the same facts in words, and a bad shape never breaks the page', () => {
  const map = coopLandMap(base({ sharedLand: { hidden: 0, others: [{ ring: [['x', 1]] }, null, { ring: ring(-72.7958) }] } }));
  assert.equal(map.pieces.length, 2);
  assert.equal(map.hidden, 2, 'left out and said so');
  for (const line of map.lines) assert.ok(map.label.includes(line));
  const screen = readFileSync(new URL('../components/coop-land-map.tsx', import.meta.url), 'utf8');
  assert.match(screen, /className="sr-only">\{map\.label\}/);
  assert.doesNotMatch(screen, /fetch\(|maplibre|https?:/, 'no map provider is contacted');
  assert.match(screen, /not a survey/);
  assert.deepEqual(ownOutlines(base({ parcels: [parcel('a', -72.8, { outlineShared: true }), parcel('b', -72.8, { mine: false })] })), [{ id: 'a', name: 'Land a', shown: true }]);
});

await test('the phone apps’ shared example file is what this code draws', async () => {
  const { fixture } = await import('../scripts/coop-map-fixture.mjs');
  const kept = JSON.parse(readFileSync(new URL('../ios/CoreTests/Fixtures/coop-map.json', import.meta.url), 'utf8'));
  assert.deepEqual(kept, JSON.parse(JSON.stringify(fixture)), 'run node scripts/coop-map-fixture.mjs');
});
