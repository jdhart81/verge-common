// A count for every step of the try and the short start (lib/step-counts.mjs, SC1 to SC7).
// Synthetic data only, in an in-memory database.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Readable } from 'node:stream';
import { DatabaseSync } from 'node:sqlite';
import { STEP_DAILY_CAP, STEP_KEYS, STEP_MAX_BYTES, STEP_PATH, isStepKey, sendStep, stepGuard } from '../lib/step-counts.mjs';
import { FUNNEL_KEYS, funnelKey } from '../lib/viral-loop.mjs';
import { createValleyLinks } from '../self-hosted/valley-links.mjs';
import { weeklyCounts } from '../self-hosted/weekly-counts.mjs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const NOW = Date.parse('2026-12-14T12:00:00Z');
const db = () => {
  const d = new DatabaseSync(':memory:');
  d.exec(`CREATE TABLE workspaces (id TEXT PRIMARY KEY, state_json TEXT NOT NULL, visibility TEXT NOT NULL);
    CREATE TABLE users (id TEXT PRIMARY KEY, username TEXT, display_name TEXT, created_at INTEGER NOT NULL);`);
  return d;
};
const post = async (links, body, { method = 'POST', headers = {} } = {}) => {
  const req = Readable.from(body === undefined ? [] : [Buffer.from(body)]);
  Object.assign(req, { method, url: STEP_PATH, headers: { cookie: 'vc_session=abc', ...headers } });
  const res = { status: 0, headers: {}, writeHead(s, h) { this.status = s; this.headers = h; }, end(b) { this.body = b; } };
  await links.step(req, res);
  return res;
};
const rows = (d) => d.prepare('SELECT * FROM link_visits ORDER BY link').all().map((r) => ({ ...r }));

await test('SC1 fixed keys, frozen, in funnel order', () => {
  assert.ok(Object.isFrozen(STEP_KEYS));
  assert.deepEqual(Object.entries(STEP_KEYS), [
    ['seen', 'step:try-seen'],
    ['map', 'step:map'],
    ['zoomHint', 'step:zoom-hint'],
    ['corner', 'step:first-corner'],
    ['tooBig', 'step:too-big'],
    ['shape', 'step:shape-ready'],
    ['keep', 'step:keep'],
    ['qsShown', 'step:qs-shown'],
    ['qsDone', 'step:qs-done'],
  ]);
  for (const key of Object.values(STEP_KEYS)) assert.ok(Buffer.byteLength(key) <= STEP_MAX_BYTES);
  assert.equal(isStepKey('step:map'), true);
  for (const bad of ['step:nope', 'try', 'mad-river', '', null, 7]) assert.equal(isStepKey(bad), false);
  // each step is counted where the spec says
  const tryPage = read('../components/try-plan.tsx');
  const draw = read('../components/draw-land.tsx');
  const qs = read('../components/quick-start.tsx');
  assert.match(tryPage, /useEffect\(\(\) => \{\s*countStep\(STEP_KEYS\.seen\);\s*\}, \[\]\);/);
  assert.match(tryPage, /stashOutline\(outline, window\.sessionStorage\);\s*countStep\(STEP_KEYS\.keep\);/);
  assert.match(tryPage, /<CountDrawSteps\.Provider value>/);
  for (const key of ['map', 'zoomHint', 'corner', 'tooBig', 'shape']) assert.match(draw, new RegExp(`countStep\\(STEP_KEYS\\.${key}\\)`));
  assert.match(draw, /const steps = useContext\(CountDrawSteps\);/);
  assert.match(qs, /useEffect\(\(\) => \{\s*countStep\(STEP_KEYS\.qsShown\);\s*\}, \[\]\);/);
  assert.match(qs, /if \(result\.ok && result\.id\) \{[^}]*countStep\(STEP_KEYS\.qsDone\);\s*\}/);
});

