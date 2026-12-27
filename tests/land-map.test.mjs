// The land map and adding land from it (docs/LAND_MAP.md).
import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { applyCommand, memberView, newWorkspace } from '../lib/network.mjs';
import { MAP_KEYS, addLand, landMap, stepId } from '../lib/land-map.mjs';
import { CORRIDOR_PROJECT, FIELDS_PROJECT } from '../lib/shared-land.mjs';

const NOW = 1_800_000_000_000;
const ana = { id: 'ana' }, ben = { id: 'ben' }, cy = { id: 'cy' };
const square = (x, y, d = 0.004) => ({ type: 'Polygon', coordinates: [[[x, y], [x + d, y], [x + d, y + d], [x, y + d], [x, y]]] });
const geometry = square(-72.8, 44.2);

/** A small stand-in for the server: stored co-ops, versions and one answer per request ID. */
function server() {
  const db = new Map(), log = [];
  let clock = NOW;
  const run = (user) => ({
    load: async (id) => { const row = db.get(id); if (!row) throw new Error('Co-op not found.'); return { state: structuredClone(row.state), version: row.version }; },
    create: async (requestId, payload) => {
      if (!db.has(requestId)) { db.set(requestId, { state: newWorkspace({ ...payload, displayName: 'Ana' }, user, (clock += 1000), requestId), version: 0 }); log.push('create'); }
      return requestId;
    },
    command: async (id, op, payload, requestId, version) => {
      const row = db.get(id);
      const hash = JSON.stringify({ op, payload });
      const seen = row.state.audit.find((a) => a.id === requestId);
      if (seen) { assert.equal(row.hashes[requestId], hash, 'the same request ID carries the same command'); return row; }
      assert.equal(version, row.version, 'each step builds on the one before');
      row.state = applyCommand(row.state, user, { op, payload }, (clock += 1000), requestId);
      row.version += 1; (row.hashes ??= {})[requestId] = hash; log.push(op);
      return row;
    },
  });
  const rows = () => [...db.values()].map(({ state, version }) => ({ state, version }));
  return { db, log, run, rows, map: (user) => landMap(rows(), { userId: user.id }) };
}
const answers = (extra = {}) => ({ requestId: randomUUID(), name: 'Back woods', land: 'woods', geometry, confirmed: true, ...extra });
/** Ben joins Ana's co-op. */
function join(s, coopId, user, name) {
  const row = s.db.get(coopId);
  row.state = applyCommand(row.state, user, { op: 'request_membership', payload: { name } }, NOW + 500_000, randomUUID());
  row.state = applyCommand(row.state, ana, { op: 'member_status', payload: { id: row.state.members.at(-1).id, status: 'active' } }, NOW + 500_001, randomUUID());
  row.version += 2;
}
const open = (s, coopId) => {
  const row = s.db.get(coopId);
  row.state = applyCommand(row.state, ana, { op: 'update_coop', payload: { name: 'Example Woods', region: 'A valley', summary: 'Neighbors', visibility: 'public' } }, NOW + 400_000, randomUUID());
  row.version += 1;
};

await test('MP4 MP6 adding land starts a private co-op with the land in the shared project', async () => {
  const s = server();
  const { coopId, landId } = await addLand(answers(), ana.id, s.run(ana));
  assert.deepEqual(s.log, ['create', 'create_project', 'record_parcel', 'save_boundary']);
  const { state } = s.db.get(coopId);
  assert.equal(state.visibility, 'private');
  assert.equal(state.projects[0].name, CORRIDOR_PROJECT.name);
  assert.equal(state.parcels[0].outlineShared ?? false, false);
  assert.equal(state.parcels[0].boundaries[0].externalSearchAllowed, false);
  const map = s.map(ana);
  assert.equal(map.land.length, 1);
  assert.deepEqual({ ...map.land[0], ring: 0, squareMetres: 0 }, { id: landId, coopId, coopName: 'Back woods', who: 'mine', name: 'Back woods', woods: true, reviewed: false, shown: false, squareMetres: 0, ring: 0 });
  assert.ok(map.land[0].squareMetres > 140_000 && map.land[0].squareMetres < 145_000);
  assert.equal(map.coops[0].steward, true);
});

