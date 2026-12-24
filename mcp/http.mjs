import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import {
  LATEST_PROTOCOL_VERSION,
  SUPPORTED_PROTOCOL_VERSIONS,
} from '@modelcontextprotocol/sdk/types.js';
import { answerModern, isModernRequest } from './modern.mjs';
import { SERVER_INFO, createServer, serviceOrigin } from './server.mjs';

const MAX_REQUEST_BYTES = 100_000;

export function mcpDiscovery(origin = 'https://vergecommon.com') {
  const base = serviceOrigin(origin);
  return {
    name: 'VergeCommon',
    endpoint: `${base}/mcp`,
    transport: 'streamable-http',
    authentication: {
      type: 'bearer-api-token',
      requiredScope: 'mcp:read',
      anonymousPublicTools: true,
      optionalScope: 'mcp:write',
      oauthSupported: false,
      instructions:
        'Public discovery and planning tools need no token. For private co-op tools, sign in to VergeCommon, create a personal agent token, and supply it in the Authorization: Bearer header. Revoke it from your account when finished.',
    },
    documentation:
      'https://github.com/jdhart81/verge-common/blob/main/mcp/README.md',
    boundaries:
      'Agent access follows current co-op membership. Financial/legal approvals, role changes, credit issuance and payment execution are unavailable.',
  };
}

function reject(res, status, message, headers = {}) {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'private, no-store',
    'x-content-type-options': 'nosniff',
    ...headers,
  });
  res.end(
    JSON.stringify({
      jsonrpc: '2.0',
      error: { code: -32000, message },
      id: null,
    }),
  );
}

const MAX_COUNTED_RESPONSE_BYTES = 1_100_000;

/**
 * Why a request failed, for the usage counter (mcp/stats.mjs ERROR_KINDS). It
 * reads only what this server itself sent: the HTTP status and the JSON-RPC
 * error code and message of the reply. Nothing a client chose is returned.
 */
export function errorKind(status, reply) {
  const error = reply?.error;
  const message = String(error?.message ?? '');
  const code = error?.code;
  if (status === 401) return 'unauthorized';
  if (status === 403)
    return /mcp:read|token/i.test(message) ? 'unauthorized' : 'other';
  if (status === 405) return 'method_not_allowed';
  if (status === 406) return 'not_acceptable';
  if (status === 413) return 'too_large';
  if (status === 415) return 'wrong_content_type';
  if (status >= 500) return 'internal_error';
  if (status === 400) {
    if (/unsupported protocol version/i.test(message))
      return 'unsupported_protocol_version';
    if (/session id/i.test(message)) return 'session_id_sent';
    if (/invalid json|parse error/i.test(message) || code === -32700)
      return 'bad_json';
    return 'other';
  }
  if (status >= 400) return 'other';
  if (error) {
    if (code === -32601) return 'method_not_found';
    if (/tool .* not found|unknown tool/i.test(message)) return 'unknown_tool';
    if (code === -32602) return 'invalid_params';
    if (code === -32700) return 'bad_json';
    if (code === -32603) return 'internal_error';
    return 'other';
  }
  if (reply?.result?.isError === true) {
    const text = (reply.result.content ?? [])
      .map((c) => (typeof c?.text === 'string' ? c.text : ''))
      .join(' ');
    if (/tool .* not found|unknown tool/i.test(text)) return 'unknown_tool';
    if (/input validation error|invalid arguments/i.test(text))
      return 'invalid_params';
    return 'tool_error';
  }
  return 'other';
}

// Clients that ask only for JSON (or say nothing) are answered in JSON. The
// SDK insists on both types even though this endpoint never streams, so the
// header is completed here; any other Accept (text/html) still gets 406.
const BOTH = 'application/json, text/event-stream';
export function completeAccept(req) {
  const accept = req.headers.accept;
  const value = typeof accept === 'string' ? accept.trim() : '';
  const json = /application\/json/i.test(value);
  const stream = /text\/event-stream/i.test(value);
  if (!(value === '' || value === '*/*' || (json && !stream))) return false;
  req.headers.accept = BOTH;
  const raw = req.rawHeaders;
  for (let i = raw.length - 2; i >= 0; i -= 2)
    if (String(raw[i]).toLowerCase() === 'accept') raw.splice(i, 2);
  raw.push('Accept', BOTH);
  return true;
}

