// Corridor sides (lib/corridor-sides.mjs, WJ4). Synthetic shapes only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SIDES_LIMIT, corridorSides, memberSides, sidesLine } from '../lib/corridor-sides.mjs';

// a square of land about 220 m across, near 44.2 N, 72.8 W (a synthetic place)
const x0 = -72.8, y0 = 44.2, d = 0.001;
const square = { type: 'Polygon', coordinates: [[[x0, y0], [x0 + d * 1.4, y0], [x0 + d * 1.4, y0 + d], [x0, y0 + d], [x0, y0]]] };
const box = (minX, minY, maxX, maxY) => ({ type: 'Polygon', coordinates: [[[minX, minY], [maxX, minY], [maxX, maxY], [minX, maxY], [minX, minY]]] });
const midX = x0 + d * 0.7, midY = y0 + d * 0.5;

await test('WJ4 a corridor crossing the land north to south names north and south', () => {
  const strip = box(midX - d * 0.1, y0 - d * 3, midX + d * 0.1, y0 + d * 4);
  assert.deepEqual(corridorSides([strip], square), ['north', 'south']);
  const line = { type: 'LineString', coordinates: [[x0 - d * 3, midY], [x0 + d * 5, midY]] };
  assert.deepEqual(corridorSides([{ type: 'Feature', properties: {}, geometry: line }], square), ['east', 'west']);
  // a corridor that leaves only to the east and ends inside the land
  const spur = box(midX, midY - d * 0.1, x0 + d * 5, midY + d * 0.1);
  assert.deepEqual(corridorSides([spur], square), ['east']);
  // a bend: comes in from the north and leaves to the east
  assert.deepEqual(corridorSides([box(midX - d * 0.1, midY, midX + d * 0.1, y0 + d * 4), spur], square), ['north', 'east']);
});

await test('WJ4 a corridor not touching the land, or no corridor or outline, gives no sides and no line', () => {
  const far = box(x0 + d * 10, y0 + d * 10, x0 + d * 12, y0 + d * 20);
  assert.deepEqual(corridorSides([far], square), []);
  assert.deepEqual(corridorSides([], square), []);
  assert.deepEqual(corridorSides([box(midX - d * 0.1, y0 - d * 3, midX + d * 0.1, y0 + d * 4)], null), []);
  assert.equal(sidesLine([]), '');
  assert.equal(sidesLine(undefined), '');
});

await test('WJ4 it takes only corridor shapes and one outline, never land records', () => {
  assert.equal(corridorSides.length, 2);
  // land records (anything with an owner, outlines or a parcel id) are refused outright
  const parcel = { id: 'p', createdBy: 'someone', boundaries: [{ status: 'reviewed', geometry: square }] };
  assert.throws(() => corridorSides([parcel], square), /never land records/);
  assert.throws(() => corridorSides({ parcels: [parcel] }, square), /list/);
  // memberSides passes on the corridor layers and the viewer's own outline, nothing else
  const strip = box(midX - d * 0.1, y0 - d * 3, midX + d * 0.1, y0 + d * 4);
  const view = {
    woodlandLayers: [
      { projectId: 'w', status: 'reviewed', layers: { retained: [{ type: 'Feature', geometry: strip }], coreAreas: [] } },
      { projectId: 'w2', status: 'submitted', layers: { retained: [{ type: 'Feature', geometry: box(x0 - d * 5, midY - d * 0.1, x0 + d * 5, midY + d * 0.1) }] } },
    ],
    parcels: [
      { id: 'mine', mine: true, status: 'recorded', boundaries: [{ status: 'reviewed', geometry: square }] },
      { id: 'theirs', mine: false, status: 'recorded', boundaries: [{ status: 'reviewed', geometry: box(midX - d * 0.1, y0 + d * 1.2, midX + d * 0.1, y0 + d * 3) }] },
    ],
  };
  assert.deepEqual(memberSides(view), ['north', 'south'], 'a draft corridor layer is not used');
  assert.deepEqual(memberSides({ ...view, parcels: [view.parcels[1]] }), [], 'no outline of their own: no sides');
  assert.deepEqual(memberSides({ ...view, parcels: [{ ...view.parcels[0], boundaries: [{ status: 'submitted', geometry: square }] }] }), [], 'an outline not yet reviewed: no sides');
  assert.deepEqual(memberSides({ ...view, woodlandLayers: [] }), []);
  const source = readFileSync(new URL('../lib/corridor-sides.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /fetch\(|localStorage|sessionStorage|openStretches|recordedLand/);
});

await test('WJ4 the words name sides only and carry the standing limit', () => {
  assert.equal(
    sidesLine(['north', 'east']),
    `The mapped corridor runs on past the north and east sides of your land. The neighbors there are the ones to ask first. ${SIDES_LIMIT}`,
  );
  assert.match(sidesLine(['west']), /past the west side of your land/);
  assert.match(sidesLine(['north', 'east', 'south']), /north, east and south sides/);
  assert.match(SIDES_LIMIT, /structural connectivity only/);
  assert.doesNotMatch(sidesLine(['north']), /certif|guarantee|wildlife will|species|owner/i);
});
