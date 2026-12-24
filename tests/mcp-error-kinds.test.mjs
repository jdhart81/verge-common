// Hosted MCP: JSON-only clients, empty resources and prompts, error kinds and method detail.
// Synthetic requests only.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { SUPPORTED_PROTOCOL_VERSIONS } from '@modelcontextprotocol/sdk/types.js';
import { completeAccept, createHttpHandler, errorKind } from '../mcp/http.mjs';
import { DISCOVER_INSTRUCTIONS, createServer, serverDiscovery } from '../mcp/server.mjs';
import { DETAIL_METHODS, ERROR_KINDS, STATS_FILE, createMcpStats, mcpStatsFromEnv } from '../mcp/stats.mjs';
import { createAuth } from '../self-hosted/auth.mjs';
import { createGateway } from '../self-hosted/server.mjs';

const listen = async (server) => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return server.address().port;
};
const closeServer = (server) =>
  new Promise((resolve) => {
    server.closeAllConnections();
    server.close(resolve);
  });
const until = async (check) => {
  for (let i = 0; i < 400; i += 1) {
    if (check()) return;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  assert.fail('condition not reached');
};
const INIT = { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'kinds-test', version: '1' } };

/** A raw HTTP request, so a request can carry no Accept header at all. */
const raw = (port, { method = 'POST', headers = {}, body } = {}) =>
  new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: '/mcp', method, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.once('end', () => resolve({ status: res.statusCode, headers: res.headers, text: Buffer.concat(chunks).toString() }));
    });
    req.once('error', reject);
    req.end(body);
  });

async function hosted(t, options = {}) {
  const stats = createMcpStats({ now: () => Date.parse('2026-12-11T12:00:00Z') });
  const handle = createHttpHandler({
    origin: 'https://vergecommon.com',
    authenticate: async (req) =>
      req.headers.authorization === 'Bearer agent-token' ? { id: 'alice', kind: 'token', scopes: ['mcp:read'] } : null,
    listWorkspaces: async () => ({ workspaces: [] }),
    readWorkspace: async (principal, id) => ({ id, version: 1 }),
    fetcher: async () => {
      throw new Error('upstream unavailable');
    },
    allowAnonymous: true,
    limitAnonymous: async (req) => {
      if (req.headers['x-test-limit'] === 'throw') throw new Error('limiter broke');
      return req.headers['x-test-limit'] !== 'over';
    },
    stats,
    statsClient: () => 'test-client',
    ...options,
  });
  const server = http.createServer(handle);
  const port = await listen(server);
  t.after(() => closeServer(server));
  let id = 0;
  const send = (method, params, headers = {}, extra = {}) =>
    raw(port, {
      headers: { accept: 'application/json, text/event-stream', 'content-type': 'application/json', ...headers },
      body: JSON.stringify({ jsonrpc: '2.0', id: (id += 1), method, ...(params ? { params } : {}) }),
      ...extra,
    });
  const day = () => stats.snapshot().days[0];
  return { port, send, stats, day };
}

await test('1 a JSON-only client, or one that sends no Accept, can initialize; text/html still gets 406', async (t) => {
  const h = await hosted(t);
  for (const accept of ['application/json', '*/*', 'application/json; charset=utf-8', undefined]) {
    const headers = { 'content-type': 'application/json' };
    if (accept !== undefined) headers.accept = accept;
    const r = await raw(h.port, { headers, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: INIT }) });
    assert.equal(r.status, 200, String(accept));
    assert.equal(JSON.parse(r.text).result.serverInfo.name, 'vergecommon');
  }
  const html = await h.send('initialize', INIT, { accept: 'text/html' });
  assert.equal(html.status, 406);
  // the helper changes only the cases it names, in both header views the SDK may read
  const req = (accept) => ({ headers: accept === undefined ? {} : { accept }, rawHeaders: accept === undefined ? ['Host', 'x'] : ['Host', 'x', 'Accept', accept] });
  const r1 = req('application/json');
  assert.equal(completeAccept(r1), true);
  assert.equal(r1.headers.accept, 'application/json, text/event-stream');
  assert.deepEqual(r1.rawHeaders, ['Host', 'x', 'Accept', 'application/json, text/event-stream']);
  const r2 = req('text/html');
  assert.equal(completeAccept(r2), false);
  assert.equal(r2.headers.accept, 'text/html');
  const r3 = req('application/json, text/event-stream');
  assert.equal(completeAccept(r3), false);
});

