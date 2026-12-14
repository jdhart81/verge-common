import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createHttpHandler } from '../mcp/http.mjs';
import { createServer } from '../mcp/server.mjs';
import {
  ADJUSTMENTS,
  DETAIL_METHODS,
  ERROR_KINDS,
  KNOWN_TOOLS,
  STATS_FILE,
  createMcpStats,
  mcpStatsFromEnv,
} from '../mcp/stats.mjs';
import { createAuth } from '../self-hosted/auth.mjs';
import { createGateway } from '../self-hosted/server.mjs';

const DAY_MS = 86_400_000;
const start = Date.parse('2026-11-07T10:00:00Z');
const temporary = (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'mcp-stats-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
};
const until = async (check) => {
  for (let i = 0; i < 200; i += 1) {
    if (check()) return;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  assert.fail('condition not reached');
};
const listen = async (server) => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return server.address().port;
};
const closeServer = (server) =>
  new Promise((resolve) => {
    server.closeAllConnections();
    server.close(resolve);
  });

// One hosted handler with a token for "agent-token" and a client key taken from
// a test header, so distinct clients can be simulated on loopback.
async function hosted(t, stats, options = {}) {
  const handle = createHttpHandler({
    origin: 'https://vergecommon.com',
    authenticate: async (req) =>
      req.headers.authorization === 'Bearer agent-token'
        ? { id: 'alice', kind: 'token', scopes: ['mcp:read'] }
        : null,
    listWorkspaces: async () => ({ workspaces: [] }),
    readWorkspace: async (principal, id) => ({ id, version: 1 }),
    fetcher: async () => Response.json({ coops: [] }),
    allowAnonymous: true,
    limitAnonymous: async (req) => req.headers['x-test-limit'] !== 'over',
    stats,
    statsClient: (req) => String(req.headers['x-test-client'] ?? 'unknown'),
    ...options,
  });
  const server = http.createServer(handle);
  const port = await listen(server);
  t.after(() => closeServer(server));
  const endpoint = `http://127.0.0.1:${port}/mcp`;
  let id = 0;
  const rpc = (method, params, headers = {}) =>
    fetch(endpoint, {
      method: 'POST',
      headers: {
        accept: 'application/json, text/event-stream',
        'content-type': 'application/json',
        ...headers,
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: (id += 1),
        method,
        ...(params ? { params } : {}),
      }),
    });
  const initialize = (headers) =>
    rpc(
      'initialize',
      {
        protocolVersion: '2025-06-18',
        capabilities: {},
        clientInfo: { name: 'stats-test', version: '1' },
      },
      headers,
    );
  return { endpoint, rpc, initialize };
}

await test('counts per UTC day: requests, initialize, tools/list, each tool call, errors and the anonymous/token split', async (t) => {
  let now = start;
  const stats = createMcpStats({ now: () => now });
  const h = await hosted(t, stats);
  const a = { 'x-test-client': 'v4:203.0.113.7' };
  const tok = {
    'x-test-client': 'v4:198.51.100.9',
    authorization: 'Bearer agent-token',
  };
  assert.equal((await h.initialize(a)).status, 200);
  assert.equal((await h.rpc('tools/list', undefined, a)).status, 200);
  await h.rpc(
    'tools/call',
    { name: 'example_pooling_draft', arguments: {} },
    a,
  );
  await h.rpc(
    'tools/call',
    { name: 'example_pooling_draft', arguments: {} },
    a,
  );
  await h.rpc(
    'tools/call',
    { name: 'vergecommon_capabilities', arguments: {} },
    tok,
  );
  await h.rpc('tools/list', undefined, tok);
  // Tool-level error (bad arguments) and JSON-RPC error (unknown method).
  await h.rpc(
    'tools/call',
    { name: 'list_public_coops', arguments: { limit: 99 } },
    a,
  );
  await h.rpc('no/such/method', undefined, a);
  // HTTP-level errors: rate limited, and a bad credential.
  assert.equal(
    (await h.rpc('tools/list', undefined, { ...a, 'x-test-limit': 'over' }))
      .status,
    429,
  );
  assert.equal(
    (
      await h.rpc('tools/list', undefined, {
        ...a,
        authorization: 'Bearer wrong',
      })
    ).status,
    401,
  );
  await until(() => stats.snapshot().days[0]?.requests === 10);
  const [day] = stats.snapshot().days;
  assert.equal(day.date, '2026-11-07');
  assert.equal(day.requests, 10);
  assert.equal(day.initialize, 1);
  // Requests refused before their body is read (429, 401) have no method.
  assert.equal(day.tools_list, 2);
  assert.deepEqual(day.tool_calls, {
    example_pooling_draft: 2,
    vergecommon_capabilities: 1,
    list_public_coops: 1,
  });
  assert.equal(day.other_methods, 3);
  assert.equal(day.errors, 4);
  assert.equal(day.rate_limited, 1);
  assert.equal(day.anonymous, 7);
  assert.equal(day.token, 3);
  assert.equal(day.distinct_clients, 2);
  // The next UTC day is a separate row.
  now = start + DAY_MS;
  await h.initialize(a);
  await until(() => stats.snapshot().days.length === 2);
  assert.deepEqual(
    stats.snapshot().days.map((d) => [d.date, d.requests, d.initialize]),
    [
      ['2026-11-07', 10, 1],
      ['2026-11-08', 1, 1],
    ],
  );
});

