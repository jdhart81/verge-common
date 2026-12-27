// A corridor map handed over by the tool that opened /woodland/ (FA1 to FA5, WF1 to WF3).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { listenForFile, readArrival } from '../lib/file-arrival.mjs';
import { WAIT_MS, dropWaiting, keepWaiting, onWaitingChange, waitingFile } from '../lib/waiting-file.mjs';

const file = (over = {}) => ({ land_file: 'file', version: 1, name: 'north-woods.json', text: '{"dfm_package":"1.0"}', ...over });
function memory() {
  const held = new Map();
  return { held, getItem: (k) => held.get(k) ?? null, setItem: (k, v) => held.set(k, v), removeItem: (k) => held.delete(k) };
}
const source = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

await test('FA2, FA4, FA5 only the opener or the page itself can hand over a file, of one shape', () => {
  const heard = [], posted = [], got = [];
  const opener = { postMessage: (...m) => posted.push(m) };
  const win = {
    opener, location: { origin: 'https://vergecommon.com' }, Event: class {}, dispatchEvent() {},
    document: { documentElement: { setAttribute() {}, removeAttribute() {} } },
    addEventListener: (_, f) => heard.push(f), removeEventListener: () => heard.pop(),
  };
  const stop = listenForFile({ maxBytes: 100, onFile: (f) => got.push(f), win });
  const send = (from, origin, data) => heard.forEach((f) => f({ source: from, origin, data }));
  send({}, 'https://elsewhere.example', file());
  send(win, 'https://elsewhere.example', file());
  send(opener, 'https://field.example', { land_file: 'file', version: 9 });
  assert.equal(got.length, 0);
  send(opener, 'https://field.example', file());
  send(win, 'https://vergecommon.com', file());
  assert.deepEqual(got.map((f) => f.from), ['field.example', 'the app you are using']);
  assert.deepEqual(posted, [[{ land_file: 'ready', version: 1 }, '*'], [{ land_file: 'received', version: 1 }, 'https://field.example']]);
  assert.match(readArrival(file({ text: 'x'.repeat(101) }), 100).problem, /not taken/);
  stop();
  assert.equal(heard.length, 0);
});

await test('WF1, WF2 a file waits in this tab for an hour at most, and goes when used, turned down or damaged', () => {
  const store = memory();
  let told = 0;
  const stop = onWaitingChange(() => (told += 1));
  assert.equal(waitingFile(store), null);
  assert.equal(keepWaiting({ name: 'a.json', text: '{}', from: 'field.example' }, store, 1000), true);
  assert.deepEqual(waitingFile(store, 1000 + WAIT_MS - 1), { name: 'a.json', text: '{}', from: 'field.example' });
  assert.equal(waitingFile(store, 1000 + WAIT_MS), null);
  assert.equal(store.held.size, 0);
  keepWaiting({ name: 'a.json', text: '{}', from: 'x' }, store);
  dropWaiting(store);
  assert.equal(store.held.size, 0);
  store.setItem('vergecommon-waiting-file', '{broken');
  assert.equal(waitingFile(store), null);
  assert.equal(store.held.size, 0);
  assert.equal(told, 3);
  stop();
  const full = { setItem() { throw new Error('full'); }, getItem() { throw new Error('no'); }, removeItem() { throw new Error('no'); } };
  assert.equal(keepWaiting({ name: 'a', text: '{}', from: 'x' }, full), false);
  assert.equal(waitingFile(full), null);
  dropWaiting(full);
});

await test('FA1, FA3, WF3 nothing sends or opens a file by itself, and one reader takes every file', async () => {
  for (const path of ['lib/file-arrival.mjs', 'lib/waiting-file.mjs', 'components/file-arrival.tsx', 'hooks/use-waiting-file.ts'])
    assert.doesNotMatch((await source(path)).replace(/^\s*\/\/.*$/gm, ''), /\bfetch\s*\(|sendBeacon|localStorage|indexedDB|document\.cookie|history\.|location\.(hash|search|href)/, path);
  assert.match(await source('app/woodland/page.tsx'), /<FileArrival \/>/);
  const editor = await source('components/woodland-map-editor.tsx');
  assert.equal(editor.match(/importDraft\(/g).length, 1, 'a chosen file and one that arrived share a reader');
  assert.match(editor, /Use this file/);
});
