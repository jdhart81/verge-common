// Privacy-preserving usage counts for the hosted MCP endpoint.
//
// Invariants (tests/mcp-stats.test.mjs checks each):
// - Only aggregate counts per UTC day are kept: requests, JSON-RPC methods,
//   tools/call per known tool, errors, rate-limited requests, and the
//   anonymous / token-bearing split.
// - Distinct clients are counted with a keyed hash of the network client key
//   under a random salt that exists only in memory and is replaced every UTC
//   day. Neither the salt, the hashes, the client key, an IP address, a token,
//   tool arguments nor tool results are ever written to disk or returned.
// - Only the aggregate counts are persisted, to one small JSON file written
//   atomically (temporary file, then rename). The last 90 days are kept.
// - A missing, unreadable or read-only data directory falls back to memory.
// - Recording never throws, so counting can never fail or change a request.
// - Each day's error_kinds has exactly the fixed ERROR_KINDS keys and sums to
//   that day's errors. A kind is chosen by the server from its own status codes
//   and messages (mcp/http.mjs); an unknown kind, or none, counts as "other".
//   Days saved before error kinds existed fold their errors into "other".
// - method_detail counts only the fixed DETAIL_METHODS names. Any other method
//   a client sends is not named anywhere: no client-chosen string reaches the
//   file or /mcp/stats.
// - adjustments counts only the fixed ADJUSTMENTS names: requests the server
//   repaired before the SDK saw them (a newer protocol version settled to the
//   latest supported one, an Accept header completed). The values themselves
//   (version strings, Accept values) are never counted or kept.
// - method_detail.http_get_page counts GETs answered with the browser page or
//   discovery JSON; it is a subset of http_get, which still counts every GET.
// - method_detail.http_get_sse_probe counts GETs whose Accept asks for
//   text/event-stream, answered 405 (no SSE stream offered). Also a subset of
//   http_get. From the release that added it, these probes are not errors;
//   days counted before then keep them under method_not_allowed.
import { createHmac, randomBytes } from 'node:crypto';
import { readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

export const KEEP_DAYS = 90;
export const REPORT_DAYS = 30;
export const STATS_FILE = 'mcp-stats.json';
// Every tool the hosted server can register. Any other name a client sends is
// counted as "other", so client-chosen strings never reach the file.
export const KNOWN_TOOLS = Object.freeze([
  'vergecommon_capabilities',
  'list_public_coops',
  'get_public_coop',
  'example_pooling_draft',
  'prepare_pooling_draft',
  'list_my_workspaces',
  'get_private_workspace',
  'check_woodland_plan',
  'analyze_woodland_spine',
  'apply_coop_command',
]);
const METHODS = ['initialize', 'tools/list', 'tools/call'];
// Why a request failed, as the server classified it. Fixed keys, in this order.
export const ERROR_KINDS = Object.freeze([
  'method_not_allowed',
  'not_acceptable',
  'unsupported_protocol_version',
  'session_id_sent',
  'bad_json',
  'too_large',
  'wrong_content_type',
  'method_not_found',
  'unknown_tool',
  'invalid_params',
  'tool_error',
  'internal_error',
  'unauthorized',
  'other',
]);
// Methods (and HTTP verbs) counted one by one inside other_methods.
export const DETAIL_METHODS = Object.freeze([
  'notifications/initialized',
  'ping',
  'resources/list',
  'resources/templates/list',
  'prompts/list',
  'logging/setLevel',
  'http_get',
  'http_delete',
  'http_get_page',
  // Standard MCP client requests this server does not implement (it answers
  // -32601). Counted under these exact names only, so method_not_found can be
  // traced to a spec feature without keeping any client-chosen string.
  'completion/complete',
  'resources/subscribe',
  'resources/unsubscribe',
  'tasks/get',
  'tasks/result',
  'tasks/list',
  'tasks/cancel',
  // MCP 2026-07-28. server/discover is answered (with the versions this server
  // speaks); subscriptions/listen is not, since 2026-07-28 is not advertised.
  'server/discover',
  'subscriptions/listen',
  // A GET asking for an SSE stream (Accept: text/event-stream). It is answered
  // 405 as the transport spec requires and counted here, not as an error. A
  // subset of http_get.
  'http_get_sse_probe',
]);
// Requests the server repaired before handing them to the SDK. Fixed keys.
export const ADJUSTMENTS = Object.freeze([
  'protocol_version_settled',
  'accept_completed',
]);
const zeros = (keys) => Object.fromEntries(keys.map((key) => [key, 0]));
// Bounds memory if the endpoint is flooded; beyond this the count is a floor.
const MAX_DAILY_CLIENTS = 50_000;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;

const count = (value) =>
  Number.isSafeInteger(value) && value >= 0 ? value : 0;

function emptyDay() {
  return {
    requests: 0,
    methods: { initialize: 0, 'tools/list': 0, 'tools/call': 0, other: 0 },
    tools: {},
    errors: 0,
    rate_limited: 0,
    anonymous: 0,
    token: 0,
    distinct_clients: 0,
    error_kinds: zeros(ERROR_KINDS),
    method_detail: zeros(DETAIL_METHODS),
    adjustments: zeros(ADJUSTMENTS),
  };
}

// Accept only the known shape from disk; anything else is dropped.
function cleanDay(value) {
  const day = emptyDay();
  if (!value || typeof value !== 'object') return day;
  for (const key of [
    'requests',
    'errors',
    'rate_limited',
    'anonymous',
    'token',
    'distinct_clients',
  ])
    day[key] = count(value[key]);
  for (const key of Object.keys(day.methods))
    day.methods[key] = count(value.methods?.[key]);
  for (const name of [...KNOWN_TOOLS, 'other']) {
    const n = count(value.tools?.[name]);
    if (n) day.tools[name] = n;
  }
  for (const key of ERROR_KINDS)
    day.error_kinds[key] = count(value.error_kinds?.[key]);
  for (const key of DETAIL_METHODS)
    day.method_detail[key] = count(value.method_detail?.[key]);
  for (const key of ADJUSTMENTS)
    day.adjustments[key] = count(value.adjustments?.[key]);
  // Keep error_kinds summing to errors: unclassified (older) errors are "other".
  const classified = ERROR_KINDS.reduce(
    (sum, key) => sum + day.error_kinds[key],
    0,
  );
  if (classified > day.errors) day.errors = classified;
  else day.error_kinds.other += day.errors - classified;
  return day;
}

const utcDay = (ms) => new Date(ms).toISOString().slice(0, 10);

export function createMcpStats({
  file = null,
  now = Date.now,
  salt = () => randomBytes(32),
  flushDelayMs = 30_000,
  log = (message) => console.error(message),
} = {}) {
  const days = new Map();
  let persisted = false;
  let warned = false;
  let timer = null;
  // Today's salt and hashed clients live only here, never on disk.
  let today = null;
  let todaySalt = null;
  let todayClients = new Set();
  let todayBase = 0;

  const warnOnce = (message) => {
    if (warned) return;
    warned = true;
    try {
      log(message);
    } catch {
      // Logging is best effort.
    }
  };

  if (file) {
    try {
      const saved = JSON.parse(readFileSync(file, 'utf8'));
      if (saved?.version === 1 && saved.days && typeof saved.days === 'object')
        for (const [key, value] of Object.entries(saved.days))
          if (DAY.test(key)) days.set(key, cleanDay(value));
    } catch (error) {
      // A missing file is a fresh start. Anything else (unreadable, corrupt)
      // starts from memory; the next successful write replaces the file.
      if (error?.code !== 'ENOENT')
        warnOnce('MCP usage counts could not be read; counting from zero.');
    }
  }

  const prune = (ms) => {
    const oldest = utcDay(ms - (KEEP_DAYS - 1) * DAY_MS);
    for (const key of days.keys()) if (key < oldest) days.delete(key);
  };

  const dayFor = (ms) => {
    const key = utcDay(ms);
    if (key !== today) {
      // A new UTC day: a fresh salt, and yesterday's hashes are dropped.
      today = key;
      todaySalt = salt();
      todayClients = new Set();
      todayBase = days.get(key)?.distinct_clients ?? 0;
      prune(ms);
    }
    if (!days.has(key)) days.set(key, emptyDay());
    return days.get(key);
  };

  const toFile = () => ({
    version: 1,
    note: 'Aggregate MCP request counts per UTC day. No addresses, tokens, client hashes, tool arguments or results.',
    days: Object.fromEntries([...days].sort(([a], [b]) => a.localeCompare(b))),
  });

  function flush() {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    if (!file) return false;
    const temporary = `${String(file)}.${String(process.pid)}.tmp`;
    try {
      writeFileSync(temporary, `${JSON.stringify(toFile())}\n`, {
        mode: 0o600,
      });
      renameSync(temporary, file);
      persisted = true;
      return true;
    } catch {
      try {
        rmSync(temporary, { force: true });
      } catch {
        // Nothing more to clean up.
      }
      persisted = false;
      warnOnce(
        'MCP usage counts cannot be saved to the data directory; keeping them in memory only.',
      );
      return false;
    }
  }

  const schedule = () => {
    if (!file || timer) return;
    timer = setTimeout(flush, flushDelayMs);
    timer.unref?.();
  };

  /**
   * Count one finished /mcp request. `client` is the rate-limit client key;
   * it is hashed in memory and discarded. Never throws.
   */
  function record({
    client,
    anonymous = false,
    method,
    tool,
    error = false,
    errorKind,
    rateLimited = false,
    detail,
    adjustments,
  } = {}) {
    try {
      const day = dayFor(now());
      day.requests += 1;
      if (anonymous) day.anonymous += 1;
      else day.token += 1;
      const known = METHODS.includes(method) ? method : 'other';
      day.methods[known] += 1;
      if (known === 'tools/call') {
        const name = KNOWN_TOOLS.includes(tool) ? tool : 'other';
        day.tools[name] = (day.tools[name] ?? 0) + 1;
      }
      if (error) {
        day.errors += 1;
        const kind = ERROR_KINDS.includes(errorKind) ? errorKind : 'other';
        day.error_kinds[kind] += 1;
      }
      // Only the fixed names are counted; anything else is not named at all.
      // detail may be one name or a list (a page GET is http_get and http_get_page).
      const details = (Array.isArray(detail) ? detail : [detail]).filter(
        (name) => DETAIL_METHODS.includes(name),
      );
      // A JSON-RPC method can only name a JSON-RPC key, never an http_* one.
      if (
        !details.length &&
        DETAIL_METHODS.includes(method) &&
        !String(method).startsWith('http_')
      )
        details.push(method);
      for (const name of new Set(details)) day.method_detail[name] += 1;
      if (Array.isArray(adjustments))
        for (const name of new Set(adjustments))
          if (ADJUSTMENTS.includes(name)) day.adjustments[name] += 1;
      if (rateLimited) day.rate_limited += 1;
      if (client !== undefined && todayClients.size < MAX_DAILY_CLIENTS) {
        todayClients.add(
          createHmac('sha256', todaySalt)
            .update(String(client))
            .digest('base64url')
            .slice(0, 22),
        );
        day.distinct_clients = todayBase + todayClients.size;
      }
      schedule();
    } catch {
      // Counting must never affect a request.
    }
  }

  /** Counts only, for the most recent `limit` UTC days that have any. */
  function snapshot(limit = REPORT_DAYS) {
    const ms = now();
    const oldest = utcDay(ms - (limit - 1) * DAY_MS);
    const rows = [...days]
      .filter(([key]) => key >= oldest && key <= utcDay(ms))
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, d]) => ({
        date,
        requests: d.requests,
        initialize: d.methods.initialize,
        tools_list: d.methods['tools/list'],
        tool_calls: { ...d.tools },
        other_methods: d.methods.other,
        errors: d.errors,
        rate_limited: d.rate_limited,
        anonymous: d.anonymous,
        token: d.token,
        distinct_clients: d.distinct_clients,
        error_kinds: { ...d.error_kinds },
        method_detail: { ...d.method_detail },
        adjustments: { ...d.adjustments },
      }));
    return {
      service: 'vergecommon',
      endpoint: '/mcp',
      generated: new Date(ms).toISOString(),
      window_days: limit,
      persisted,
      days: rows,
      note: 'Aggregate counts per UTC day. other_methods includes requests refused before their method was read (for example rate limited). Distinct clients use a daily in-memory salt and can over-count after a restart. No addresses, tokens, tool arguments or results are kept.',
    };
  }

  // Write once at start so a read-only or missing directory is found (and
  // reported) before the first request, not after.
  if (file) flush();

  return {
    record,
    snapshot,
    flush,
    close: flush,
    get persisted() {
      return persisted;
    },
  };
}

/**
 * The hosted server's counter: on unless VERGE_MCP_STATS=0, persisted under
 * the data directory (the writable /data mount in the container).
 */
export function mcpStatsFromEnv({
  env = process.env,
  dataDir,
  ...options
} = {}) {
  if (env.VERGE_MCP_STATS === '0') return null;
  return createMcpStats({
    file: dataDir ? resolve(dataDir, STATS_FILE) : null,
    ...options,
  });
}
