import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { BUSY, createValleyDrawing } from '../self-hosted/valley-drawing.mjs';
import { planStore } from '../self-hosted/valley-plans.mjs';
import { exampleValley } from './helpers/example-valley.mjs';

const { reviewed: _reviewed, ...shape } = exampleValley(), living = { ...shape, slug: 'living-0499999999', living: true, of: { hectares: 100, lines: 5 } };
const settle = async (d, place) => { for (let i = 0; i < 200; i++) { const x = await d.look(place); if (x.state !== 'drawing') return x; await new Promise((r) => { setTimeout(r, 5); }); } throw new Error('never settled'); };
const root = () => mkdtemp(join(tmpdir(), 'valley-'));

await test('VD1, VD2, VD4 one at a time, drawn once, kept across a restart', async () => {
  const at = await root(); let busy = 0, most = 0, drawn = 0;
  const draw = async () => { busy++; most = Math.max(most, busy); drawn++; await new Promise((r) => { setTimeout(r, 10); }); busy--; return living; };
  const d = createValleyDrawing({ root: at, draw });
  assert.deepEqual(await d.look([-91, 42]), { state: 'waiting' });
  assert.equal(drawn, 0, 'looking alone starts nothing');
  for (const place of [[-91, 42], [-93, 44], [-91, 42]]) assert.deepEqual(await d.look(place, { start: true }), { state: 'drawing' });
  assert.deepEqual(await settle(d, [-91, 42]), { state: 'ready', slug: living.slug }); await settle(d, [-93, 44]);
  assert.equal(most, 1); assert.equal(drawn, 2);
  const later = createValleyDrawing({ root: at, draw: () => { throw new Error('again'); } });
  assert.deepEqual(await later.look([-91, 42], { start: true }), { state: 'ready', slug: living.slug });
  assert.equal((await planStore(at).get(living.slug)).living, true);
  assert.ok((await readdir(at)).every((name) => !name.endsWith('.tmp')));
});
await test('VD3 a failure says why; quiet maps may be asked again, an impossible place may not', async () => {
  const at = await root(); let now = 1000, fail = Object.assign(new Error('The public maps did not answer.'), { status: 503 });
  const d = createValleyDrawing({ root: at, draw: async () => { throw fail; }, now: () => now, rest: 50 });
  await d.look([-91, 42], { start: true });
  assert.deepEqual(await settle(d, [-91, 42]), { state: 'failed', why: fail.message, again: true });
  assert.equal((await d.look([-91, 42], { start: true })).state, 'failed');
  now += 60; fail = Object.assign(new Error('That valley is too large to draw.'), { status: 409 });
  assert.equal((await d.look([-91, 42], { start: true })).state, 'drawing');
  await settle(d, [-91, 42]); now += 1e9;
  assert.equal((await d.look([-91, 42], { start: true })).why, fail.message);
});
await test('VD1, VD4 a full line and a plan that is not living are refused', async () => {
  const at = await root();
  const slow = createValleyDrawing({ root: at, draw: () => new Promise(() => {}), waiting: 1 });
  await slow.look([-91, 41], { start: true }); await slow.look([-92, 42], { start: true });
  assert.deepEqual(await slow.look([-93, 43], { start: true }), { state: 'failed', why: BUSY, again: true });
  const bad = createValleyDrawing({ root: at, draw: async () => exampleValley() }), log = console.error; console.error = () => {};
  await bad.look([-95, 45], { start: true });
  assert.equal((await settle(bad, [-95, 45])).state, 'failed'); console.error = log;
  assert.equal((await readdir(at)).some((n) => n === `${exampleValley().slug}.json`), false);
  assert.doesNotMatch(await readFile(join(at, 'places.json'), 'utf8'), /not a living/);
});
await test('VD5 only so many places a day are drawn because people asked, and none on a short disk', async () => {
  const at = await root(); let now = 1000, free = true;
  const d = createValleyDrawing({ root: at, draw: async () => living, now: () => now, daily: 2, room: async () => free });
  for (const place of [[-91, 41], [-92, 42]]) { await d.look(place, { start: true }); await settle(d, place); }
  assert.deepEqual(await d.look([-93, 43], { start: true }), { state: 'failed', why: BUSY, again: true });
  assert.deepEqual(await d.look([-94, 44], { start: true, ahead: true }), { state: 'drawing' }, 'a co-op or the host is not held up');
  now += 86_400_001; free = false;
  assert.equal((await d.look([-93, 43], { start: true })).state, 'failed');
  free = true;
  assert.equal((await d.look([-93, 43], { start: true })).state, 'drawing'); await settle(d, [-93, 43]);
});