await test('MP4 nothing is written until every answer is there', async () => {
  const bow = { type: 'Polygon', coordinates: [[[0, 0], [1, 1], [1, 0], [0, 1], [0, 0]].map(([x, y]) => [x / 100, y / 100])] };
  for (const extra of [{ name: ' ' }, { land: '' }, { land: 'swamp' }, { confirmed: false }, { confirmed: 'true' }, { geometry: null }, { geometry: bow }, { geometry: square(0, 0, 3) }, { requestId: 'x' }, { coopId: 'x' }]) {
    const s = server();
    await assert.rejects(addLand(answers(extra), ana.id, s.run(ana)), (e) => e.name === 'DomainError' || !!e.message);
    assert.deepEqual(s.log, [], JSON.stringify(extra));
  }
});

await test('MP5 asking again after any lost answer adds nothing twice', async () => {
  for (let stop = 0; stop <= 4; stop += 1) {
    const s = server(), input = answers();
    const run = s.run(ana);
    let left = stop;
    const flaky = { ...run, create: async (...a) => { const out = await run.create(...a); if (left-- === 0) throw new Error('lost'); return out; }, command: async (...a) => { const out = await run.command(...a); if (left-- === 0) throw new Error('lost'); return out; } };
    if (stop < 4) await assert.rejects(addLand(input, ana.id, flaky), /lost/);
    const first = await addLand(input, ana.id, run), second = await addLand(input, ana.id, run);
    assert.deepEqual(first, second);
    assert.deepEqual(s.log, ['create', 'create_project', 'record_parcel', 'save_boundary'], `lost after step ${stop}`);
  }
  assert.notEqual(await stepId('a', 'create'), await stepId('a', 'record_parcel'));
});

await test('MP4 land joins the shared project already there; a stranger adds nothing', async () => {
  const s = server();
  const { coopId } = await addLand(answers(), ana.id, s.run(ana));
  open(s, coopId); join(s, coopId, ben, 'Ben');
  await addLand(answers({ coopId, name: 'North lot', geometry: square(-72.796, 44.2) }), ben.id, s.run(ben));
  await addLand(answers({ coopId, name: 'Hay field', land: 'open', geometry: square(-72.79, 44.2) }), ben.id, s.run(ben));
  assert.deepEqual(s.db.get(coopId).state.projects.map((p) => p.name), [CORRIDOR_PROJECT.name, FIELDS_PROJECT.name]);
  const before = s.log.length;
  await assert.rejects(addLand(answers({ coopId }), cy.id, s.run(cy)), /membership/i);
  assert.equal(s.log.length, before);
});