await test('distinct clients use a daily in-memory salt; keys, hashes, tokens, arguments and results never leave memory', async (t) => {
  const dir = temporary(t);
  const file = join(dir, STATS_FILE);
  let now = start;
  const salts = [];
  const stats = createMcpStats({
    file,
    now: () => now,
    salt: () => {
      const value = Buffer.alloc(32, salts.length + 1);
      salts.push(value);
      return value;
    },
  });
  const h = await hosted(t, stats);
  const secretArgument = 'Hidden Hollow private meadow';
  for (const client of [
    'v4:203.0.113.7',
    'v4:203.0.113.7',
    'v6:2001:0db8:0000:0001::/64',
  ])
    await h.rpc(
      'tools/call',
      {
        name: 'get_public_coop',
        arguments: { id: 'not-a-uuid', note: secretArgument },
      },
      { 'x-test-client': client, authorization: 'Bearer agent-token' },
    );
  // A client-chosen tool name is bucketed, never stored.
  await h.rpc(
    'tools/call',
    { name: 'drop_tables_please', arguments: {} },
    { 'x-test-client': 'v4:192.0.2.1' },
  );
  await until(() => stats.snapshot().days[0]?.requests === 4);
  assert.equal(stats.snapshot().days[0].distinct_clients, 3);
  assert.equal(stats.snapshot().days[0].tool_calls.other, 1);
  assert.equal(salts.length, 1);
  // The same client the next day is counted again under a new salt.
  now = start + DAY_MS;
  await h.initialize({ 'x-test-client': 'v4:203.0.113.7' });
  await until(() => stats.snapshot().days.length === 2);
  assert.equal(salts.length, 2);
  assert.equal(stats.snapshot().days[1].distinct_clients, 1);
  assert.ok(stats.flush());
  const saved = readFileSync(file, 'utf8');
  const shown = JSON.stringify(stats.snapshot());
  for (const forbidden of [
    '203.0.113.7',
    '2001',
    '192.0.2.1',
    'agent-token',
    secretArgument,
    'not-a-uuid',
    'drop_tables_please',
    salts[0].toString('hex'),
    salts[0].toString('base64'),
  ]) {
    assert.ok(!saved.includes(forbidden), `file contains ${forbidden}`);
    assert.ok(!shown.includes(forbidden), `snapshot contains ${forbidden}`);
  }
  // No base64url hash-like strings either: only dates, known names and numbers.
  const strings = [];
  JSON.parse(saved, (key, value) => {
    strings.push(key);
    if (typeof value === 'string') strings.push(value);
    return value;
  });
  const allowed = new Set([
    '',
    'version',
    'note',
    'days',
    'requests',
    'methods',
    'initialize',
    'tools/list',
    'tools/call',
    'other',
    'tools',
    'errors',
    'rate_limited',
    'anonymous',
    'token',
    'distinct_clients',
    ...KNOWN_TOOLS,
    // fixed names added with error kinds; still no client-chosen string
    'error_kinds',
    'method_detail',
    ...ERROR_KINDS,
    ...DETAIL_METHODS,
    // fixed names added with adjustments; still no client-chosen string
    'adjustments',
    ...ADJUSTMENTS,
  ]);
  for (const s of strings)
    assert.ok(
      allowed.has(s) ||
        /^\d{4}-\d{2}-\d{2}$/.test(s) ||
        s.startsWith('Aggregate MCP request counts'),
      `unexpected string in file: ${s}`,
    );
});

