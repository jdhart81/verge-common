// The front door (docs/FRONT_DOOR.md).
import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { photoTiles } from '../lib/valley-photo.mjs';
import { bestValleyCoop, TOWNS, townNear, townsLike } from '../lib/valley-towns.mjs';
import { createValleyAhead } from '../self-hosted/valley-ahead.mjs';
import { planStore } from '../self-hosted/valley-plans.mjs';
import { planHolds } from '../lib/valley-plan.mjs';
import { exampleValley } from './helpers/example-valley.mjs';

const coop = (id, extra = {}) => ({ id, region: 'Somewhere', slug: null, reviewed: false, members: 1, created: 1, mine: false, ...extra });
await test('TW4 one valley, one co-op: whose a town leads to', () => {
  const label = 'Waitsfield, Vermont', named = coop('named', { region: label, slug: 'living-a' }), beside = coop('beside', { region: 'Warren, Vermont', slug: 'living-a', members: 9 }), other = coop('other', { region: 'Elmore, Vermont', slug: 'living-b', members: 50 });
  assert.equal(bestValleyCoop([beside, named, other], { label, slug: 'living-a' }).id, 'named', 'the one that names the town');
  assert.equal(bestValleyCoop([beside, other], { label, slug: 'living-a' }).id, 'beside', 'else one in the same valley');
  assert.equal(bestValleyCoop([other], { label, slug: 'living-a' }), null);
  assert.equal(bestValleyCoop([other, coop('signed', { slug: 'signed', reviewed: true, holds: true })], { label, slug: 'living-a' }).id, 'signed', 'a reviewed valley the town lies in, under another name');
  assert.equal(bestValleyCoop([beside, other], { label, slug: null }), null, 'a valley not drawn yet matches by name alone');
  assert.equal(bestValleyCoop([named, coop('own', { slug: 'living-a', mine: true })], { label, slug: 'living-a' }).id, 'own', 'this person’s own goes first');
  assert.equal(bestValleyCoop([other, coop('signed', { reviewed: true })]).id, 'signed', 'the door opens on a reviewed valley');
  assert.equal(bestValleyCoop([coop('new', { created: 9 }), coop('old', { created: 2 })]).id, 'old');
  assert.equal(bestValleyCoop([]), null);
});
await test('TW4 a plan holds the places inside its watershed', () => {
  const plan = exampleValley();
  assert.equal(planHolds(plan, [-72.84, 44.16]), true);
  assert.equal(planHolds(plan, [-72.899, 44.219]), false, 'in the box, outside the watershed');
  assert.equal(planHolds(plan, [-70, 44]), false);
});
await test('FD3 a town is found from the first letters, and from a place on the device', () => {
  assert.equal(townsLike('waits')[0].label, 'Waitsfield, Vermont');
  assert.equal(townsLike('Columbia F')[0].label, 'Columbia Falls, Montana');
  assert.ok(townsLike('b').length <= 6);
  assert.deepEqual(townsLike('  '), []);
  assert.deepEqual(townsLike('Paris'), []);
  for (const t of TOWNS) assert.ok(townsLike(t.label).some((x) => x.label === t.label), t.label);
  assert.equal(townNear([-114.18, 48.37], TOWNS).label, 'Columbia Falls, Montana');
  assert.equal(townNear([-100, 40], TOWNS), null);
});
await test('PH1, PH2 whole tiles from the one address, never too many', () => {
  const tiles = photoTiles([-114.21, 48.31, -114.175, 48.334], 1664);
  assert.ok(tiles.length >= 9 && tiles.length <= 49);
  for (const t of tiles) { assert.match(t.url, /^https:\/\/basemap\.nationalmap\.gov\/.*\/tile\/\d+\/\d+\/\d+$/); assert.doesNotMatch(t.url, /48\.3|114\.2/); }
  assert.ok(Math.min(...tiles.map((t) => t.x)) <= 0 && Math.max(...tiles.map((t) => t.x + t.w)) >= 1664, 'the picture is covered');
  assert.ok(Math.min(...tiles.map((t) => t.y)) <= 0 && Math.max(...tiles.map((t) => t.y + t.h)) >= 1664);
  assert.ok(photoTiles([-115, 48, -114, 49], 1664).length <= 49);
});
await test('AV5 every town, one at a time, only after the co-ops and only with room', async () => {
  const asked = [], state = new Map(); let rows = [], roomy = true;
  const drawings = { look: async (p) => { asked.push(p.join()); return { state: state.get(p.join()) ?? 'drawing' }; } };
  const ahead = createValleyAhead({ db: { prepare: () => ({ all: () => rows }) }, drawings, plans: { get: async () => null }, towns: [[1, 1], [2, 2], [3, 3]], room: async () => roomy });
  await ahead.tick(); assert.deepEqual(asked, ['1,1'], 'the first town waits for its drawing');
  rows = [{ region: 'Elmore, Vermont', updated_at: 5, design: null, living: null }];
  asked.length = 0; await ahead.tick(); assert.equal(asked.length, 1); assert.notEqual(asked[0], '1,1', 'a co-op goes first');
  state.set(asked[0], 'ready'); rows = []; state.set('1,1', 'ready'); state.set('2,2', 'failed');
  asked.length = 0; await ahead.tick(); assert.deepEqual(asked.slice(-3), ['1,1', '2,2', '3,3'], 'a town that cannot be drawn holds up nobody');
  roomy = false; asked.length = 0; await ahead.tick(); assert.deepEqual(asked, []);
});
await test('the server holds only the plans asked for last', async () => {
  const root = await mkdtemp(join(tmpdir(), 'plans-'));
  for (const slug of ['one', 'two', 'three']) await writeFile(join(root, `${slug}.json`), JSON.stringify({ ...exampleValley(), slug }));
  const store = planStore(root, { most: 2 }), one = await store.get('one');
  assert.equal(await store.get('one'), one, 'read once');
  await store.get('two'); await store.get('three');
  assert.notEqual(await store.get('one'), one, 'let go of, and read again');
});
