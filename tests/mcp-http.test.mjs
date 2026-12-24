import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer as createNodeServer, request } from 'node:http';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import {
  createHttpHandler,
  mcpBrowserPage,
  mcpDiscovery,
  settleProtocolVersion,
} from '../mcp/http.mjs';
import { createMcpStats } from '../mcp/stats.mjs';
import { SUPPORTED_PROTOCOL_VERSIONS } from '@modelcontextprotocol/sdk/types.js';

const aliceCoop = 'eeaa247d-7e59-45d4-a0ce-68a5ae582bc0';
const bobCoop = '881f895d-441c-45a4-b84b-797ae7dd1774';
const projectId = '07b82539-8a73-44a1-a888-2ae685c2ee9b';
const requestId = '26685a5e-7bc8-4085-af18-07220fd6a8dd';

async function fixture(t, options = {}) {
  const tokens = new Map([
    [
      'alice-write',
      { id: 'alice', kind: 'token', scopes: ['mcp:read', 'mcp:write'] },
    ],
    ['bob-read', { id: 'bob', kind: 'token', scopes: ['mcp:read'] }],
    [
      'app-only',
      { id: 'alice', kind: 'token', scopes: ['app:read', 'app:write'] },
    ],
    [
      'cookie-session',
      { id: 'alice', kind: 'session', scopes: ['mcp:read', 'mcp:write'] },
    ],
  ]);
  const commands = [];
  const coops = new Map([
    ['alice', aliceCoop],
    ['bob', bobCoop],
  ]);
  const handle = createHttpHandler({
    origin: 'https://vergecommon.com',
    authenticate: async (req) => tokens.get(req.headers.authorization.slice(7)),
    listWorkspaces: async (principal) => ({
      workspaces: [{ id: coops.get(principal.id) }],
    }),
    readWorkspace: async (principal, id) => {
      if (id !== coops.get(principal.id))
        throw Object.assign(new Error('Membership is required.'), {
          status: 403,
        });
      return { id, version: 4, owner: principal.id };
    },
    executeCommand: async (principal, id, input) => {
      if (id !== coops.get(principal.id))
        throw Object.assign(new Error('Membership is required.'), {
          status: 403,
        });
      if (input.version !== 4)
        throw Object.assign(new Error('Refresh before saving your change.'), {
          status: 409,
        });
      commands.push({ principal, id, input });
      return { saved: true, version: 5, requestId: input.requestId };
    },
    fetcher: async () => Response.json({ coops: [] }),
    ...options,
  });
  const server = createNodeServer(handle);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const endpoint = new URL(`http://127.0.0.1:${server.address().port}/mcp`);
  t.after(
    () =>
      new Promise((resolve) => {
        server.closeAllConnections();
        server.close(resolve);
      }),
  );
  const connect = async (token) => {
    const client = new Client({ name: 'http-test', version: '1' });
    await client.connect(
      new StreamableHTTPClientTransport(endpoint, {
        requestInit: { headers: { authorization: `Bearer ${token}` } },
      }),
    );
    t.after(() => client.close());
    return client;
  };
  const post = (message, headers = {}) =>
    fetch(endpoint, {
      method: 'POST',
      headers: {
        authorization: 'Bearer alice-write',
        accept: 'application/json, text/event-stream',
        'content-type': 'application/json',
        ...headers,
      },
      body: typeof message === 'string' ? message : JSON.stringify(message),
    });
  return { tokens, commands, endpoint, connect, post };
}

await test('hosted MCP performs a real handshake and forwards bounded commands with identity, version and request ID', async (t) => {
  const f = await fixture(t);
  const client = await f.connect('alice-write');
  assert.equal((await client.listTools()).tools.length, 8);
  const capability = await client.callTool({
    name: 'vergecommon_capabilities',
    arguments: {},
  });
  assert.equal(capability.structuredContent.origin, 'https://vergecommon.com');
  const listing = await client.callTool({
    name: 'list_my_workspaces',
    arguments: {},
  });
  assert.equal(listing.structuredContent.data.workspaces[0].id, aliceCoop);
  const workspace = await client.callTool({
    name: 'get_private_workspace',
    arguments: { id: aliceCoop },
  });
  assert.equal(workspace.structuredContent.data.owner, 'alice');
  const command = {
    op: 'create_task',
    payload: { projectId, title: 'Plant survey' },
  };
  const saved = await client.callTool({
    name: 'apply_coop_command',
    arguments: { id: aliceCoop, version: 4, requestId, command },
  });
  assert.equal(saved.structuredContent.data.version, 5);
  assert.deepEqual(f.commands[0].input, { ...command, version: 4, requestId });
  assert.equal(f.commands[0].principal.id, 'alice');
  const stale = await client.callTool({
    name: 'apply_coop_command',
    arguments: { id: aliceCoop, version: 3, requestId, command },
  });
  assert.equal(stale.isError, true);
  assert.match(stale.content[0].text, /Refresh/);
  assert.equal(f.commands.length, 1);
});