await test('persists only aggregates atomically under the data directory, reloads them and keeps 90 days', async (t) => {
  const dir = temporary(t);
  let now = start;
  const stats = mcpStatsFromEnv({ env: {}, dataDir: dir, now: () => now });
  assert.equal(stats.persisted, true);
  for (let day = 0; day < 95; day += 1) {
    now = start + day * DAY_MS;
    stats.record({
      client: 'v4:203.0.113.7',
      anonymous: true,
      method: 'tools/list',
    });
  }
  assert.ok(stats.flush());
  // Atomic write: only the final file remains, never a temporary.
  assert.deepEqual(readdirSync(dir), [STATS_FILE]);
  const saved = JSON.parse(readFileSync(join(dir, STATS_FILE), 'utf8'));
  const dates = Object.keys(saved.days);
  assert.equal(dates.length, 90);
  assert.equal(
    dates[0],
    new Date(start + 5 * DAY_MS).toISOString().slice(0, 10),
  );
  assert.equal(
    dates.at(-1),
    new Date(start + 94 * DAY_MS).toISOString().slice(0, 10),
  );
  // The endpoint view is the last 30 days.
  assert.equal(stats.snapshot().days.length, 30);
  assert.equal(stats.snapshot().window_days, 30);
  // A restart reads the counts back; the distinct count is carried as a floor.
  const again = createMcpStats({ file: join(dir, STATS_FILE), now: () => now });
  const last = again.snapshot().days.at(-1);
  assert.equal(last.tools_list, 1);
  assert.equal(last.distinct_clients, 1);
  again.record({ client: 'v4:198.51.100.9', method: 'initialize' });
  assert.equal(again.snapshot().days.at(-1).distinct_clients, 2);
  // A corrupt or hostile file is cleaned on load, never trusted.
  writeFileSync(
    join(dir, STATS_FILE),
    JSON.stringify({
      version: 1,
      days: {
        '2026-11-07': {
          requests: -5,
          tools: { evil_name: 9, get_public_coop: 2 },
          ip: '203.0.113.7',
        },
        'not-a-date': { requests: 1 },
      },
    }),
  );
  const cleaned = createMcpStats({
    file: join(dir, STATS_FILE),
    now: () => start,
  });
  const [row] = cleaned.snapshot().days;
  assert.equal(row.requests, 0);
  assert.deepEqual(row.tool_calls, { get_public_coop: 2 });
  assert.ok(!readFileSync(join(dir, STATS_FILE), 'utf8').includes('evil_name'));
});