await test('2 public and token servers declare resources and prompts and list none', async (t) => {
  for (const privateAccess of [undefined, { principal: { id: 'alice', scopes: ['mcp:read'] }, readWorkspace: async () => ({}), listWorkspaces: async () => ({ workspaces: [] }) }]) {
    const server = createServer({ hostedPublic: !privateAccess, privateAccess });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await server.connect(a);
    const client = new Client({ name: 'kinds-test', version: '1' });
    await client.connect(b);
    t.after(() => client.close());
    const caps = client.getServerCapabilities();
    assert.ok(caps.resources && caps.prompts && caps.tools);
    assert.deepEqual(await client.listResources(), { resources: [] });
    assert.deepEqual(await client.listResourceTemplates(), { resourceTemplates: [] });
    assert.deepEqual(await client.listPrompts(), { prompts: [] });
  }
  // and over HTTP, for an anonymous and a token caller
  const h = await hosted(t);
  for (const headers of [{}, { authorization: 'Bearer agent-token' }]) {
    assert.deepEqual(JSON.parse((await h.send('resources/list', {}, headers)).text).result, { resources: [] });
    assert.deepEqual(JSON.parse((await h.send('resources/templates/list', {}, headers)).text).result, { resourceTemplates: [] });
    assert.deepEqual(JSON.parse((await h.send('prompts/list', {}, headers)).text).result, { prompts: [] });
  }
});

await test('3 every error is counted under one fixed kind, and the kinds sum to the errors', async (t) => {
  const h = await hosted(t);
  const steps = [
    // (An SSE GET is a probe, not an error: see test 8.)
    ['method_not_allowed', () => raw(h.port, { method: 'PUT', headers: { accept: 'text/event-stream' } }), 405],
    ['method_not_allowed', () => raw(h.port, { method: 'DELETE' }), 405],
    ['not_acceptable', () => h.send('initialize', INIT, { accept: 'text/html' }), 406],
    ['unsupported_protocol_version', () => h.send('tools/list', {}, { 'mcp-protocol-version': '1999-01-01' }), 400],
    ['session_id_sent', () => h.send('tools/list', {}, { 'mcp-session-id': 'abc' }), 400],
    ['bad_json', () => raw(h.port, { headers: { 'content-type': 'application/json' }, body: '{' }), 400],
    ['too_large', () => raw(h.port, { headers: { 'content-type': 'application/json' }, body: ' '.repeat(100_001) }), 413],
    ['wrong_content_type', () => h.send('tools/list', {}, { 'content-type': 'text/plain' }), 415],
    ['method_not_found', () => h.send('made/up', {}), 200],
    ['unknown_tool', () => h.send('tools/call', { name: 'no_such_tool', arguments: {} }), 200],
    ['invalid_params', () => h.send('tools/call', { name: 'get_public_coop', arguments: { id: 5 } }), 200],
    ['tool_error', () => h.send('tools/call', { name: 'list_public_coops', arguments: {} }), 200],
    ['internal_error', () => h.send('tools/list', {}, { 'x-test-limit': 'throw' }), 500],
    ['unauthorized', () => h.send('tools/list', {}, { authorization: 'Bearer wrong' }), 401],
    ['other', () => h.send('tools/list', {}, { 'x-test-limit': 'over' }), 429],
  ];
  const expected = Object.fromEntries(ERROR_KINDS.map((k) => [k, 0]));
  for (const [kind, run, status] of steps) {
    const before = h.day()?.requests ?? 0;
    const r = await run();
    assert.equal(r.status, status, kind);
    expected[kind] += 1;
    await until(() => (h.day()?.requests ?? 0) === before + 1);
    assert.deepEqual(h.day().error_kinds, expected, kind);
  }
  // successes are not errors
  assert.equal((await h.send('initialize', INIT)).status, 200);
  assert.equal((await h.send('ping')).status, 200);
  await until(() => h.day().requests === steps.length + 2);
  const day = h.day();
  assert.deepEqual(Object.keys(day.error_kinds), ERROR_KINDS);
  assert.equal(Object.values(day.error_kinds).reduce((a, b) => a + b, 0), day.errors);
  assert.equal(day.errors, steps.length);
  assert.equal(day.rate_limited, 1);
});

