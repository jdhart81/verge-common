import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { area } from '@turf/area';
import { coopNetwork } from '../lib/woodlot-network.mjs';
import { recordedLand, openStretches, stretchWords, stretchDrawing, inviteNext, MIN_STRETCH_M2, MAX_LISTED, STRETCH_LIMIT } from '../lib/open-stretches.mjs';
import { inviteMessage, CORRIDOR_REASON } from '../lib/neighbor-invite.mjs';

// A synthetic corridor about 2.2 km long and 110 m wide, in two reviewed pieces, at no real place.
const box = (x0, y0, x1, y1) => ({ type: 'Polygon', coordinates: [[[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]] });
const corridorA = box(10.0, 50.0, 10.015, 50.001);
const corridorB = box(10.015, 50.0, 10.03, 50.001);
const layers = (status, features) => ({ id: `v-${status}-${features.length}`, projectId: 'w1', status, layers: { retained: features.map((geometry) => ({ type: 'Feature', properties: {}, geometry })), coreAreas: [] } });
const parcel = (id, geometry, { status = 'submitted', boundary = 'reviewed' } = {}) => ({ id, name: `Secret name ${id}`, createdBy: `member-${id}`, projectId: 'w1', status, boundaries: [{ id: `b-${id}`, status: boundary, geometry }] });
const view = (parcels, versions = [layers('reviewed', [corridorA, corridorB])]) => ({ visibility: 'private', woodlandLayers: versions, parcels });
// Two pieces of member land across the corridor, leaving three open stretches of different length.
const landWest = box(10.004, 49.999, 10.008, 50.002);
const landEast = box(10.02, 49.999, 10.022, 50.002);

await test('OS1 only the latest reviewed corridor map and reviewed outlines are read', () => {
  const draftOnly = view([parcel('a', landWest)], [layers('draft', [corridorA])]);
  assert.equal(inviteNext(draftOnly, { steward: true }).result.mapped, false, 'a draft map is never used');
  assert.match(stretchWords(openStretches(coopNetwork(draftOnly), [])).headline, /has not mapped its corridor network yet/);
  const land = recordedLand(view([parcel('a', landWest), parcel('b', landEast, { boundary: 'submitted' }), parcel('c', landEast, { status: 'withdrawn' })]));
  assert.equal(land.length, 1, 'an unreviewed outline and withdrawn land are left out');
});

await test('OS2 it is for stewards only, and reads nothing but the view', async () => {
  const v = view([parcel('a', landWest)]);
  assert.equal(inviteNext(v, { steward: false }), null);
  assert.equal(inviteNext(v), null);
  assert.equal(inviteNext({ ...v, visibility: 'archived' }, { steward: true }), null);
  const source = await readFile(new URL('../lib/open-stretches.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /fetch\(|localStorage|sessionStorage|navigator\.|applyCommand|XMLHttpRequest/);
  const card = await readFile(new URL('../components/invite-neighbor.tsx', import.meta.url), 'utf8');
  assert.match(card, /inviteNext\(state, \{ steward \}\)/);
  assert.match(card, /Only stewards see this map\./);
});

await test('OS3 places, never people: nothing names a parcel, a member or an owner', () => {
  const next = inviteNext(view([parcel('a', landWest), parcel('b', landEast)]), { steward: true });
  const text = JSON.stringify(next);
  assert.doesNotMatch(text, /Secret name|member-a|member-b|b-a|createdBy|"id"|"name"/);
  for (const stretch of next.result.stretches) assert.deepEqual(Object.keys(stretch).sort(), ['anchor', 'areaM2', 'geometry', 'rank']);
  assert.match(next.words.detail, /never a person/);
  assert.match(next.words.detail, /looks nobody up/);
});

await test('OS4 the figures are measured: open and covered add up, largest first, slivers counted', () => {
  const v = view([parcel('a', landWest), parcel('b', landEast)]);
  const result = openStretches(coopNetwork(v), recordedLand(v));
  const total = area({ type: 'Feature', properties: {}, geometry: box(10.0, 50.0, 10.03, 50.001) });
  assert.ok(Math.abs(result.totalM2 - total) / total < 0.001, 'the two reviewed pieces are measured as one network');
  assert.ok(Math.abs(result.openM2 + result.coveredM2 - result.totalM2) <= 1);
  assert.equal(result.stretches.length, 3);
  assert.deepEqual(result.stretches.map((s) => s.rank), [1, 2, 3]);
  assert.ok(result.stretches[0].areaM2 > result.stretches[1].areaM2 && result.stretches[1].areaM2 > result.stretches[2].areaM2);
  // The longest gap is the middle one (10.008 to 10.020).
  const xs = result.stretches[0].geometry.coordinates[0].map((p) => p[0]);
  assert.ok(Math.abs(Math.min(...xs) - 10.008) < 1e-6 && Math.abs(Math.max(...xs) - 10.02) < 1e-6);
  const listed = result.stretches.reduce((sum, s) => sum + s.areaM2, 0);
  assert.ok(Math.abs(listed - result.openM2) <= 3);
  assert.ok(Math.abs(result.openShare - result.openM2 / result.totalM2) < 0.001);
  // A sliver: land that leaves a strip under the listing size is counted, not listed.
  const nearlyAll = box(10.00002, 49.999, 10.03, 50.002);
  const sliver = openStretches(coopNetwork(v), [{ type: 'Feature', properties: {}, geometry: nearlyAll }]);
  assert.equal(sliver.stretches.length, 0);
  assert.ok(sliver.openM2 > 0 && sliver.openM2 < MIN_STRETCH_M2);
  assert.equal(sliver.unlisted, 1);
  // No member land at all: the whole network is one open stretch.
  const none = openStretches(coopNetwork(v), []);
  assert.equal(none.openShare, 1);
  assert.equal(none.stretches.length, 1);
  assert.ok(MAX_LISTED >= 3);
});

await test('OS5 the words say what was measured and carry the limit', () => {
  const v = view([parcel('a', landWest), parcel('b', landEast)]);
  const next = inviteNext(v, { steward: true });
  assert.match(next.words.headline, /^About \d+% of the mapped corridor network has no member land on it yet, in 3 stretches\.$/);
  assert.ok(next.words.detail.endsWith(STRETCH_LIMIT));
  assert.match(STRETCH_LIMIT, /structural connectivity only/);
  assert.match(STRETCH_LIMIT, /no judgment of the land or its owner/);
  assert.equal(next.words.rows.length, 3);
  assert.doesNotMatch(JSON.stringify(next.words), /best|priority|target|should join|certif|proven|\$/i);
  const covered = inviteNext(view([parcel('all', box(9.99, 49.99, 10.04, 50.01))]), { steward: true });
  assert.equal(covered.words.headline, 'Member land lies on all of the mapped corridor network.');
  // The drawing is the same shapes in a box, each stretch with its number.
  const drawing = stretchDrawing(coopNetwork(v), recordedLand(v), next.result);
  assert.equal(drawing.stretches.length, 3);
  for (const stretch of drawing.stretches) {
    assert.match(stretch.d, /^M[\d. ]+L/);
    assert.ok(stretch.at[0] >= 0 && stretch.at[0] <= drawing.width && stretch.at[1] >= 0 && stretch.at[1] <= drawing.height);
  }
  assert.doesNotMatch(drawing.network + drawing.land, /NaN|Infinity/);
});

await test('IV3 the corridor reason is one fixed sentence that names no place, size or person', () => {
  const plain = inviteMessage({ coopName: 'Test Co-op', link: 'https://example.org/join/abc', kind: 'invitation' });
  const why = inviteMessage({ coopName: 'Test Co-op', link: 'https://example.org/join/abc', kind: 'invitation', reason: 'corridor' });
  assert.equal(why.text, `${plain.text} ${CORRIDOR_REASON}`);
  assert.equal(inviteMessage({ coopName: 'Test Co-op', link: 'https://example.org/join/abc', kind: 'invitation', reason: 'anything else' }).text, plain.text);
  assert.doesNotMatch(CORRIDOR_REASON, /\d|hectare|acre|stretch \d|north|south|east|west|road|stream|certif|carbon|\$/i);
  assert.match(CORRIDOR_REASON, /Your land stays yours/);
  assert.match(CORRIDOR_REASON, /each owner agrees only for their own plot/);
});