await test('a missing or unwritable data directory falls back to memory without failing', async (t) => {
  const dir = temporary(t);
  const messages = [];
  // Missing directory.
  const missing = createMcpStats({
    file: join(dir, 'does-not-exist', STATS_FILE),
    now: () => start,
    log: (m) => messages.push(m),
  });
  assert.equal(missing.persisted, false);
  missing.record({ client: 'a', method: 'initialize', anonymous: true });
  assert.equal(missing.flush(), false);
  assert.equal(missing.snapshot().days[0].initialize, 1);
  assert.equal(messages.length, 1);
  assert.doesNotMatch(messages[0], /does-not-exist|\//);
  // A path that cannot be written even as root (its parent is a file), as on
  // a read-only root filesystem.
  writeFileSync(join(dir, 'plain-file'), '');
  const blocked = createMcpStats({
    file: join(dir, 'plain-file', STATS_FILE),
    now: () => start,
    log: () => {},
  });
  blocked.record({ client: 'a', method: 'tools/list' });
  assert.equal(blocked.persisted, false);
  assert.equal(blocked.snapshot().days[0].tools_list, 1);
  assert.equal(blocked.snapshot().persisted, false);
  // Memory-only when the server has no data directory at all.
  const memory = mcpStatsFromEnv({ env: {}, now: () => start });
  memory.record({ method: 'initialize' });
  assert.equal(memory.flush(), false);
  assert.equal(memory.snapshot().days[0].requests, 1);
});

await test('counting never changes a response or fails a request, even when the counter throws', async (t) => {
  const plain = await hosted(t, null);
  const counted = await hosted(t, createMcpStats({ now: () => start }));
  const broken = await hosted(
    t,
    {
      record() {
        throw new Error('counter broke');
      },
    },
    {
      statsClient() {
        throw new Error('client key broke');
      },
    },
  );
  const calls = [
    ['initialize', undefined],
    ['tools/list', undefined],
    ['tools/call', { name: 'example_pooling_draft', arguments: {} }],
    ['tools/call', { name: 'list_public_coops', arguments: { limit: 99 } }],
    ['no/such/method', undefined],
  ];
  for (const [method, params] of calls) {
    const bodies = [];
    for (const h of [plain, counted, broken]) {
      const response = await h.rpc(method, params);
      bodies.push([
        response.status,
        response.headers.get('content-type'),
        await response.text(),
      ]);
    }
    assert.deepEqual(
      bodies[1],
      bodies[0],
      `${JSON.stringify(method)} changed with counting`,
    );
    assert.deepEqual(
      bodies[2],
      bodies[0],
      `${JSON.stringify(method)} changed with a failing counter`,
    );
  }
  const rejected = [];
  for (const h of [plain, counted, broken]) {
    const response = await fetch(h.endpoint, { method: 'GET' });
    rejected.push([response.status, await response.text()]);
  }
  assert.deepEqual(rejected[1], rejected[0]);
  assert.deepEqual(rejected[2], rejected[0]);
});

await test('the tool allowlist matches every tool the hosted server can register', async () => {
  const server = createServer({
    woodland: true,
    privateAccess: {
      principal: { id: 'x', kind: 'token', scopes: ['mcp:read', 'mcp:write'] },
      readWorkspace: async () => ({}),
      listWorkspaces: async () => ({}),
      executeCommand: async () => ({}),
      analyzeWoodland: async () => ({}),
      previewWoodland: async () => ({}),
    },
  });
  const client = new Client({ name: 'allowlist', version: '1' });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(a), client.connect(b)]);
  try {
    const names = (await client.listTools()).tools.map((tool) => tool.name);
    assert.deepEqual([...names].sort(), [...KNOWN_TOOLS].sort());
  } finally {
    await client.close();
    await server.close();
  }
});

// Raw HTTP keeps the Host header, which the gateway checks.
const origin = 'https://vergecommon.test';
const gatewayRequest = (port, path, options = {}) =>
  new Promise((resolve, reject) => {
    const req = http.request(
      `http://127.0.0.1:${port}${path}`,
      {
        method: options.method ?? 'GET',
        headers: { host: new URL(origin).host, ...options.headers },
      },
      (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.once('end', () =>
          resolve({
            status: res.statusCode,
            headers: res.headers,
            text: Buffer.concat(chunks).toString(),
          }),
        );
      },
    );
    req.once('error', reject);
    req.end(options.body);
  });

