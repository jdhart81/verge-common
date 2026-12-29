import assert from 'node:assert/strict';
import { mkdtemp, readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { keptAnswers } from '../self-hosted/kept-answers.mjs';
import { askPublic } from '../self-hosted/valley-maker.mjs';
import { squares } from '../lib/valley-maker.mjs';

const reply = (value) => ({ ok: true, arrayBuffer: async () => new TextEncoder().encode(value).buffer });
await test('KA1, KA2 a second try asks only for what is missing, and a bad answer is never kept', async () => {
  const folder = join(await mkdtemp(join(tmpdir(), 'kept-')), 'answers'), kept = keptAnswers(folder); let asked = 0;
  const fetchImpl = async () => { asked++; return reply(asked === 1 ? '{"error":{"code":500}}' : '{"features":[1]}'); };
  const url = 'https://example.org/map?box=1';
  assert.deepEqual(await askPublic(url, { fetchImpl, kept }), { features: [1] }); assert.equal(asked, 2);
  assert.deepEqual(await askPublic(url, { fetchImpl, kept }), { features: [1] }); assert.equal(asked, 2);
  const names = await readdir(folder); assert.equal(names.length, 1); assert.match(names[0], /^[0-9a-f]{64}\.answer$/);
});
await test('KA2, KA3 old answers are asked for again and cleared, and a folder that fails stops nothing', async () => {
  const folder = join(await mkdtemp(join(tmpdir(), 'kept-')), 'answers'); let time = Date.now();
  const kept = keptAnswers(folder, { now: () => time });
  await kept.put('u', new Uint8Array([1])); assert.deepEqual([...(await kept.get('u'))], [1]);
  time += 4 * 86_400_000; assert.equal(await kept.get('u'), null); await kept.tidy(); assert.deepEqual(await readdir(folder), []);
  const file = join(await mkdtemp(join(tmpdir(), 'kept-')), 'not-a-folder'); await writeFile(file, 'x');
  const broken = keptAnswers(file); await broken.put('u', new Uint8Array([1])); assert.equal(await broken.get('u'), null); await broken.tidy();
});
await test('LM6 the squares cover the whole box with no gap', () => {
  const box = [-114.318, 48.044, -113.924, 48.506], all = squares(box);
  assert.equal(all.length, 9);
  assert.deepEqual([Math.min(...all.map((b) => b[0])), Math.min(...all.map((b) => b[1])), Math.max(...all.map((b) => b[2])), Math.max(...all.map((b) => b[3]))], box);
  for (const b of all) if (b[2] < box[2]) assert.ok(all.some((c) => c[0] === b[2] && c[1] === b[1]));
});