// The SDK refuses (400) any MCP-Protocol-Version header it does not list. On a
// stateless endpoint every request stands alone, so a client on a newer spec is
// refused on tools/list and tools/call even though initialize already settles
// it on the latest version. A well-formed date later than the latest supported
// version is settled down to the latest, the same as initialize; the client is
// told through the response header. Anything else (absent, supported, older
// than supported, malformed, too long) is left for the SDK to answer as before.
const PROTOCOL_HEADER = 'mcp-protocol-version';
const PROTOCOL_DATE = /^\d{4}-\d{2}-\d{2}$/;
export function settleProtocolVersion(req, res) {
  const value = req.headers[PROTOCOL_HEADER];
  if (typeof value !== 'string') return false;
  if (SUPPORTED_PROTOCOL_VERSIONS.includes(value)) return false;
  if (value.length > 32 || !PROTOCOL_DATE.test(value)) return false;
  if (!(value > LATEST_PROTOCOL_VERSION)) return false;
  req.headers[PROTOCOL_HEADER] = LATEST_PROTOCOL_VERSION;
  const raw = req.rawHeaders;
  for (let i = raw.length - 2; i >= 0; i -= 2)
    if (String(raw[i]).toLowerCase() === PROTOCOL_HEADER) raw.splice(i, 2);
  raw.push('MCP-Protocol-Version', LATEST_PROTOCOL_VERSION);
  res?.setHeader('MCP-Protocol-Version', LATEST_PROTOCOL_VERSION);
  return true;
}

const escapeHtml = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        c
      ],
  );