await test('3 method detail counts only the fixed names, including GET and DELETE', async (t) => {
  const h = await hosted(t);
  await h.send('initialize', INIT);
  await raw(h.port, { headers: { accept: 'application/json, text/event-stream', 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) });
  for (const method of ['ping', 'resources/list', 'resources/templates/list', 'prompts/list', 'logging/setLevel']) await h.send(method, method === 'logging/setLevel' ? { level: 'info' } : {});
  await raw(h.port, { method: 'GET' });
  await raw(h.port, { method: 'DELETE' });
  // An SSE probe is also a GET: it adds one to http_get, so that key is checked
  // separately below.
  await raw(h.port, { method: 'GET', headers: { accept: 'text/event-stream' } });
  await h.send('server/discover', {});
  await h.send('subscriptions/listen', {});
  // Standard methods this server does not implement: each answers -32601 and
  // is counted under its exact name (and as method_not_found).
  const unimplemented = [
    ['completion/complete', { ref: { type: 'ref/prompt', name: 'x' }, argument: { name: 'a', value: '' } }],
    ['resources/subscribe', { uri: 'x://y' }],
    ['resources/unsubscribe', { uri: 'x://y' }],
    ['tasks/get', { taskId: 't' }],
    ['tasks/result', { taskId: 't' }],
    ['tasks/list', {}],
    ['tasks/cancel', { taskId: 't' }],
  ];
  for (const [method, params] of unimplemented) {
    const r = await h.send(method, params);
    assert.equal(JSON.parse(r.text).error.code, -32601, method);
  }
  // A made-up method lands in method_not_found but in no detail key.
  await h.send('tasks/made-up', {});
  await until(() => h.day()?.requests === 20);
  assert.deepEqual(Object.keys(h.day().method_detail), DETAIL_METHODS);
  assert.deepEqual(
    h.day().method_detail,
    Object.fromEntries(DETAIL_METHODS.map((k) => [k, k === 'http_get' ? 2 : 1])),
  );
  // 7 above + logging/setLevel (also unimplemented) + subscriptions/listen + the made-up method
  assert.equal(h.day().error_kinds.method_not_found, 10);
  assert.equal(h.day().initialize, 1, 'existing fields keep their meaning');
  assert.equal(h.day().other_methods, 19);
});

await test('4 a stale token refused by the gateway is counted as unauthorized (#80)', async (t) => {
  const origin = 'https://vergecommon.test';
  const db = new DatabaseSync(':memory:');
  const auth = createAuth(db, Date.now);
  const dir = mkdtempSync(join(tmpdir(), 'mcp-kinds-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const mcpStats = mcpStatsFromEnv({ env: {}, dataDir: dir });
  const upstream = http.createServer((req, res) => {
    res.writeHead(404, { 'content-type': 'application/json' });
    res.end('{"error":"upstream"}');
  });
  const upstreamPort = await listen(upstream);
  const { server } = createGateway({ origin, upstreamPort, auth, mcpStats });
  const port = await listen(server);
  t.after(async () => {
    await closeServer(server);
    await closeServer(upstream);
    db.close();
  });
  const r = await new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: '/mcp', method: 'POST', headers: { host: new URL(origin).host, authorization: 'Bearer vc_not-a-real-token', accept: 'application/json, text/event-stream', 'content-type': 'application/json' } }, (res) => {
      res.resume();
      res.once('end', () => resolve(res.statusCode));
    });
    req.once('error', reject);
    req.end(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }));
  });
  assert.equal(r, 401);
  const day = mcpStats.snapshot().days[0];
  assert.equal(day.requests, 1);
  assert.equal(day.errors, 1);
  assert.equal(day.error_kinds.unauthorized, 1);
  assert.equal(day.token, 1);
  mcpStats.flush();
  assert.ok(!readFileSync(join(dir, STATS_FILE), 'utf8').includes('not-a-real-token'));
});

