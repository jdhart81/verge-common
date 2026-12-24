/**
 * MCP revision 2026-07-28 ("modern") requests on the hosted endpoint.
 *
 * MP1 A request is modern only when its _meta names version 2026-07-28 and
 *     carries a clientCapabilities object. Every other request is answered
 *     exactly as before by the SDK transport.
 * MP2 Same tools, same access. This runs after the Origin, token, rate-limit,
 *     session, content-type and size checks, on the same per-request server.
 * MP3 Results carry resultType and the server's name in _meta; lists and
 *     server/discover also carry ttlMs and cacheScope.
 * MP4 Headers that are missing or disagree with the body are refused: 400, -32020.
 * MP5 A method this server does not have, or that the revision removed, is 404
 *     with -32601. Nothing from the request is echoed except its id.
 */
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';

export const MODERN_VERSION = '2026-07-28';
const META = 'io.modelcontextprotocol/';
const LISTS = new Set([
  'tools/list',
  'resources/list',
  'resources/templates/list',
  'prompts/list',
]);
const METHODS = new Set([...LISTS, 'server/discover', 'tools/call']);

const isObject = (value) =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);

/** MP1. */
export function isModernRequest(body) {
  const meta = body?.params?._meta;
  return (
    isObject(meta) &&
    meta[`${META}protocolVersion`] === MODERN_VERSION &&
    isObject(meta[`${META}clientCapabilities`])
  );
}

function headerValue(value) {
  if (typeof value !== 'string') return undefined;
  const encoded = /^=\?base64\?([A-Za-z0-9+/]*={0,2})\?=$/.exec(value);
  return encoded ? Buffer.from(encoded[1], 'base64').toString('utf8') : value;
}

/** MP4: true when the mirrored headers agree with the body. */
export function headersMatch(headers, body) {
  if (headers['mcp-protocol-version'] !== MODERN_VERSION) return false;
  if (headers['mcp-method'] !== body.method) return false;
  return (
    body.method !== 'tools/call' ||
    headerValue(headers['mcp-name']) === body.params.name
  );
}

function send(res, status, message) {
  const text = JSON.stringify(message);
  res.writeHead(status, {
    'content-type': 'application/json',
    'content-length': Buffer.byteLength(text),
    'mcp-protocol-version': MODERN_VERSION,
  });
  res.end(text);
}

const failure = (id, code, message) => ({
  jsonrpc: '2.0',
  id,
  error: { code, message },
});

/** MP3. `execution` belongs to the 2025-11-25 task fields, which are gone. */
export function modernResult(method, result, serverInfo) {
  const shaped = {
    ...result,
    resultType: 'complete',
    _meta: { ...result._meta, [`${META}serverInfo`]: serverInfo },
  };
  if (LISTS.has(method)) {
    shaped.ttlMs = 0;
    shaped.cacheScope = 'private';
  }
  if (method === 'tools/list')
    shaped.tools = result.tools.map(
      ({ execution: _execution, ...tool }) => tool,
    );
  return shaped;
}

/** Answers one modern request on `server`, a fresh McpServer for this request. */
export async function answerModern({ server, req, res, body, serverInfo }) {
  const { id, method } = body;
  if (id === undefined) {
    // The revision defines no client notification over HTTP; none has an effect here.
    res.writeHead(202).end();
    return;
  }
  if (
    body.jsonrpc !== '2.0' ||
    typeof method !== 'string' ||
    !(typeof id === 'string' || Number.isInteger(id))
  )
    return send(res, 400, failure(null, -32600, 'Invalid request.'));
  if (!headersMatch(req.headers, body))
    return send(
      res,
      400,
      failure(
        id,
        -32020,
        'Header mismatch: MCP-Protocol-Version, Mcp-Method and Mcp-Name must match the request body.',
      ),
    );
  if (!METHODS.has(method))
    return send(res, 404, failure(id, -32601, 'Method not found'));

  const [client, own] = InMemoryTransport.createLinkedPair();
  const reply = new Promise((resolve, reject) => {
    client.onmessage = (message) => {
      if (message.id === id && !message.method) resolve(message);
    };
    client.onclose = () => reject(new Error('MCP server closed.'));
  });
  reply.catch(() => {});
  await server.connect(own);
  await client.start();
  await client.send({ jsonrpc: '2.0', id, method, params: body.params });
  const message = await reply;
  if (message.error) return send(res, 200, message);
  return send(res, 200, {
    jsonrpc: '2.0',
    id,
    result: modernResult(method, message.result, serverInfo),
  });
}
