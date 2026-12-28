// The valley page inside the phone apps (lib/app-bridge.mjs, AB1 and AB2).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { APP_PATHS, ask, insideApp, tellApp } from '../lib/app-bridge.mjs';

await test('AB2 in a browser the page makes its own requests', async () => {
  globalThis.window = {};
  const calls = [];
  globalThis.fetch = async (path, init) => { calls.push([path, init.method, init.body]); return { status: 200, json: async () => ({ ok: true }) }; };
  assert.equal(insideApp(), false);
  assert.equal(tellApp('invite'), false);
  assert.deepEqual(await ask('/api/valley/part', { method: 'POST', body: { a: 1 } }), { status: 200, value: { ok: true } });
  assert.deepEqual(calls, [['/api/valley/part', 'POST', '{"a":1}']]);
});
await test('AB1 inside either app it asks the app, and matches answers to questions', async () => {
  for (const make of [(got) => ({ webkit: { messageHandlers: { verge: { postMessage: (t) => got.push(JSON.parse(t)) } } } }), (got) => ({ VergeApp: { ask: (t) => got.push(JSON.parse(t)) } })]) {
    const got = [];
    globalThis.window = make(got);
    globalThis.fetch = () => assert.fail('the page must not ask by itself');
    assert.equal(insideApp(), true);
    const one = ask('/api/valley?coop=1'), two = ask('/api/valley/part', { method: 'POST', body: { picks: [1] } });
    assert.deepEqual(got.map(({ id: _id, ...m }) => m), [{ action: 'ask', path: '/api/valley?coop=1', method: 'GET', body: null }, { action: 'ask', path: '/api/valley/part', method: 'POST', body: '{"picks":[1]}' }]);
    window.vergeReply(got[1].id, 200, { two: true }); window.vergeReply(got[0].id, 404, null);
    assert.deepEqual(await one, { status: 404, value: {} });
    assert.deepEqual(await two, { status: 200, value: { two: true } });
    tellApp('invite');
    assert.deepEqual(got.at(-1), { action: 'invite' });
  }
});
await test('AB1 both apps allow exactly these addresses', async () => {
  assert.deepEqual(APP_PATHS, ['/api/valley', '/api/valley/part', '/guide/valley']);
  for (const file of ['../ios/VergeCommon/ValleyBridge.swift', '../android/app/src/main/java/org/vergecommon/app/core/ValleyBridge.kt']) {
    const code = await readFile(new URL(file, import.meta.url), 'utf8');
    assert.deepEqual([...new Set(code.match(/"\/(?:api|guide)\/valley[a-z/]*"/g))].sort(), APP_PATHS.map((p) => `"${p}"`).sort(), file);
  }
});
