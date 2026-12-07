import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { createAuth } from '../self-hosted/auth.mjs';
import { createGateway } from '../self-hosted/server.mjs';
import { createPageCache, pageCacheFromEnv, PUBLIC_PAGES, PAGE_CACHE_DEFAULTS } from '../self-hosted/public-page-cache.mjs';

const html = (body, extra = {}) => ({ status: 200, headers: [['content-type', 'text/html; charset=utf-8'], ['cache-control', 'private, no-store'], ...Object.entries(extra)], body: Buffer.from(body), setsCookie: false });
const ask = (cache, over = {}) => cache.key({ method: 'GET', pathname: '/', search: '', headers: {}, signedIn: false, ...over });

await test('PC1 only a signed-out GET for a listed public page, asking for the page itself, has a key', () => {
  const cache = createPageCache();
  assert.equal(ask(cache), '/|en');
  for (const pathname of PUBLIC_PAGES) assert.ok(ask(cache, { pathname }), pathname);
  assert.equal(ask(cache, { signedIn: true }), null, 'a signed-in visitor is never cached');
  for (const method of ['POST', 'HEAD', 'PUT', 'DELETE']) assert.equal(ask(cache, { method }), null);
  assert.equal(ask(cache, { search: '?coop=abc' }), null, 'a query string goes to the renderer');
  for (const pathname of ['/workspace/', '/account', '/api/workspaces', '/join/abc', '/network', '/healthz', '/mcp'])
    assert.equal(ask(cache, { pathname }), null, pathname);
  for (const header of ['rsc', 'next-router-prefetch', 'next-url', 'x-vinext-rsc-render-mode'])
    assert.equal(ask(cache, { headers: { [header]: '1' } }), null, `a router fetch (${header}) is not the page`);
  assert.ok(!PUBLIC_PAGES.some((p) => /workspace|account|api|join/.test(p)));
});

await test('PC2 only a complete 200 HTML answer without a cookie is kept, within time, count and size', async () => {
  let clock = 1000;
  const cache = createPageCache({ ttlMs: 30_000, maxEntries: 2, maxBytes: 100, now: () => clock });
  let renders = 0;
  const render = (entry) => async () => { renders++; return entry; };
  /** @type {[string, ReturnType<typeof html>][]} */
  const refused = [
    ['an error page', { ...html('x'), status: 500 }],
    ['a redirect', { ...html('x'), status: 303 }],
    ['an answer that sets a cookie', { ...html('x'), setsCookie: true }],
    ['JSON', { ...html('x'), headers: [['content-type', 'application/json']] }],
    ['an empty body', html('')],
    ['a page over the size limit', html('y'.repeat(101))],
  ];
  for (const [name, entry] of refused) {
    renders = 0;
    await cache.answer(name, render(entry));
    await cache.answer(name, render(entry));
    assert.equal(renders, 2, name + ' is not kept');
  }
  renders = 0;
  await cache.answer('a', render(html('A')));
  assert.equal((await cache.answer('a', render(html('A2')))).from, 'cache');
  clock += 29_999;
  assert.equal((await cache.answer('a', render(html('A2')))).from, 'cache');
  clock += 2;
  const late = await cache.answer('a', render(html('A2')));
  assert.equal(late.from, 'render', 'after the time to live the page is rendered again');
  assert.equal(late.entry.body.toString(), 'A2');
  await cache.answer('b', render(html('B')));
  await cache.answer('c', render(html('C')));
  assert.equal(cache.stats().entries, 2, 'never more than the fixed number of pages');
  assert.deepEqual(PAGE_CACHE_DEFAULTS, { ttlMs: 30_000, maxEntries: 32, maxBytes: 2_000_000 });
});

await test('PC4 visitors arriving together wait for one render', async () => {
  const cache = createPageCache();
  let renders = 0, release;
  const gate = new Promise((resolve) => (release = resolve));
  const render = async () => { renders++; await gate; return html('once'); };
  const waiting = Array.from({ length: 50 }, () => cache.answer('/|en', render));
  release();
  const answers = await Promise.all(waiting);
  assert.equal(renders, 1);
  assert.ok(answers.every((a) => a.entry.body.toString() === 'once'));
  assert.equal(answers.filter((a) => a.from === 'render').length, 1);
  assert.equal(answers.filter((a) => a.from === 'shared').length, 49);
  assert.equal((await cache.answer('/|en', render)).from, 'cache');
});

