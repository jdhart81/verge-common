import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { gzipSync } from 'node:zlib';
import { planFrame, planHolds, planRings } from '../lib/valley-plan.mjs';
import { createValleyDrawing } from '../self-hosted/valley-drawing.mjs';
import { planStore } from '../self-hosted/valley-plans.mjs';
import { exampleValley } from './helpers/example-valley.mjs';

const { reviewed: _reviewed, ...shape } = exampleValley();
const made = (code, more = {}) => ({ ...shape, slug: `living-${code}`, living: true, of: { hectares: 100, lines: 5 }, ...more });
const [W, S, E, N] = shape.box, home = [(W + E) / 2, (S + N) / 2];
const never = () => { throw new Error('asked'); };
async function server(files, index) {
  const at = await mkdtemp(join(tmpdir(), 'ready-'));
  await mkdir(join(at, 'ready'));
  for (const [code, body] of files) await writeFile(join(at, 'ready', `living-${code}.json.gz`), typeof body === 'string' ? body : gzipSync(JSON.stringify(body)));
  await writeFile(join(at, 'ready', 'index.json'), typeof index === 'string' ? index : JSON.stringify(index));
  return at;
}
const settle = async (d, place) => { for (let i = 0; i < 200; i++) { const x = await d.look(place); if (x.state !== 'drawing') return x; await new Promise((r) => { setTimeout(r, 5); }); } throw new Error('never settled'); };

await test('the example holds its own middle', () => assert.equal(planHolds(made('0499999999'), home), true, JSON.stringify(planRings(shape.shed, planFrame(shape.box))[0].length)));
await test('RL3 a place inside a ready landscape is answered at once, and nothing is asked or counted', async () => {
  const at = await server([['0499999999', made('0499999999')]], [['0499999999', W, S, E, N]]);
  const d = createValleyDrawing({ root: at, draw: never, daily: 0, room: async () => false });
  assert.deepEqual(await d.look(home), { state: 'waiting' }, 'looking alone starts nothing');
  assert.deepEqual(await d.look(home, { start: true }), { state: 'ready', slug: 'living-0499999999' });
  assert.equal((await planStore(at).get('living-0499999999')).living, true);
  assert.deepEqual(await createValleyDrawing({ root: at, draw: never }).look(home), { state: 'ready', slug: 'living-0499999999' }, 'kept across a restart');
  assert.ok((await readdir(at)).every((n) => !n.endsWith('.tmp')));
});
await test('RL4 a plan the server already has stays as it is', async () => {
  const at = await server([['0499999999', made('0499999999', { version: 'ready' })]], [['0499999999', W, S, E, N]]);
  await writeFile(join(at, 'living-0499999999.json'), JSON.stringify(made('0499999999', { version: 'older' })));
  assert.equal((await createValleyDrawing({ root: at, draw: never }).look(home, { start: true })).state, 'ready');
  assert.equal(JSON.parse(await readFile(join(at, 'living-0499999999.json'), 'utf8')).version, 'older');
});
await test('RL2, RL5 outside them, with none, or with a broken one, a place is drawn as before', async () => {
  const other = made('0488888888'), draw = async () => other, want = { state: 'ready', slug: other.slug };
  const cases = [
    await server([['0499999999', made('0499999999')]], [['0499999999', W + 9, S, E + 9, N]]),
    await server([['0499999999', 'not a file']], [['0499999999', W, S, E, N]]),
    await server([['0499999999', made('0477777777')]], [['0499999999', W, S, E, N]]),
    await server([], [['0499999999', W, S, E, N], ['../../x', W, S, E, N], 'no', ['0499999998', null, S, E, N]]),
    await server([], '{'),
    await mkdtemp(join(tmpdir(), 'ready-')),
  ];
  for (const at of cases) { const d = createValleyDrawing({ root: at, draw }); await d.look(home, { start: true }); assert.deepEqual(await settle(d, home), want); }
});
await test('RL3 a place whose drawing failed while the maps were quiet is answered once it is ready', async () => {
  const at = await mkdtemp(join(tmpdir(), 'ready-')); let now = 0;
  const { readyLandscapes } = await import('../self-hosted/ready-landscapes.mjs');
  const d = createValleyDrawing({ root: at, draw: async () => { throw Object.assign(new Error('quiet'), { status: 503 }); }, ready: readyLandscapes(at, { now: () => now }) });
  await d.look(home, { start: true }); assert.equal((await settle(d, home)).state, 'failed');
  await mkdir(join(at, 'ready')); await writeFile(join(at, 'ready', 'living-0499999999.json.gz'), gzipSync(JSON.stringify(made('0499999999')))); await writeFile(join(at, 'ready', 'index.json'), JSON.stringify([['0499999999', W, S, E, N]]));
  now = 61_000;
  assert.deepEqual(await d.look(home, { start: true }), { state: 'ready', slug: 'living-0499999999' });
});