async function gateway(t, env) {
  const db = new DatabaseSync(':memory:');
  const auth = createAuth(db, Date.now);
  const dir = temporary(t);
  const mcpStats = mcpStatsFromEnv({ env, dataDir: dir });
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
  const anonymousList = () =>
    gatewayRequest(port, '/mcp', {
      method: 'POST',
      headers: {
        accept: 'application/json, text/event-stream',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
  return { port, dir, mcpStats, anonymousList };
}

await test('GET /mcp/stats serves read-only aggregate counts; VERGE_MCP_STATS=0 turns counting and the endpoint off', async (t) => {
  const on = await gateway(t, {});
  const listed = await on.anonymousList();
  assert.equal(listed.status, 200);
  assert.equal(JSON.parse(listed.text).result.tools.length, 5);
  await until(() => on.mcpStats.snapshot().days[0]?.tools_list === 1);
  const response = await gatewayRequest(on.port, '/mcp/stats');
  assert.equal(response.status, 200);
  assert.match(response.headers['content-type'], /application\/json/);
  assert.equal(response.headers['cache-control'], 'no-store');
  const body = JSON.parse(response.text);
  assert.equal(body.window_days, 30);
  assert.equal(body.persisted, true);
  assert.equal(body.days.length, 1);
  assert.deepEqual(Object.keys(body.days[0]).sort(), [
    'adjustments',
    'anonymous',
    'date',
    'distinct_clients',
    'error_kinds',
    'errors',
    'initialize',
    'method_detail',
    'other_methods',
    'rate_limited',
    'requests',
    'token',
    'tool_calls',
    'tools_list',
  ]);
  assert.equal(body.days[0].anonymous, 1);
  assert.ok(!response.text.includes('127.0.0.1'));
  assert.equal((await gatewayRequest(on.port, '/mcp/stats/')).status, 200);
  // Read-only: no writes, and it is not the MCP endpoint.
  const post = await gatewayRequest(on.port, '/mcp/stats', {
    method: 'POST',
    headers: { origin, 'content-type': 'application/json' },
    body: '{}',
  });
  assert.equal(post.status, 405);
  // Counts were persisted under the data directory.
  on.mcpStats.flush();
  assert.equal(
    JSON.parse(readFileSync(join(on.dir, STATS_FILE), 'utf8')).version,
    1,
  );

  assert.equal(
    mcpStatsFromEnv({ env: { VERGE_MCP_STATS: '0' }, dataDir: on.dir }),
    null,
  );
  const off = await gateway(t, { VERGE_MCP_STATS: '0' });
  assert.equal(off.mcpStats, null);
  assert.equal((await off.anonymousList()).status, 200);
  const hidden = await gatewayRequest(off.port, '/mcp/stats');
  assert.equal(hidden.status, 404);
  assert.deepEqual(readdirSync(off.dir), []);
});

// --- adjustments and http_get_page (fix/mcp-version-and-page) ---
// S1 a settled version counts adjustments.protocol_version_settled, never an error.
// S2 refused versions still count as unsupported_protocol_version errors.
// S3 page answers count http_get and http_get_page, never errors; an SSE GET is
//    http_get only and stays a method_not_allowed error.
// S4 no made-up version string or Accept value reaches the file or /mcp/stats.
// S5 old fields keep their values; days saved before adjustments read 0.
await test('S1-S3 adjustments and page visits are counted under fixed keys, not as errors', async (t) => {
  const stats = createMcpStats({ now: () => start });
  const h = await hosted(t, stats);
  const day = () => stats.snapshot().days[0];
  assert.deepEqual(ADJUSTMENTS, ['protocol_version_settled', 'accept_completed']);
  const settled = await h.rpc('tools/list', undefined, {
    'mcp-protocol-version': '2026-06-30',
  });
  assert.equal(settled.status, 200);
  await settled.text();
  await until(() => day()?.requests === 1);
  assert.deepEqual(day().adjustments, {
    protocol_version_settled: 1,
    accept_completed: 0,
  });
  assert.equal(day().errors, 0);
  for (const version of ['garbage', '2023-01-01', 'y'.repeat(40)]) {
    const refused = await h.rpc('tools/list', undefined, {
      'mcp-protocol-version': version,
    });
    assert.equal(refused.status, 400);
    await refused.text();
  }
  await until(() => day().requests === 4);
  assert.equal(day().errors, 3);
  assert.equal(day().error_kinds.unsupported_protocol_version, 3);
  assert.equal(day().adjustments.protocol_version_settled, 1);
  // Accept completion is counted when the server fills in the header.
  const jsonOnly = await h.rpc('tools/list', undefined, { accept: 'application/json' });
  assert.equal(jsonOnly.status, 200);
  await jsonOnly.text();
  await until(() => day().requests === 5);
  // The helper sends both types, so only this request needed completing.
  assert.equal(day().adjustments.accept_completed, 1);
  for (const accept of ['text/html', 'application/json', '*/*']) {
    const visit = await fetch(h.endpoint, { headers: { accept } });
    assert.equal(visit.status, 200, accept);
    await visit.text();
  }
  const sse = await fetch(h.endpoint, { headers: { accept: 'text/event-stream' } });
  assert.equal(sse.status, 405);
  await sse.text();
  await until(() => day().requests === 9);
  assert.equal(day().method_detail.http_get, 4);
  assert.equal(day().method_detail.http_get_page, 3);
  // The SSE probe is still refused 405, but counted as a probe, not an error.
  assert.equal(day().method_detail.http_get_sse_probe, 1);
  assert.equal(day().errors, 3);
  assert.equal(day().error_kinds.method_not_allowed, 0);
  assert.equal(
    Object.values(day().error_kinds).reduce((a, b) => a + b, 0),
    day().errors,
  );
  // A JSON-RPC method named like an HTTP detail key is not counted as a GET.
  const spoof = await h.rpc('http_get_page', {});
  await spoof.text();
  await until(() => day().requests === 10);
  assert.equal(day().method_detail.http_get, 4);
  assert.equal(day().method_detail.http_get_page, 3);
});

await test('S4 a made-up version string and Accept value never reach the stats file or /mcp/stats', async (t) => {
  const dir = temporary(t);
  const stats = createMcpStats({ file: join(dir, STATS_FILE), now: () => start });
  const h = await hosted(t, stats);
  const version = '2099-12-31';
  const badVersion = 'zz-made-up-version-zz';
  const accept = 'application/x-made-up-accept-value';
  for (const headers of [
    { 'mcp-protocol-version': version },
    { 'mcp-protocol-version': badVersion },
    { accept: `application/json; ${accept}` },
  ]) {
    const r = await h.rpc('tools/list', undefined, headers);
    await r.text();
  }
  const visit = await fetch(h.endpoint, { headers: { accept } });
  await visit.text();
  await until(() => stats.snapshot().days[0]?.requests === 4);
  stats.flush();
  const file = readFileSync(join(dir, STATS_FILE), 'utf8');
  const served = JSON.stringify(stats.snapshot());
  for (const secret of [version, badVersion, 'made-up', 'x-made-up', '2025-11-25'])
    for (const text of [file, served])
      assert.equal(text.includes(secret), false, secret);
});

await test('S5 existing fields keep their values; days saved before adjustments read as 0', async (t) => {
  const dir = temporary(t);
  const file = join(dir, STATS_FILE);
  writeFileSync(
    file,
    JSON.stringify({
      version: 1,
      days: {
        '2026-11-06': {
          requests: 3,
          methods: { initialize: 1, 'tools/list': 1, 'tools/call': 0, other: 1 },
          tools: {},
          errors: 1,
          rate_limited: 0,
          anonymous: 3,
          token: 0,
          distinct_clients: 1,
          error_kinds: { method_not_allowed: 1 },
          method_detail: { http_get: 1 },
          adjustments: { protocol_version_settled: 2, made_up: 9 },
        },
        '2026-11-05': { requests: 1, errors: 0 },
      },
    }),
  );
  const stats = createMcpStats({ file, now: () => start });
  const [old, older] = [
    stats.snapshot().days.find((d) => d.date === '2026-11-06'),
    stats.snapshot().days.find((d) => d.date === '2026-11-05'),
  ];
  assert.deepEqual(old.adjustments, { protocol_version_settled: 2, accept_completed: 0 });
  assert.deepEqual(older.adjustments, { protocol_version_settled: 0, accept_completed: 0 });
  assert.equal(old.method_detail.http_get, 1);
  assert.equal(old.method_detail.http_get_page, 0);
  assert.equal(old.error_kinds.method_not_allowed, 1);
  assert.equal(old.errors, 1);
  // The same requests produce the same old fields as before this change.
  const h = await hosted(t, stats);
  const init = await h.initialize();
  await init.text();
  const list = await h.rpc('tools/list');
  await list.text();
  const del = await fetch(h.endpoint, { method: 'DELETE' });
  await del.text();
  await until(() => stats.snapshot().days.at(-1).requests === 3);
  const today = stats.snapshot().days.at(-1);
  assert.equal(today.date, '2026-11-07');
  assert.equal(today.initialize, 1);
  assert.equal(today.tools_list, 1);
  assert.equal(today.other_methods, 1);
  assert.equal(today.errors, 1);
  assert.equal(today.error_kinds.method_not_allowed, 1);
  assert.equal(today.method_detail.http_delete, 1);
  assert.equal(today.method_detail.http_get, 0);
  assert.deepEqual(Object.keys(today).slice(0, 13), [
    'date', 'requests', 'initialize', 'tools_list', 'tool_calls', 'other_methods',
    'errors', 'rate_limited', 'anonymous', 'token', 'distinct_clients',
    'error_kinds', 'method_detail',
  ]);
});

await test('S6 past days are never rewritten; the new keys are additive and read as 0 on old days', async (t) => {
  const dir = temporary(t);
  const file = join(dir, STATS_FILE);
  // A day saved before this release, when SSE probes counted as errors.
  const past = {
    requests: 50,
    methods: { initialize: 10, 'tools/list': 8, 'tools/call': 2, other: 30 },
    tools: { vergecommon_capabilities: 2 },
    errors: 40,
    rate_limited: 0,
    anonymous: 50,
    token: 0,
    distinct_clients: 9,
    error_kinds: { method_not_allowed: 34, method_not_found: 6 },
    method_detail: { http_get: 34, ping: 3 },
    adjustments: { protocol_version_settled: 6, accept_completed: 1 },
  };
  writeFileSync(file, JSON.stringify({ version: 1, days: { '2026-11-06': past } }));
  const stats = createMcpStats({ file, now: () => start });
  const h = await hosted(t, stats);
  const discover = await h.rpc('server/discover', {});
  await discover.text();
  const probe = await fetch(h.endpoint, { headers: { accept: 'text/event-stream' } });
  assert.equal(probe.status, 405);
  await probe.text();
  await until(() => stats.snapshot().days.at(-1).requests === 2);
  stats.flush();
  const saved = JSON.parse(readFileSync(file, 'utf8')).days['2026-11-06'];
  for (const key of ['requests', 'errors', 'rate_limited', 'anonymous', 'token', 'distinct_clients'])
    assert.equal(saved[key], past[key], key);
  assert.deepEqual(saved.methods, past.methods);
  assert.deepEqual(saved.tools, past.tools);
  assert.deepEqual(saved.adjustments, past.adjustments);
  assert.equal(saved.error_kinds.method_not_allowed, 34, 'past probes stay counted as they were');
  assert.equal(saved.error_kinds.method_not_found, 6);
  assert.equal(Object.values(saved.error_kinds).reduce((a, b) => a + b, 0), saved.errors);
  assert.equal(saved.method_detail.http_get, 34);
  assert.equal(saved.method_detail.ping, 3);
  for (const key of ['server/discover', 'subscriptions/listen', 'http_get_sse_probe'])
    assert.equal(saved.method_detail[key], 0, key);
  // Every earlier key is still present, in its earlier order, before the new ones.
  assert.deepEqual(DETAIL_METHODS.slice(-3), ['server/discover', 'subscriptions/listen', 'http_get_sse_probe']);
  const today = stats.snapshot().days.at(-1);
  assert.equal(today.method_detail['server/discover'], 1);
  assert.equal(today.method_detail.http_get, 1);
  assert.equal(today.method_detail.http_get_sse_probe, 1);
  assert.equal(today.errors, 0);
  assert.equal(today.other_methods, 2);
});