await test('SC2 once per page, beacon first, fetch with keepalive after, never a failure seen', () => {
  const sent = [];
  const count = stepGuard((key) => sent.push(key));
  assert.equal(count(STEP_KEYS.map), true);
  assert.equal(count(STEP_KEYS.map), false);
  assert.equal(count(STEP_KEYS.corner), true);
  assert.equal(count('step:made-up'), false);
  assert.deepEqual(sent, [STEP_KEYS.map, STEP_KEYS.corner]);
  // a sender that throws changes nothing the person sees
  assert.doesNotThrow(() => stepGuard(() => { throw new Error('offline'); })(STEP_KEYS.seen));

  const beacons = [];
  assert.equal(sendStep(STEP_KEYS.map, { sendBeacon: (url, body) => beacons.push([url, body]) || true }, () => assert.fail('no fetch')), true);
  assert.deepEqual(beacons, [[STEP_PATH, STEP_KEYS.map]]);
  const fetches = [];
  const fetcher = (url, init) => { fetches.push([url, init]); return Promise.reject(new Error('404')); };
  assert.equal(sendStep(STEP_KEYS.keep, { sendBeacon: () => false }, fetcher), true);
  assert.equal(sendStep(STEP_KEYS.keep, {}, fetcher), true);
  assert.deepEqual(fetches[0], [STEP_PATH, { method: 'POST', body: STEP_KEYS.keep, keepalive: true, credentials: 'omit', headers: { 'content-type': 'text/plain' } }]);
  assert.equal(sendStep(STEP_KEYS.keep, { sendBeacon: () => { throw new Error('x'); } }, () => { throw new Error('y'); }), false);
  assert.equal(sendStep(STEP_KEYS.keep, null, null), false);
  assert.equal(sendStep('step:made-up', { sendBeacon: () => assert.fail('never sent') }), false);
});

await test('SC3 SC5 only the key is sent and only (key, day, visits) is kept', async () => {
  const lib = read('../lib/step-counts.mjs');
  assert.doesNotMatch(lib.slice(lib.indexOf('export function sendStep')), /cookie|location|coop|outline|user|localStorage|sessionStorage/i);
  const d = db();
  const links = createValleyLinks(d, { now: () => NOW });
  const res = await post(links, STEP_KEYS.map, { headers: { authorization: 'Bearer signed-in', 'x-real-ip': '203.0.113.9' } });
  assert.equal(res.status, 204);
  assert.equal(res.headers['set-cookie'], undefined, 'no cookie set');
  assert.deepEqual(rows(d), [{ link: 'step:map', day: '2026-12-14', visits: 1 }]);
  assert.deepEqual(d.prepare('PRAGMA table_info(link_visits)').all().map((c) => c.name), ['link', 'day', 'visits']);
  const server = read('../self-hosted/valley-links.mjs');
  const step = server.slice(server.indexOf('async step('), server.indexOf('/** Visits per link'));
  assert.doesNotMatch(step, /cookie|authorization|remoteAddress|x-real-ip|authenticate/i, 'no identity is read');
});

await test('SC4 405, 413, unknown keys ignored, and a daily cap', async () => {
  const d = db();
  let clock = NOW;
  const links = createValleyLinks(d, { now: () => clock });
  for (const method of ['GET', 'HEAD', 'PUT', 'DELETE']) {
    const res = await post(links, STEP_KEYS.map, { method });
    assert.equal(res.status, 405, method);
    assert.equal(res.headers.allow, 'POST');
  }
  assert.equal((await post(links, 'x'.repeat(STEP_MAX_BYTES + 1))).status, 413);
  assert.equal((await post(links, STEP_KEYS.map, { headers: { 'content-length': '65' } })).status, 413);
  assert.equal(STEP_MAX_BYTES, 64);
  for (const unknown of ['step:made-up', 'try', 'mad-river', '', '{"key":"step:map"}']) assert.equal((await post(links, unknown)).status, 204);
  assert.deepEqual(rows(d), [], 'nothing stored for an unknown key');
  assert.equal(STEP_DAILY_CAP, 2000);
  d.prepare("INSERT INTO link_visits VALUES ('step:keep', '2026-12-14', 1999)").run();
  for (let i = 0; i < 3; i += 1) assert.equal((await post(links, STEP_KEYS.keep)).status, 204);
  assert.equal(d.prepare("SELECT visits FROM link_visits WHERE link = 'step:keep'").get().visits, 2000);
  clock = NOW + 86400000;
  await post(links, STEP_KEYS.keep);
  assert.equal(d.prepare("SELECT visits FROM link_visits WHERE link = 'step:keep' AND day = '2026-12-15'").get().visits, 1, 'a new day starts again');
  const server = read('../self-hosted/server.mjs');
  const limit = server.indexOf("if (!staticAsset && !auth.rateLimit(`request:${client}`, 1200, 60000))");
  const answer = server.indexOf('if (valleyLinks && url.pathname === STEP_PATH) return await valleyLinks.step(req, res);');
  const vg5 = server.indexOf('const tryKind = funnelKey(req.method, url.pathname, url.search);');
  const auth = server.indexOf('const principal = auth.authenticate(req.headers);', answer);
  assert.ok(limit > 0 && limit < answer && answer < vg5 && vg5 < auth, 'behind the rate limit, next to VG5, before authentication');
});