/** The short static page a person sees when they open /mcp in a browser. */
export function mcpBrowserPage(origin = 'https://vergecommon.com') {
  const meta = mcpDiscovery(origin);
  const endpoint = escapeHtml(meta.endpoint);
  const home = escapeHtml(`${serviceOrigin(origin)}/`);
  const docs = escapeHtml(meta.documentation);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>VergeCommon MCP endpoint</title>
<style>
body{font:16px/1.5 system-ui,-apple-system,Segoe UI,sans-serif;max-width:40rem;margin:3rem auto;padding:0 1.25rem;color:#1d2b22;background:#f7f8f4}
h1{font-size:1.5rem;margin:0 0 .75rem}
code,pre{font:14px/1.45 ui-monospace,SFMono-Regular,Menlo,monospace;background:#e9ede4;border-radius:6px}
code{padding:.1rem .3rem}
pre{padding:.85rem 1rem;overflow-x:auto}
a{color:#2f6b3f}
</style>
</head>
<body>
<main>
<h1>VergeCommon MCP endpoint</h1>
<p>This address is VergeCommon's Model Context Protocol endpoint for AI agents. It is not a web page to browse: agents connect to it over Streamable HTTP with POST requests.</p>
<p>Endpoint: <code>${endpoint}</code></p>
<p>The public discovery and planning tools need no token. Private co-op tools need a personal agent token sent as <code>Authorization: Bearer &lt;token&gt;</code>.</p>
<p>Example client configuration (field names vary by client):</p>
<pre>{ "mcpServers": {
    "vergecommon": {
      "type": "http", "url": "${endpoint}" }
} }</pre>
<p><a href="${home}">VergeCommon home</a> · <a href="${docs}">MCP guide on GitHub</a></p>
</main>
</body>
</html>
`;
}

const PAGE_POLICY =
  "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'";

// GET/HEAD from a person or link checker (anything but an SSE probe) gets the
// page or the discovery JSON. Returns false when the request is not one.
function answerVisit(req, res, base) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return false;
  const accept =
    typeof req.headers.accept === 'string' ? req.headers.accept : '';
  if (/text\/event-stream/i.test(accept)) return false;
  if (/text\/html/i.test(accept)) {
    res.writeHead(200, {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'public, max-age=300',
      'content-security-policy': PAGE_POLICY,
      'x-content-type-options': 'nosniff',
    });
    res.end(req.method === 'HEAD' ? undefined : mcpBrowserPage(base));
    return true;
  }
  res.writeHead(200, {
    'content-type': 'application/json',
    'cache-control': 'public, max-age=300',
    'x-content-type-options': 'nosniff',
  });
  res.end(
    req.method === 'HEAD' ? undefined : JSON.stringify(mcpDiscovery(base)),
  );
  return true;
}

// Watches one request for the usage counter without touching its response:
// res.end is passed exactly what it was given, and the body is only parsed
// after the response has closed. Any failure here is swallowed.
function watchRequest(stats, statsClient, req, res, anonymous) {
  const seen = { adjustments: [] };
  let client;
  const sent = [];
  let sentBytes = 0;
  try {
    client = statsClient(req);
  } catch {
    client = undefined;
  }
  // Keep a copy of what was sent, up to a bound, for the outcome only.
  const keep = (chunk) => {
    let copy;
    if (typeof chunk === 'string') copy = Buffer.from(chunk);
    else if (chunk instanceof Uint8Array)
      copy = Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength);
    else return;
    sentBytes += copy.length;
    if (sentBytes <= MAX_COUNTED_RESPONSE_BYTES) sent.push(Buffer.from(copy));
  };
  try {
    const { write, end } = res;
    res.write = function (chunk, ...rest) {
      try {
        keep(chunk);
      } catch {
        // Copying is best effort.
      }
      return write.call(this, chunk, ...rest);
    };
    res.end = function (chunk, ...rest) {
      try {
        keep(chunk);
      } catch {
        // Copying is best effort.
      }
      return end.call(this, chunk, ...rest);
    };
  } catch {
    // Without the body, JSON-RPC and tool errors are not counted.
  }
  res.once('close', () => {
    setImmediate(() => {
      try {
        // An SSE probe answered 405 is the spec-normal reply, not a failure.
        const probe =
          seen.sseProbe === true &&
          res.statusCode === 405 &&
          res.writableFinished;
        let error = !probe && (res.statusCode >= 400 || !res.writableFinished);
        let reply;
        if (sent.length && sentBytes <= MAX_COUNTED_RESPONSE_BYTES) {
          try {
            reply = JSON.parse(Buffer.concat(sent).toString('utf8'));
            if (!error && !probe)
              error = Boolean(reply?.error) || reply?.result?.isError === true;
          } catch {
            // Not JSON (or a stream): counted by status only.
          }
        }
        stats.record({
          client,
          anonymous,
          method: seen.method,
          tool: seen.tool,
          error,
          errorKind: error
            ? res.writableFinished
              ? errorKind(res.statusCode, reply)
              : 'other'
            : undefined,
          rateLimited: res.statusCode === 429,
          detail:
            req.method === 'GET'
              ? seen.page
                ? ['http_get', 'http_get_page']
                : probe
                  ? ['http_get', 'http_get_sse_probe']
                  : 'http_get'
              : req.method === 'DELETE'
                ? 'http_delete'
                : undefined,
          adjustments: seen.adjustments,
        });
      } catch {
        // Counting never affects a request.
      }
    });
  });
  return seen;
}

async function readBody(req) {
  const declared = Number(req.headers['content-length'] ?? 0);
  if (
    !Number.isSafeInteger(declared) ||
    declared < 0 ||
    declared > MAX_REQUEST_BYTES
  )
    throw Object.assign(new Error('Request too large.'), { status: 413 });
  let size = 0;
  const chunks = [];
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > MAX_REQUEST_BYTES)
      throw Object.assign(new Error('Request too large.'), { status: 413 });
    chunks.push(chunk);
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!value || typeof value !== 'object' || Array.isArray(value))
      throw new Error('A JSON-RPC object is required.');
    return value;
  } catch {
    throw Object.assign(new Error('Invalid JSON.'), { status: 400 });
  }
}

/**
 * Stateless Node IncomingMessage/ServerResponse handler. Authentication runs on
 * every request, including initialize, and must check token expiry/revocation.
 * The principal comes only from the supplied verifier, never client tool input.
 * Storage callbacks must enforce membership and use the normal command audit.
 */
export function createHttpHandler({
  origin = 'https://vergecommon.com',
  authenticate,
  readWorkspace,
  listWorkspaces,
  executeCommand,
  analyzeWoodland,
  previewWoodland,
  fetcher = fetch,
  woodland = false,
  // Anonymous callers (no Authorization header at all) get only the public
  // discovery and planning tools, the same set local stdio offers. Off unless
  // the integration opts in and supplies a limiter.
  allowAnonymous = false,
  limitAnonymous,
  // Optional usage counter (mcp/stats.mjs). It sees only the JSON-RPC method,
  // the tool name, the outcome, whether a credential was sent, and the client
  // key from statsClient, which it hashes and never stores.
  stats = null,
  statsClient = (req) => req.socket?.remoteAddress,
} = {}) {
  const base = serviceOrigin(origin);
  if (typeof authenticate !== 'function')
    throw new Error('Hosted MCP requires a token verifier.');
  if (allowAnonymous && typeof limitAnonymous !== 'function')
    throw new Error('Anonymous hosted MCP requires a rate limiter.');

  return async function handleMcp(req, res) {
    let seen = { adjustments: [] };
    if (stats)
      try {
        seen = watchRequest(
          stats,
          statsClient,
          req,
          res,
          !req.rawHeaders.some(
            (v, i) => i % 2 === 0 && v.toLowerCase() === 'authorization',
          ),
        );
      } catch {
        seen = { adjustments: [] };
      }
    res.setHeader('cache-control', 'private, no-store');
    res.setHeader('x-content-type-options', 'nosniff');
    if (req.headers.origin !== undefined && req.headers.origin !== base)
      return reject(res, 403, 'Origin is not allowed.');
    if (answerVisit(req, res, base)) {
      seen.page = true;
      return;
    }
    if (req.method !== 'POST') {
      // A GET that asks for an SSE stream: still 405 (this endpoint offers no
      // stream), but counted as a probe rather than an error.
      if (
        req.method === 'GET' &&
        /text\/event-stream/i.test(
          typeof req.headers.accept === 'string' ? req.headers.accept : '',
        )
      )
        seen.sseProbe = true;
      return reject(
        res,
        405,
        'This stateless MCP endpoint accepts POST requests.',
        { allow: 'POST' },
      );
    }
    // Browser sessions do not authorize agent access. Reject duplicate or
    // malformed credentials rather than letting different parsers disagree.
    const authorization = req.headers.authorization;
    const authorizationCount = req.rawHeaders.filter(
      (v, i) => i % 2 === 0 && v.toLowerCase() === 'authorization',
    ).length;
    // Only a request with no Authorization header at all may fall back to the
    // public tools; any malformed, duplicate, invalid or revoked credential is
    // still refused, so a bad token never silently downgrades.
    const anonymous = allowAnonymous && authorizationCount === 0;
    if (
      !anonymous &&
      (authorizationCount !== 1 ||
        typeof authorization !== 'string' ||
        authorization.length > 2048 ||
        !/^Bearer [A-Za-z0-9._~+/=-]+$/i.test(authorization))
    )
      return reject(res, 401, 'A personal agent bearer token is required.', {
        'www-authenticate': 'Bearer realm="VergeCommon MCP"',
      });
    let server;
    try {
      let privateAccess;
      if (anonymous) {
        if (!(await limitAnonymous(req)))
          return reject(
            res,
            429,
            'Too many anonymous requests. Wait a minute, or use a personal agent token.',
            { 'retry-after': '60' },
          );
      } else {
        const verified = await authenticate(req);
        if (!verified?.id || verified.kind !== 'token')
          return reject(
            res,
            401,
            'Agent token is invalid, expired, or revoked.',
            {
              'www-authenticate':
                'Bearer realm="VergeCommon MCP", error="invalid_token"',
            },
          );
        if (
          !Array.isArray(verified.scopes) ||
          !verified.scopes.includes('mcp:read')
        )
          return reject(res, 403, 'The agent token requires mcp:read.', {
            'www-authenticate':
              'Bearer error="insufficient_scope", scope="mcp:read"',
          });
        const principal = Object.freeze({
          ...verified,
          scopes: Object.freeze([...verified.scopes]),
        });
        privateAccess = {
          principal,
          readWorkspace,
          listWorkspaces,
          executeCommand,
          analyzeWoodland,
          previewWoodland,
        };
      }
      if (req.headers['mcp-session-id'] !== undefined)
        return reject(res, 400, 'This endpoint does not use MCP session IDs.');
      if (
        !/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] ?? '')
      )
        return reject(res, 415, 'Use application/json.');
      const body = await readBody(req);
      if (typeof body.method === 'string') seen.method = body.method;
      if (body.method === 'tools/call' && typeof body.params?.name === 'string')
        seen.tool = body.params.name;
      server = createServer({
        origin: base,
        fetcher,
        woodland,
        hostedPublic: anonymous,
        privateAccess,
      });
      // MCP 2026-07-28 (mcp/modern.mjs): same server and access, new envelope.
      if (isModernRequest(body)) {
        res.once('close', () => {
          void server.close();
        });
        await answerModern({
          server,
          req,
          res,
          body,
          serverInfo: SERVER_INFO,
        });
        return;
      }
      const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: undefined,
        enableJsonResponse: true,
      });
      // Each request has its own server, transport and principal. No state can
      // survive to another token's request, even with matching JSON-RPC IDs.
      res.once('close', () => {
        void server.close();
      });
      await server.connect(transport);
      if (completeAccept(req)) seen.adjustments.push('accept_completed');
      if (settleProtocolVersion(req, res))
        seen.adjustments.push('protocol_version_settled');
      await transport.handleRequest(req, res, body);
    } catch (error) {
      if (!res.headersSent) {
        // 429 (a command budget, for example) is passed through as 429, not 500.
        const status = [400, 401, 403, 413, 429].includes(error?.status)
          ? error.status
          : 500;
        reject(
          res,
          status,
          status === 500
            ? 'MCP request could not be completed.'
            : error.message,
          status === 413
            ? { connection: 'close' }
            : status === 429
              ? { 'retry-after': '60' }
              : {},
        );
      }
      await server?.close();
    }
  };
}