await test('PC5 a page is kept once per language', () => {
  const cache = createPageCache();
  assert.equal(ask(cache, { headers: { 'accept-language': 'hi-IN,hi;q=0.9,en;q=0.8' } }), '/|hi');
  assert.equal(ask(cache, { headers: { 'accept-language': 'fr-FR,fr;q=0.9' } }), '/|en');
  assert.equal(ask(cache, { headers: { 'accept-language': 'en-GB' } }), '/|en');
});

await test('PC6 it can be switched off, and a failed render is passed on and never kept', async () => {
  assert.equal(ask(pageCacheFromEnv({ VERGE_PAGE_CACHE: '0' })), null);
  assert.equal(ask(pageCacheFromEnv({})), '/|en');
  const cache = createPageCache();
  await assert.rejects(cache.answer('k', async () => { throw new Error('renderer down'); }), /renderer down/);
  assert.equal(cache.stats().entries, 0);
  assert.equal((await cache.answer('k', async () => html('back'))).from, 'render', 'the next visitor gets a fresh render');
});

// Through the real gateway, with a renderer that counts what reaches it.
const origin = 'https://vergecommon.test';
const listen = (server) => new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));
const request = (port, path, headers = {}, method = 'GET') =>
  new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path, method, headers: { host: 'vergecommon.test', ...headers } }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString() }));
    });
    req.on('error', reject);
    req.end();
  });

await test('PC1 and PC3 through the gateway: signed-out pages are served unchanged from the cache, signed-in never', async (t) => {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys=ON');
  const auth = createAuth(db, Date.now);
  const alice = await auth.register({ username: 'alice', displayName: 'Alice', password: 'A careful gateway password 123!' });
  const seen = [];
  const upstream = http.createServer((req, res) => {
    seen.push({ url: req.url, user: req.headers['oai-authenticated-user-id'] ?? null, agent: req.headers['user-agent'] ?? null, cookie: req.headers.cookie ?? null, language: req.headers['accept-language'] ?? null });
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'private, no-store', 'x-from-renderer': 'yes' });
    res.end('<html>page ' + req.url + ' render ' + seen.length + ' for ' + String(req.headers['oai-authenticated-user-id'] ?? 'nobody') + '</html>');
  });
  const upstreamPort = await listen(upstream);
  const { server } = createGateway({ origin, upstreamPort, auth });
  const port = await listen(server);
  t.after(() => { server.close(); upstream.close(); db.close(); });

  const first = await request(port, '/', { 'user-agent': 'Visitor One', 'accept-language': 'fr' });
  const second = await request(port, '/', { 'user-agent': 'Visitor Two' });
  assert.equal(first.headers['x-vergecommon-page'], 'render');
  assert.equal(second.headers['x-vergecommon-page'], 'cache');
  assert.equal(second.body, first.body, 'the same bytes');
  assert.equal(second.status, 200);
  assert.equal(second.headers['content-type'], 'text/html; charset=utf-8');
  assert.equal(second.headers['cache-control'], 'private, no-store', 'browsers are told what they were told before');
  assert.equal(second.headers['x-from-renderer'], 'yes');
  assert.equal(second.headers['x-frame-options'], 'DENY');
  assert.equal(seen.length, 1, 'one render for two visitors');
  assert.deepEqual({ user: seen[0].user, cookie: seen[0].cookie, language: seen[0].language }, { user: null, cookie: null, language: 'en' }, 'the shared render carries nothing of the first visitor');
  assert.notEqual(seen[0].agent, 'Visitor One');

  // A signed-in member always reaches the renderer and never gets or leaves a cached page.
  const mine = await request(port, '/', { cookie: 'vc_session=' + String(alice.session) });
  assert.equal(mine.headers['x-vergecommon-page'], undefined);
  assert.match(mine.body, /for (?!nobody)\S+<\/html>$/);
  assert.ok(seen.at(-1).user, 'the renderer saw the member');
  const after = await request(port, '/');
  assert.equal(after.body, first.body, 'the member’s page was not put in the cache');
  // Other requests go straight through.
  const before = seen.length;
  await request(port, '/?utm=x');
  await request(port, '/', { rsc: '1' });
  await request(port, '/workspace/');
  assert.equal(seen.length, before + 3);
});
