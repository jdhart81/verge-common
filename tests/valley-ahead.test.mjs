import assert from 'node:assert/strict';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { createValleyAhead } from '../self-hosted/valley-ahead.mjs';

function setUp(states = {}) {
  const db = new DatabaseSync(':memory:'), asked = []; let time = 1e6;
  db.exec('CREATE TABLE workspaces (id TEXT, region TEXT, visibility TEXT, state_json TEXT, updated_at INTEGER)');
  const add = (region, { visibility = 'private', state = {}, at = 1 } = {}) => db.prepare('INSERT INTO workspaces VALUES (?,?,?,?,?)').run(crypto.randomUUID(), region, visibility, JSON.stringify(state), at);
  const drawings = { look: async (place, { start }) => { assert.equal(start, true); asked.push(place.join()); return { state: states[place.join()] ?? 'ready' }; } };
  const ahead = createValleyAhead({ db, drawings, plans: { get: async (slug) => (slug === 'known' ? {} : null) }, now: () => time });
  return { db, add, asked, ahead, wait: (ms) => { time += ms; } };
}
await test('AV1, AV3 a co-op that names its town has its valley drawn, old or new, and nothing is written', async () => {
  const s = setUp();
  s.add('Elmore, Vermont'); s.add('Elmore, Vermont'); s.add('Somewhere'); s.add('Anywhere', { state: { livingValley: { place: [-73, 44] } } });
  const before = JSON.stringify(s.db.prepare('SELECT * FROM workspaces').all());
  assert.equal(await s.ahead.tick(), 0);
  assert.equal(s.asked.length, 2);
  assert.equal(JSON.stringify(s.db.prepare('SELECT * FROM workspaces').all()), before);
  s.add('Columbia Falls and Teakettle Mountain, Montana', { at: 5 });
  await s.ahead.tick();
  assert.equal(s.asked.at(-1), '-114.18,48.37');
});
await test('AV2 not for an archived co-op or one with a reviewed plan here', async () => {
  const s = setUp();
  s.add('Elmore, Vermont', { visibility: 'archived' });
  s.add('Elmore, Vermont', { state: { design: { kind: 'public', url: 'https://dendriticforest.com/designs/known/' } } });
  await s.ahead.tick();
  assert.deepEqual(s.asked, []);
});
await test('AV4 quiet maps are asked again later, and a drawing under way is watched', async () => {
  const s = setUp({ '-114.18,48.37': 'failed' });
  s.add('Columbia Falls, Montana');
  assert.equal(await s.ahead.tick(), 1); await s.ahead.tick();
  assert.equal(s.asked.length, 1);
  s.wait(5 * 60_000); await s.ahead.tick();
  assert.equal(s.asked.length, 2);
  s.wait(5 * 60_000); await s.ahead.tick();
  assert.equal(s.asked.length, 2, 'twice as long the second time');
});