await test('5 a 429 thrown inside the handler is passed through as 429, not 500', async (t) => {
  const h = await hosted(t, {
    limitAnonymous: async () => {
      throw Object.assign(new Error('You are making changes very quickly. Wait a few minutes.'), { status: 429 });
    },
  });
  const r = await h.send('tools/list', {});
  assert.equal(r.status, 429);
  assert.equal(r.headers['retry-after'], '60');
  assert.match(JSON.parse(r.text).error.message, /very quickly/);
});

await test('6 an SSE GET and DELETE stay 405 with Allow: POST', async (t) => {
  const h = await hosted(t);
  for (const method of ['GET', 'DELETE']) {
    const r = await raw(h.port, { method, headers: { accept: 'text/event-stream' } });
    assert.equal(r.status, 405);
    assert.equal(r.headers.allow, 'POST');
  }
});

await test('7 privacy: a made-up method and tool name never reach the stats or the file', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'mcp-kinds-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, STATS_FILE);
  const stats = createMcpStats({ file });
  const h = await hosted(t, { stats });
  const method = 'secret/methodQx7Zp';
  const tool = 'exfiltrate_toolKw3Rv';
  await h.send(method, {});
  await h.send('tools/call', { name: tool, arguments: { note: 'private words' } });
  // a client-chosen kind or detail handed to the counter directly is folded too
  stats.record({ error: true, errorKind: 'clientKindYh2', detail: 'clientDetailVb8', method: 'clientMethodNm4' });
  await until(() => stats.snapshot().days[0]?.requests === 3);
  stats.flush();
  const shown = JSON.stringify(stats.snapshot());
  const saved = readFileSync(file, 'utf8');
  for (const forbidden of [method, 'methodQx7Zp', tool, 'toolKw3Rv', 'private words', 'clientKindYh2', 'clientDetailVb8', 'clientMethodNm4']) {
    assert.ok(!shown.includes(forbidden), `snapshot contains ${forbidden}`);
    assert.ok(!saved.includes(forbidden), `file contains ${forbidden}`);
  }
  const day = stats.snapshot().days[0];
  assert.equal(day.error_kinds.method_not_found, 1);
  assert.equal(day.error_kinds.unknown_tool, 1);
  assert.equal(day.error_kinds.other, 1);
  assert.equal(day.tool_calls.other, 1);
});

const META_2026 = { _meta: { 'io.modelcontextprotocol/protocolVersion': '2026-07-28' } };

await test('8 D1-D3 server/discover lists the SDK versions with no token, whatever version the client says', async (t) => {
  const h = await hosted(t);
  const expected = {
    supportedVersions: ['2026-07-28', ...SUPPORTED_PROTOCOL_VERSIONS],
    capabilities: { tools: {}, resources: {}, prompts: {} },
    instructions: DISCOVER_INSTRUCTIONS,
    ttlMs: 300000,
    cacheScope: 'public',
  };
  assert.deepEqual(serverDiscovery({ hosted: true }), expected);
  // Local stdio speaks only the SDK's revisions, so it does not list 2026-07-28.
  assert.deepEqual(serverDiscovery().supportedVersions, [...SUPPORTED_PROTOCOL_VERSIONS]);
  const cases = [
    [{ 'mcp-protocol-version': '2026-07-28' }, META_2026],
    [{}, undefined],
    [{}, {}],
    [{ 'mcp-protocol-version': '2025-11-25' }, { _meta: { 'io.modelcontextprotocol/protocolVersion': '2025-11-25' } }],
  ];
  for (const [headers, params] of cases) {
    const r = await h.send('server/discover', params, headers);
    assert.equal(r.status, 200, JSON.stringify(headers));
    const body = JSON.parse(r.text);
    assert.deepEqual(body.result, expected, JSON.stringify(headers));
    assert.equal(body.result.capabilities.tools.listChanged, undefined);
    assert.ok(!r.text.includes('io.modelcontextprotocol'), 'params are never echoed');
  }
  await until(() => h.day()?.requests === cases.length);
  assert.equal(h.day().method_detail['server/discover'], cases.length);
  assert.equal(h.day().errors, 0);
  assert.equal(h.day().anonymous, cases.length);
  assert.equal(h.day().adjustments.protocol_version_settled, 1);
  // The anonymous limit still applies to it.
  const limited = await h.send('server/discover', META_2026, { 'x-test-limit': 'over' });
  assert.equal(limited.status, 429);
  // A token caller gets the same answer.
  const withToken = await h.send('server/discover', META_2026, { authorization: 'Bearer agent-token' });
  assert.deepEqual(JSON.parse(withToken.text).result, expected);
});