await test('MP1 MP2 MP3 the map shows what memberView shows and no more', async () => {
  const s = server();
  const { coopId, landId } = await addLand(answers(), ana.id, s.run(ana));
  open(s, coopId); join(s, coopId, ben, 'Ben');
  const mine = await addLand(answers({ coopId, name: 'North lot', geometry: square(-72.796, 44.2) }), ben.id, s.run(ben));
  // the steward sees records to review; a member sees a count
  assert.deepEqual(s.map(ana).land.map((l) => l.who), ['mine', 'record']);
  let map = s.map(ben);
  assert.deepEqual(map.land.map((l) => [l.id, l.who]), [[mine.landId, 'mine']]);
  assert.equal(map.coops[0].hidden, 1);
  // the owner shows the outline: the ring and nothing about whose it is
  await s.run(ana).command(coopId, 'share_land_outline', { parcelId: landId, shared: true }, randomUUID(), s.db.get(coopId).version);
  map = s.map(ben);
  const shown = map.land.find((l) => l.who === 'shown');
  assert.equal(shown.name, ''); assert.equal(shown.squareMetres, null);
  assert.ok(!JSON.stringify(map).includes(landId) && !JSON.stringify(map).includes('ana'));
  assert.equal(map.coops[0].hidden, 0);
  // the slim read gives the same land as the whole record
  const { state } = s.db.get(coopId);
  const slim = landMap([{ state: Object.fromEntries(MAP_KEYS.map((k) => [k, state[k]])), version: 0 }], { userId: ben.id });
  assert.deepEqual(slim.land, map.land);
  // corridor: reviewed only
  const row = s.db.get(coopId), projectId = row.state.projects[0].id;
  const layer = (status, x) => ({ id: randomUUID(), projectId, status, submittedBy: 'ana', createdAt: NOW, layers: { retained: [{ type: 'Feature', properties: {}, geometry: square(x, 44.2, 0.001) }], coreAreas: [], cells: [], entrances: [], crossings: [] } });
  row.state.woodlandLayers = [layer('reviewed', -72.8), layer('submitted', -72.7)];
  map = s.map(ben);
  assert.equal(map.corridor.length, 1);
  assert.equal(map.corridor[0].rings[0][0][0], -72.8);
  assert.deepEqual(memberView(row.state, ben.id).state.parcels.map((p) => p.id), [mine.landId]);
  // someone waiting, and someone unknown, get nothing
  row.state = applyCommand(row.state, cy, { op: 'request_membership', payload: { name: 'Cy' } }, NOW + 900_000, randomUUID());
  assert.deepEqual(s.map(cy), { coops: [], land: [], more: 0, corridor: [] });
  assert.deepEqual(s.map({ id: 'nobody' }).land, []);

  // one answer all three clients are tested against
  const path = new URL('../ios/CoreTests/Fixtures/land-map.json', import.meta.url);
  const stable = JSON.parse(JSON.stringify(map).replaceAll(coopId, 'coop-1').replaceAll(mine.landId, 'land-1'));
  if (process.env.VERGE_WRITE_FIXTURE === '1') writeFileSync(path, `${JSON.stringify(stable, null, 1)}\n`);
  assert.deepEqual(stable, JSON.parse(readFileSync(path, 'utf8')));
});

await test('one file holds the map sources, and it names the hosts the page policy allows', async () => {
  const { PHOTO_SOURCE } = await import('../lib/land-overlay.mjs');
  const { DRAW_MIN_ZOOM } = await import('../lib/draw-land.mjs');
  const { MAP_HOSTS } = await import('../self-hosted/page-policy.mjs');
  const c = JSON.parse(readFileSync(new URL('../content/land-map.json', import.meta.url), 'utf8'));
  assert.deepEqual([c.photoTiles, c.photoCredit, c.photoZoom, c.drawZoom], [PHOTO_SOURCE.tiles, PHOTO_SOURCE.attribution, PHOTO_SOURCE.maxZoom, DRAW_MIN_ZOOM]);
  for (const url of [c.streetStyle, c.photoTiles]) assert.ok(MAP_HOSTS.some((host) => url.startsWith(`${host}/`)), url);
});

await test('MP7 own reviewed land says which sides the reviewed corridor runs on past, and nobody else is told', async () => {
  const s = server();
  const { coopId, landId } = await addLand(answers(), ana.id, s.run(ana));
  const row = s.db.get(coopId), parcel = row.state.parcels.find((p) => p.id === landId), ring = geometry.coordinates[0];
  const x = ring.map((p) => p[0]), y = ring.map((p) => p[1]), [w, e, n, m] = [Math.min(...x), Math.max(...x), Math.max(...y), (Math.min(...y) + Math.max(...y)) / 2];
  const strip = { type: 'Polygon', coordinates: [[[w, m], [e, m], [e, n + 0.02], [w, n + 0.02], [w, m]]] };
  row.state.woodlandLayers = [{ id: randomUUID(), projectId: parcel.projectId, status: 'reviewed', layers: { retained: [{ type: 'Feature', properties: {}, geometry: strip }], coreAreas: [] } }];
  assert.equal(s.map(ana).land[0].sides, undefined, 'not before a steward has reviewed the outline');
  parcel.status = 'reviewed'; parcel.boundaries.at(-1).status = 'reviewed';
  assert.match(s.map(ana).land[0].sides, /past the north side of your land/);
  assert.match(s.map(ana).land[0].sides, /structural connectivity only/);
  open(s, coopId); join(s, coopId, ben, 'Ben');
  assert.ok(s.map(ben).land.every((l) => l.sides === undefined));
});