await test('read-only tokens cannot discover or invoke writes; privilege, public publishing and financial inputs are rejected', async (t) => {
  const f = await fixture(t);
  const reader = await f.connect('bob-read');
  const writer = await f.connect('alice-write');
  assert.equal((await reader.listTools()).tools.length, 7);
  const args = { id: aliceCoop, version: 4, requestId };
  const readWrite = await reader.callTool({
    name: 'apply_coop_command',
    arguments: args,
  });
  assert.equal(readWrite.isError, true);
  for (const command of [
    { op: 'member_role', payload: { id: bobCoop, role: 'steward' } },
    { op: 'approve_allocation', payload: { id: bobCoop } },
    { op: 'record_payment', payload: { id: bobCoop } },
    { op: 'review_agreement', payload: { id: bobCoop, decision: 'approve' } },
    {
      op: 'post_update',
      payload: { projectId, text: 'Private note', visibility: 'public' },
    },
    { op: 'create_task', payload: { projectId, title: 'Task', userId: 'bob' } },
  ]) {
    const result = await writer.callTool({
      name: 'apply_coop_command',
      arguments: { ...args, command },
    });
    assert.equal(result.isError, true, command.op);
  }
  assert.equal(f.commands.length, 0);
});

await test('stateless requests isolate principals even with identical message IDs and enforce token revocation', async (t) => {
  const f = await fixture(t);
  const read = (id) => ({
    jsonrpc: '2.0',
    id: 7,
    method: 'tools/call',
    params: { name: 'get_private_workspace', arguments: { id } },
  });
  const [aliceResponse, bobResponse] = await Promise.all([
    f.post(read(aliceCoop)),
    f.post(read(bobCoop), { authorization: 'Bearer bob-read' }),
  ]);
  assert.equal(aliceResponse.headers.get('mcp-session-id'), null);
  assert.equal(
    (await aliceResponse.json()).result.structuredContent.data.owner,
    'alice',
  );
  assert.equal(
    (await bobResponse.json()).result.structuredContent.data.owner,
    'bob',
  );
  const denied = await f.post(read(aliceCoop), {
    authorization: 'Bearer bob-read',
  });
  assert.equal((await denied.json()).result.isError, true);
  const client = await f.connect('bob-read');
  f.tokens.delete('bob-read');
  await assert.rejects(client.listTools(), /401|Unauthorized|token/i);
});

await test('hosted MCP rejects browser cookies, wrong scope/origin, invalid JSON, sessions and oversized requests', async (t) => {
  const f = await fixture(t);
  const message = { jsonrpc: '2.0', id: 1, method: 'tools/list' };
  for (const [headers, status] of [
    [{ origin: 'https://evil.example' }, 403],
    [{ origin: 'null' }, 403],
    [{ authorization: '', cookie: 'session=valid' }, 401],
    [{ authorization: 'Bearer missing' }, 401],
    [{ authorization: 'Bearer cookie-session' }, 401],
    [{ authorization: 'Bearer app-only' }, 403],
    [{ 'mcp-session-id': 'another-user-session' }, 400],
    [{ 'content-type': 'text/plain' }, 415],
  ]) {
    const response = await f.post(message, headers);
    assert.equal(response.status, status, JSON.stringify(headers));
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    await response.text();
  }
  assert.equal(
    (await f.post(message, { origin: 'https://vergecommon.com' })).status,
    200,
  );
  assert.equal((await f.post('{')).status, 400);
  assert.equal((await f.post([message])).status, 400);
  assert.equal((await f.post(' '.repeat(100_001))).status, 413);
  const get = await fetch(f.endpoint, {
    headers: { accept: 'text/event-stream' },
  });
  assert.equal(get.status, 405);
  assert.equal(get.headers.get('allow'), 'POST');
  const metadata = mcpDiscovery();
  assert.equal(metadata.endpoint, 'https://vergecommon.com/mcp');
  assert.equal(metadata.authentication.oauthSupported, false);
});