await test('9 D4 subscriptions/listen stays unanswered (-32601) and is counted by name', async (t) => {
  const h = await hosted(t);
  const r = await h.send('subscriptions/listen', META_2026, { 'mcp-protocol-version': '2026-07-28' });
  assert.equal(r.status, 200);
  assert.equal(JSON.parse(r.text).error.code, -32601);
  await until(() => h.day()?.requests === 1);
  assert.equal(h.day().method_detail['subscriptions/listen'], 1);
  assert.equal(h.day().error_kinds.method_not_found, 1);
  assert.equal(h.day().errors, 1);
});

await test('10 D5 an SSE probe is still 405 with the same body, counted as a GET and not an error; DELETE and others stay errors', async (t) => {
  const h = await hosted(t);
  const refusal = { jsonrpc: '2.0', error: { code: -32000, message: 'This stateless MCP endpoint accepts POST requests.' }, id: null };
  for (const accept of ['text/event-stream', 'application/json, text/event-stream', 'TEXT/EVENT-STREAM']) {
    const r = await raw(h.port, { method: 'GET', headers: { accept } });
    assert.equal(r.status, 405, accept);
    assert.equal(r.headers.allow, 'POST');
    assert.deepEqual(JSON.parse(r.text), refusal);
  }
  await until(() => h.day()?.requests === 3);
  assert.equal(h.day().errors, 0);
  assert.equal(h.day().method_detail.http_get, 3);
  assert.equal(h.day().method_detail.http_get_sse_probe, 3);
  assert.equal(h.day().error_kinds.method_not_allowed, 0);
  // DELETE, PUT and HEAD asking for a stream are still method_not_allowed errors.
  for (const method of ['DELETE', 'PUT', 'HEAD']) {
    const r = await raw(h.port, { method, headers: { accept: 'text/event-stream' } });
    assert.equal(r.status, 405, method);
  }
  await until(() => h.day().requests === 6);
  assert.equal(h.day().errors, 3);
  assert.equal(h.day().error_kinds.method_not_allowed, 3);
  assert.equal(h.day().method_detail.http_delete, 1);
  assert.equal(h.day().method_detail.http_get_sse_probe, 3);
  // A probe from a foreign Origin is refused 403 first, and that is an error.
  const foreign = await raw(h.port, { method: 'GET', headers: { accept: 'text/event-stream', origin: 'https://evil.example' } });
  assert.equal(foreign.status, 403);
  await until(() => h.day().requests === 7);
  assert.equal(h.day().errors, 4);
  assert.equal(h.day().method_detail.http_get_sse_probe, 3);
  assert.equal(h.day().method_detail.http_get, 4);
  // Page visits are unchanged: http_get and http_get_page, never a probe.
  const page = await raw(h.port, { method: 'GET', headers: { accept: 'text/html' } });
  assert.equal(page.status, 200);
  await until(() => h.day().requests === 8);
  assert.equal(h.day().method_detail.http_get_page, 1);
  assert.equal(h.day().method_detail.http_get_sse_probe, 3);
  assert.equal(Object.values(h.day().error_kinds).reduce((a, b) => a + b, 0), h.day().errors);
});