await test('SC6 weekly counts carry steps in order; none leak into links or tries', () => {
  const d = db();
  createValleyLinks(d, { now: () => NOW });
  d.prepare(`INSERT INTO link_visits VALUES ('step:try-seen', '2026-12-13', 20), ('step:map', '2026-12-13', 9),
    ('step:first-corner', '2026-12-12', 4), ('step:keep', '2026-12-01', 50), ('try', '2026-12-13', 23), ('mad-river', '2026-12-13', 2)`).run();
  const c = weeklyCounts(d, { now: NOW });
  assert.deepEqual(Object.keys(c.steps), Object.values(STEP_KEYS));
  assert.deepEqual(c.steps, {
    'step:try-seen': 20, 'step:map': 9, 'step:zoom-hint': 0, 'step:first-corner': 4, 'step:too-big': 0,
    'step:shape-ready': 0, 'step:keep': 0, 'step:qs-shown': 0, 'step:qs-done': 0,
  });
  assert.deepEqual(c.linkVisits, [{ link: 'mad-river', visits: 2 }]);
  assert.deepEqual(c.tries, { all: 23, fromShare: 0, fromCoopPage: 0 });
  // WC1: numbers and key names only
  for (const [key, value] of Object.entries(c.steps)) assert.ok(isStepKey(key) && Number.isInteger(value));
  d.prepare("INSERT INTO workspaces VALUES ('a0000000-0000-4000-8000-00000000000a', '{\"link\":\"mad-river\"}', 'public')").run();
  const one = weeklyCounts(d, { now: NOW, coopId: 'a0000000-0000-4000-8000-00000000000a' });
  assert.equal(one.steps, null);
  assert.deepEqual(one.linkVisits, [{ link: 'mad-river', visits: 2 }]);
});

await test('SC7 the VG5 count of GET /try/ is unchanged', async () => {
  assert.deepEqual(FUNNEL_KEYS, { plain: 'try', share: 'try:share', coop: 'try:coop' });
  assert.equal(funnelKey('GET', '/try/', ''), 'try');
  assert.equal(funnelKey('POST', STEP_PATH, ''), null);
  const d = db();
  const links = createValleyLinks(d, { now: () => NOW });
  links.count(funnelKey('GET', '/try/', ''));
  await post(links, STEP_KEYS.seen);
  links.count(STEP_KEYS.seen); // the VG5 count keeps only its own kinds
  assert.deepEqual(rows(d), [
    { link: 'step:try-seen', day: '2026-12-14', visits: 1 },
    { link: 'try', day: '2026-12-14', visits: 1 },
  ]);
  const server = read('../self-hosted/server.mjs');
  assert.match(server, /\/\/ VG5: a try of the woods sketch adds one to a daily count of its kind; nothing else is kept\.\n\s+if \(valleyLinks\) \{\n\s+const tryKind = funnelKey\(req\.method, url\.pathname, url\.search\);\n\s+if \(tryKind\) valleyLinks\.count\(tryKind\);\n\s+\}/);
});