await test('streamed bodies are bounded without trusting content length and duplicate bearer headers are rejected', async (t) => {
  const f = await fixture(t);
  const streamed = await fetch(f.endpoint, {
    method: 'POST',
    headers: {
      authorization: 'Bearer alice-write',
      accept: 'application/json, text/event-stream',
      'content-type': 'application/json',
    },
    body: new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(' '.repeat(60_000)));
        controller.enqueue(new TextEncoder().encode(' '.repeat(60_000)));
        controller.close();
      },
    }),
    duplex: 'half',
  });
  assert.equal(streamed.status, 413);
  await streamed.text();
  const status = await new Promise((resolve, reject) => {
    const req = request(
      f.endpoint,
      {
        method: 'POST',
        headers: [
          'Host',
          f.endpoint.host,
          'Authorization',
          'Bearer alice-write',
          'Authorization',
          'Bearer bob-read',
          'Content-Type',
          'application/json',
        ],
      },
      (res) => {
        res.resume();
        res.once('end', () => resolve(res.statusCode));
      },
    );
    req.once('error', reject);
    req.end('{}');
  });
  assert.equal(status, 401);
});

await test('anonymous hosted callers get only the public tools, behind the limiter, and bad credentials never downgrade', async (t) => {
  let allowed = true;
  const limited = [];
  const f = await fixture(t, {
    allowAnonymous: true,
    limitAnonymous: (req) => {
      limited.push(req.headers.authorization);
      return allowed;
    },
    woodland: true,
  });
  const client = new Client({ name: 'anonymous-test', version: '1' });
  await client.connect(new StreamableHTTPClientTransport(f.endpoint));
  t.after(() => client.close());
  const names = (await client.listTools()).tools
    .map((tool) => tool.name)
    .sort();
  assert.deepEqual(names, [
    'example_pooling_draft',
    'get_public_coop',
    'list_public_coops',
    'prepare_pooling_draft',
    'vergecommon_capabilities',
  ]);
  const capability = await client.callTool({
    name: 'vergecommon_capabilities',
    arguments: {},
  });
  assert.equal(
    capability.structuredContent.access,
    'public_read_and_local_planning',
  );
  assert.match(capability.structuredContent.note, /Anonymous hosted access/);
  const coops = await client.callTool({
    name: 'list_public_coops',
    arguments: {},
  });
  assert.notEqual(coops.isError, true);
  const privateCall = await client.callTool({
    name: 'get_private_workspace',
    arguments: { id: aliceCoop },
  });
  assert.equal(privateCall.isError, true);
  assert.ok(limited.length > 0);
  assert.ok(limited.every((value) => value === undefined));

  const message = { jsonrpc: '2.0', id: 1, method: 'tools/list' };
  const anonymousPost = (headers = {}) =>
    fetch(f.endpoint, {
      method: 'POST',
      headers: {
        accept: 'application/json, text/event-stream',
        'content-type': 'application/json',
        ...headers,
      },
      body: JSON.stringify(message),
    });
  // Any credential that is present but bad is refused, never served anonymously.
  for (const [headers, status] of [
    [{ authorization: '' }, 401],
    [{ authorization: 'Basic abc' }, 401],
    [{ authorization: 'Bearer missing' }, 401],
    [{ authorization: 'Bearer cookie-session' }, 401],
    [{ authorization: 'Bearer app-only' }, 403],
    [{ origin: 'https://evil.example' }, 403],
    [{ 'mcp-session-id': 'another-user-session' }, 400],
    [{ 'content-type': 'text/plain' }, 415],
  ]) {
    const response = await anonymousPost(headers);
    assert.equal(response.status, status, JSON.stringify(headers));
    await response.text();
  }
  // A valid token still gets the private tools on the same handler.
  const member = await f.connect('alice-write');
  assert.equal((await member.listTools()).tools.length, 9);
  allowed = false;
  const throttled = await anonymousPost();
  assert.equal(throttled.status, 429);
  assert.equal(throttled.headers.get('retry-after'), '60');
  await throttled.text();
});