await test('11 D6 security is unchanged for server/discover: foreign Origin 403, bad token 401, never a downgrade', async (t) => {
  const h = await hosted(t);
  const foreign = await h.send('server/discover', META_2026, { origin: 'https://evil.example' });
  assert.equal(foreign.status, 403);
  for (const authorization of ['Bearer wrong', 'Basic abc', 'Bearer ']) {
    const r = await h.send('server/discover', META_2026, { authorization });
    assert.equal(r.status, 401, authorization);
    assert.ok(!r.text.includes('supportedVersions'));
  }
  const session = await h.send('server/discover', META_2026, { 'mcp-session-id': 'abc' });
  assert.equal(session.status, 400);
});

await test('12 D7 privacy: a made-up method, clientInfo name and version string never reach the stats or the file', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'mcp-kinds-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, STATS_FILE);
  const stats = createMcpStats({ file });
  const h = await hosted(t, { stats });
  const client = 'clientNameJq5Lw';
  const version = '2031-02-03';
  const odd = 'versionTokenPz9Kd';
  await h.send('server/discover', { _meta: { 'io.modelcontextprotocol/protocolVersion': version, 'io.modelcontextprotocol/clientInfo': { name: client, version: odd } } }, { 'mcp-protocol-version': version });
  await h.send('server/discover', { _meta: { 'io.modelcontextprotocol/protocolVersion': odd } }, { 'mcp-protocol-version': odd });
  await h.send('subscriptions/madeUpRh6', META_2026);
  await h.send('initialize', { ...INIT, clientInfo: { name: client, version: odd } });
  await until(() => stats.snapshot().days[0]?.requests === 4);
  stats.flush();
  const shown = JSON.stringify(stats.snapshot());
  const saved = readFileSync(file, 'utf8');
  for (const forbidden of [client, version, odd, 'madeUpRh6', '2026-07-28', 'io.modelcontextprotocol'])
    for (const [where, text] of [['snapshot', shown], ['file', saved]])
      assert.ok(!text.includes(forbidden), `${where} contains ${forbidden}`);
});

await test('3 older saved days fold their errors into "other", so the kinds always sum to the errors', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'mcp-kinds-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, STATS_FILE);
  writeFileSync(
    file,
    JSON.stringify({
      version: 1,
      days: {
        '2026-12-10': { requests: 10, methods: { initialize: 4, 'tools/list': 3, 'tools/call': 0, other: 3 }, tools: {}, errors: 5, rate_limited: 0, anonymous: 10, token: 0, distinct_clients: 2, error_kinds: { bad_json: 1, made_up_kind: 9 } },
        '2026-12-09': { requests: 4, methods: { initialize: 2, 'tools/list': 2, 'tools/call': 0, other: 0 }, tools: {}, errors: 3, rate_limited: 0, anonymous: 4, token: 0, distinct_clients: 1 },
      },
    }),
  );
  const stats = createMcpStats({ file, now: () => Date.parse('2026-12-11T12:00:00Z') });
  const [older, day] = stats.snapshot().days;
  assert.equal(older.errors, 3);
  assert.equal(older.error_kinds.other, 3, 'a day saved before error kinds');
  assert.equal(day.errors, 5);
  assert.equal(day.error_kinds.bad_json, 1);
  assert.equal(day.error_kinds.other, 4);
  assert.ok(!JSON.stringify(day).includes('made_up_kind'));
  assert.deepEqual(day.method_detail, Object.fromEntries(DETAIL_METHODS.map((k) => [k, 0])));
});

await test('errorKind reads only status and the server’s own reply', () => {
  assert.equal(errorKind(401), 'unauthorized');
  assert.equal(errorKind(403, { error: { message: 'The agent token requires mcp:read.' } }), 'unauthorized');
  assert.equal(errorKind(403, { error: { message: 'Origin is not allowed.' } }), 'other');
  assert.equal(errorKind(429), 'other');
  assert.equal(errorKind(502), 'internal_error');
  assert.equal(errorKind(200, { error: { code: -32603, message: 'x' } }), 'internal_error');
  assert.equal(errorKind(200, { error: { code: -32000, message: 'x' } }), 'other');
  assert.equal(errorKind(200, {}), 'other');
});
