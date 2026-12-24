// MCP 2026-07-28 on the hosted endpoint (mcp/modern.mjs MP1-MP5). Synthetic requests only.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createHttpHandler } from '../mcp/http.mjs';
import { headersMatch, isModernRequest } from '../mcp/modern.mjs';

const V = '2026-07-28';
const KEY = 'io.modelcontextprotocol/';
const META = {
  [`${KEY}protocolVersion`]: V,
  [`${KEY}clientInfo`]: { name: 'modern-test', version: '1' },
  [`${KEY}clientCapabilities`]: {},
};

async function hosted(t) {
  const handle = createHttpHandler({
    origin: 'https://vergecommon.com',
    authenticate: async (req) =>
      req.headers.authorization === 'Bearer agent-token'
        ? { id: 'alice', kind: 'token', scopes: ['mcp:read'] }
        : null,
    listWorkspaces: async () => ({ workspaces: [] }),
    readWorkspace: async (principal, id) => ({ id, version: 1 }),
    fetcher: async () => {
      throw new Error('upstream unavailable');
    },
    allowAnonymous: true,
    limitAnonymous: () => true,
  });
  const server = http.createServer(handle);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const url = `http://127.0.0.1:${server.address().port}/mcp`;
  const post = async (body, headers = {}) => {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        ...headers,
      },
      body: JSON.stringify(body),
    });
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : undefined, headers: res.headers };
  };
  const modern = (method, params = {}, headers = {}) =>
    post(
      { jsonrpc: '2.0', id: 'q-1', method, params: { ...params, _meta: META } },
      {
        'mcp-protocol-version': V,
        'mcp-method': method,
        ...(params.name ? { 'mcp-name': params.name } : {}),
        ...headers,
      },
    );
  return { post, modern };
}

await test('MP3 discover, lists and calls carry the modern result fields', async (t) => {
  const h = await hosted(t);
  const discover = await h.modern('server/discover');
  assert.equal(discover.status, 200);
  assert.equal(discover.headers.get('mcp-protocol-version'), V);
  assert.equal(discover.body.id, 'q-1');
  assert.equal(discover.body.result.supportedVersions[0], V);
  assert.equal(discover.body.result.cacheScope, 'public');
  for (const [method, key] of [
    ['tools/list', 'tools'],
    ['resources/list', 'resources'],
    ['resources/templates/list', 'resourceTemplates'],
    ['prompts/list', 'prompts'],
  ]) {
    const { status, body } = await h.modern(method);
    assert.equal(status, 200, method);
    assert.ok(Array.isArray(body.result[key]), method);
    assert.equal(body.result.resultType, 'complete');
    assert.equal(body.result.ttlMs, 0);
    assert.equal(body.result.cacheScope, 'private');
    assert.equal(body.result._meta[`${KEY}serverInfo`].name, 'vergecommon');
  }
  const call = await h.modern('tools/call', { name: 'example_pooling_draft', arguments: {} });
  assert.equal(call.status, 200);
  assert.equal(call.body.result.resultType, 'complete');
  assert.ok(call.body.result.structuredContent);
  assert.equal(call.body.result.ttlMs, undefined);
});

await test('MP2 same tools and access as the older protocol; token, Origin and session rules hold', async (t) => {
  const h = await hosted(t);
  for (const auth of [{}, { authorization: 'Bearer agent-token' }]) {
    const legacy = await h.post({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, auth);
    const modern = await h.modern('tools/list', {}, auth);
    const strip = ({ execution: _e, ...tool }) => tool;
    assert.deepEqual(modern.body.result.tools, legacy.body.result.tools.map(strip));
    assert.ok(modern.body.result.tools.every((tool) => tool.execution === undefined));
  }
  assert.equal((await h.modern('tools/list', {}, { authorization: 'Bearer wrong' })).status, 401);
  assert.equal((await h.modern('tools/list', {}, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await h.modern('tools/list', {}, { 'mcp-session-id': 'a' })).status, 400);
  // An anonymous caller cannot reach a private tool by the new envelope.
  const names = (await h.modern('tools/list')).body.result.tools.map((x) => x.name);
  const all = (await h.modern('tools/list', {}, { authorization: 'Bearer agent-token' })).body.result.tools;
  const hidden = all.find((x) => !names.includes(x.name));
  assert.ok(hidden, 'a token sees more tools');
  const denied = await h.modern('tools/call', { name: hidden.name, arguments: {} });
  assert.ok(denied.body.error || denied.body.result.isError);
});

await test('MP4 missing or mismatched headers are 400 -32020', async (t) => {
  const h = await hosted(t);
  const cases = [
    { 'mcp-method': 'tools/call' },
    { 'mcp-method': '' },
    { 'mcp-protocol-version': '2025-11-25' },
  ];
  for (const headers of cases) {
    const r = await h.modern('tools/list', {}, headers);
    assert.equal(r.status, 400, JSON.stringify(headers));
    assert.equal(r.body.error.code, -32020);
  }
  const name = await h.modern('tools/call', { name: 'example_pooling_draft' }, { 'mcp-name': 'other' });
  assert.equal(name.body.error.code, -32020);
  const encoded = `=?base64?${Buffer.from('example_pooling_draft').toString('base64')}?=`;
  const ok = await h.modern('tools/call', { name: 'example_pooling_draft', arguments: {} }, { 'mcp-name': encoded });
  assert.equal(ok.status, 200);
  assert.equal(headersMatch({}, { method: 'tools/list' }), false);
});

await test('MP5 unknown and removed methods are 404 -32601 and never echoed', async (t) => {
  const h = await hosted(t);
  for (const method of ['initialize', 'ping', 'subscriptions/listen', 'madeUp/xk29']) {
    const r = await h.modern(method);
    assert.equal(r.status, 404, method);
    assert.equal(r.body.error.code, -32601);
    assert.ok(!JSON.stringify(r.body).includes('xk29'));
  }
});

await test('MP1 anything without the full envelope takes the older path unchanged', async (t) => {
  assert.equal(isModernRequest({ params: { _meta: META } }), true);
  for (const params of [undefined, {}, { _meta: null }, { _meta: { [`${KEY}protocolVersion`]: V } }, { _meta: { ...META, [`${KEY}protocolVersion`]: '2025-11-25' } }])
    assert.equal(isModernRequest({ params }), false);
  const h = await hosted(t);
  const r = await h.post({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, { 'mcp-protocol-version': V });
  assert.equal(r.status, 200);
  assert.equal(r.body.result.resultType, undefined);
});