await test('anonymous hosted access is off by default and needs a limiter', async (t) => {
  const f = await fixture(t);
  const response = await fetch(f.endpoint, {
    method: 'POST',
    headers: {
      accept: 'application/json, text/event-stream',
      'content-type': 'application/json',
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
  });
  assert.equal(response.status, 401);
  await response.text();
  assert.throws(
    () =>
      createHttpHandler({
        authenticate: async () => null,
        allowAnonymous: true,
      }),
    /rate limiter/,
  );
  assert.equal(mcpDiscovery().authentication.anonymousPublicTools, true);
});

// --- Protocol version settling and the browser page (fix/mcp-version-and-page) ---
// V1 a well-formed date newer than the SDK's latest is settled to the latest.
// V2 malformed, too long, or older-than-supported values still get 400.
// V3 every supported value passes through untouched.
// V4 initialize still negotiates in the body.
// P1 GET/HEAD that is not an SSE probe gets the page (text/html) or discovery JSON.
// P2 an SSE GET and DELETE stay 405; a foreign Origin stays 403; a bad bearer stays 401.
const listTools = (f, version, headers = {}) =>
  f.post(
    { jsonrpc: '2.0', id: 1, method: 'tools/list' },
    { 'mcp-protocol-version': version, ...headers },
  );

await test('V1-V4 newer protocol versions are settled to the latest supported one; others are unchanged', async (t) => {
  const { LATEST_PROTOCOL_VERSION, SUPPORTED_PROTOCOL_VERSIONS } = await import(
    '@modelcontextprotocol/sdk/types.js'
  );
  assert.equal(LATEST_PROTOCOL_VERSION, '2025-11-25');
  const stats = createMcpStats();
  const f = await fixture(t, { stats, statsClient: () => 'v' });
  const newer = await listTools(f, '2026-06-30');
  assert.equal(newer.status, 200);
  assert.equal(newer.headers.get('mcp-protocol-version'), LATEST_PROTOCOL_VERSION);
  assert.ok((await newer.json()).result.tools.length > 0);
  for (const version of ['garbage', '2023-01-01', 'x'.repeat(40), '2026-6-30', '2026-06-30T00:00']) {
    const refused = await listTools(f, version);
    assert.equal(refused.status, 400, version);
    assert.match((await refused.json()).error.message, /unsupported protocol version/i);
    assert.equal(refused.headers.get('mcp-protocol-version'), null);
  }
  for (const version of SUPPORTED_PROTOCOL_VERSIONS) {
    const ok = await listTools(f, version);
    assert.equal(ok.status, 200, version);
    assert.equal(ok.headers.get('mcp-protocol-version'), null, version);
    await ok.text();
  }
  const init = await f.post({
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: {
      protocolVersion: '2026-06-30',
      capabilities: {},
      clientInfo: { name: 'future', version: '1' },
    },
  });
  assert.equal((await init.json()).result.protocolVersion, LATEST_PROTOCOL_VERSION);
});

await test('settleProtocolVersion rewrites every header copy, in headers and rawHeaders', () => {
  const set = {};
  const req = {
    headers: { 'mcp-protocol-version': '2030-01-01' },
    rawHeaders: ['MCP-Protocol-Version', '2030-01-01', 'Host', 'x', 'mcp-protocol-version', '2030-01-01'],
  };
  assert.equal(settleProtocolVersion(req, { setHeader: (k, v) => (set[k] = v) }), true);
  assert.equal(req.headers['mcp-protocol-version'], '2025-11-25');
  assert.deepEqual(req.rawHeaders, ['Host', 'x', 'MCP-Protocol-Version', '2025-11-25']);
  assert.deepEqual(set, { 'MCP-Protocol-Version': '2025-11-25' });
  for (const value of [undefined, '2025-06-18', '2023-01-01', 'garbage', '2030-01-01, 2030-01-01']) {
    const other = { headers: { 'mcp-protocol-version': value }, rawHeaders: [] };
    assert.equal(settleProtocolVersion(other), false, String(value));
    assert.equal(other.headers['mcp-protocol-version'], value);
  }
});

await test('P1-P2 a browser visit gets a static page or discovery JSON; SSE probes, DELETE, origin and token rules are unchanged', async (t) => {
  const f = await fixture(t);
  const html = await fetch(f.endpoint, { headers: { accept: 'text/html,application/xhtml+xml,*/*;q=0.8' } });
  assert.equal(html.status, 200);
  assert.equal(html.headers.get('content-type'), 'text/html; charset=utf-8');
  assert.equal(html.headers.get('cache-control'), 'public, max-age=300');
  assert.equal(
    html.headers.get('content-security-policy'),
    "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'",
  );
  assert.equal(html.headers.get('x-content-type-options'), 'nosniff');
  const page = await html.text();
  assert.doesNotMatch(page, /<script|src=|<link|<img|@import|url\(/i);
  assert.match(page, /https:\/\/vergecommon\.com\/mcp/);
  assert.match(page, /need no token/);
  assert.match(page, /href="https:\/\/vergecommon\.com\/"/);
  assert.match(page, /blob\/main\/mcp\/README\.md/);
  assert.equal(page, mcpBrowserPage('https://vergecommon.com'));
  for (const headers of [{ accept: 'application/json' }, { accept: '*/*' }, {}]) {
    const json = await new Promise((resolve, reject) => {
      const req = request(f.endpoint, { method: 'GET', headers }, (res) => {
        let body = '';
        res.on('data', (c) => (body += c));
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
      });
      req.on('error', reject);
      req.end();
    });
    assert.equal(json.status, 200, JSON.stringify(headers));
    assert.equal(json.headers['content-type'], 'application/json');
    assert.deepEqual(JSON.parse(json.body), mcpDiscovery('https://vergecommon.com'));
  }
  const head = await fetch(f.endpoint, { method: 'HEAD', headers: { accept: 'text/html' } });
  assert.equal(head.status, 200);
  assert.equal(head.headers.get('content-type'), 'text/html; charset=utf-8');
  assert.equal(await head.text(), '');
  for (const { method, headers } of [
    { method: 'GET', headers: { accept: 'text/event-stream' } },
    { method: 'GET', headers: { accept: 'text/html, text/event-stream' } },
    { method: 'DELETE', headers: {} },
  ]) {
    const refused = await fetch(f.endpoint, { method, headers });
    assert.equal(refused.status, 405, JSON.stringify({ method, headers }));
    assert.equal(refused.headers.get('allow'), 'POST');
    await refused.text();
  }
  const foreign = await fetch(f.endpoint, {
    headers: { accept: 'text/html', origin: 'https://evil.example' },
  });
  assert.equal(foreign.status, 403);
  await foreign.text();
  const badToken = await listTools(f, '2026-06-30', { authorization: 'Bearer missing' });
  assert.equal(badToken.status, 401);
  await badToken.text();
});

await test('D8 server/discover answers token callers the same, and a bad token is still 401', async (t) => {
  const f = await fixture(t);
  const message = {
    jsonrpc: '2.0',
    id: 1,
    method: 'server/discover',
    params: { _meta: { 'io.modelcontextprotocol/protocolVersion': '2026-07-28' } },
  };
  const ok = await f.post(message, { 'mcp-protocol-version': '2026-07-28' });
  assert.equal(ok.status, 200);
  const body = await ok.json();
  assert.deepEqual(body.result.supportedVersions, ['2026-07-28', ...SUPPORTED_PROTOCOL_VERSIONS]);
  assert.deepEqual(body.result.capabilities, { tools: {}, resources: {}, prompts: {} });
  assert.equal(body.result.ttlMs, 300000);
  assert.equal(body.result.cacheScope, 'public');
  for (const authorization of ['Bearer missing', 'Bearer app-only']) {
    const refused = await f.post(message, { authorization });
    assert.ok([401, 403].includes(refused.status), authorization);
    await refused.text();
  }
  // Anonymous access stays off unless the integration opts in.
  const anonymous = await fetch(f.endpoint, {
    method: 'POST',
    headers: { accept: 'application/json', 'content-type': 'application/json' },
    body: JSON.stringify(message),
  });
  assert.equal(anonymous.status, 401);
  await anonymous.text();
});
