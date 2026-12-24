// The neighbor-to-neighbor loop (lib/viral-loop.mjs, VG1-VG5). Synthetic data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import {
  FUNNEL_KEYS,
  coopFromSearch,
  funnelKey,
  joinWithLandLabel,
  joinWithLandPath,
  neighborWords,
  tryPath,
} from '../lib/viral-loop.mjs';
import { createValleyLinks } from '../self-hosted/valley-links.mjs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const ID = 'c0000000-0000-4000-8000-000000000001';
const screen = read('../components/try-plan.tsx');

await test('VG1 a try starts from a public co-op only by a well-formed id; the name comes from its public page', () => {
  assert.equal(coopFromSearch(`?coop=${ID}`), ID);
  assert.equal(coopFromSearch(`coop=${ID}&from=share`), ID);
  for (const bad of ['', '?coop=', '?coop=mad-river', `?coop=${ID}x`, '?coop=<script>', `?coop=${ID.toUpperCase()}`, null, undefined])
    assert.equal(coopFromSearch(bad), '', String(bad));
  assert.equal(tryPath(), '/try/');
  assert.equal(tryPath({ coopId: ID }), `/try/?coop=${ID}`);
  assert.equal(tryPath({ coopId: 'nope', shared: true }), '/try/?from=share');
  assert.equal(tryPath({ coopId: ID, shared: true }), `/try/?coop=${ID}&from=share`);
  // the page reads the co-op on the server, through the public projection of a public co-op only
  const server = read('../server/public-coop.ts');
  assert.match(server, /visibility = 'public'/);
  assert.match(server, /publicWorkspace\(/);
  assert.match(server, /coopFromSearch\(/);
  const page = read('../app/try/page.tsx');
  assert.match(page, /publicCoopForTry\(\(await searchParams\)\.coop\)/);
  assert.match(page, /<TryPlan signedIn=\{!!user\} coop=\{coop\} \/>/);
  // the screen takes the co-op as given and asks nothing of the network (TP1)
  assert.doesNotMatch(screen, /fetch\(|XMLHttpRequest|sendBeacon|\/api\/|location\.search/);
});

await test('VG2 join with this land keeps only the outline and goes to sign-up, back to the co-op page', () => {
  assert.equal(joinWithLandPath(ID), `/account?mode=register&returnTo=${encodeURIComponent(`/network/?coop=${ID}`)}`);
  assert.throws(() => joinWithLandPath('mad-river'), /public co-op/);
  assert.throws(() => joinWithLandPath(undefined), /public co-op/);
  assert.equal(joinWithLandLabel('  Test   Valley Woods '), 'Join Test Valley Woods with this land');
  assert.equal(joinWithLandLabel(''), 'Join this co-op with this land');
  assert.match(screen, /onKeep=\{\(\) => \{\s*stashOutline\(outline, window\.sessionStorage\);/);
  assert.match(screen, /coop\s*\?\s*signedIn\s*\?\s*`\/network\/\?coop=\$\{coop\.id\}`\s*:\s*\(joinWithLandPath\(coop\.id\) as string\)\s*:\s*TRY_SIGNUP/);
  assert.equal((screen.match(/sessionStorage/g) ?? []).length, 1, 'stored only on keep');
});

await test('VG3 show a neighbor: ready words with the try link, nothing about the land, sent by the visitor', () => {
  const plain = neighborWords({ origin: 'https://vergecommon.com/anything' });
  assert.equal(plain.url, 'https://vergecommon.com/try/?from=share');
  assert.equal(plain.text, 'I just sketched where old woods could grow back on my land. It takes two minutes and needs no account. Try yours: https://vergecommon.com/try/?from=share');
  const fromCoop = neighborWords({ origin: 'https://vergecommon.com', coopId: ID, coopName: 'Test Valley Woods', outline: '[[1,2]]', acres: 12 });
  assert.equal(fromCoop.url, `https://vergecommon.com/try/?coop=${ID}&from=share`);
  assert.match(fromCoop.text, /with Test Valley Woods\./);
  assert.deepEqual(Object.keys(fromCoop).sort(), ['text', 'title', 'url']);
  for (const words of [plain, fromCoop]) {
    assert.equal(words.text.split(words.url).length - 1, 1, 'the link once');
    assert.doesNotMatch(words.text, /acre|hectare|\[\[|certif|guarantee|carbon|income|wildlife will/i);
  }
  assert.throws(() => neighborWords({ origin: 'http://vergecommon.com' }), /https/);
  assert.equal(neighborWords({ origin: 'http://localhost:3100' }).url, 'http://localhost:3100/try/?from=share');
  assert.match(screen, /navigator\.share\(\{ title: words\.title, text: words\.text \}\)/);
  assert.match(screen, /navigator\.clipboard\.writeText\(words\.text\)/);
  assert.match(screen, /data-show-neighbor/);
  assert.doesNotMatch(screen, /mailto:|sms:|nextdoor\.com|frontporchforum\.com/);
});

await test('VG4 every public co-op page offers its own try', () => {
  const app = read('../components/network-app.tsx');
  assert.match(app, /data-try-from-coop/);
  assert.match(app, /href=\{tryPath\(\{ coopId: selected \}\) as string\}/);
  // a signed-out visitor is told how joining works in this co-op, and newcomers come first
  assert.match(app, /href=\{joinWithLandPath\(selected\) as string\}/);
  assert.match(app, /I have an account: sign in/);
  assert.match(app, /'Create an account to join'\s*:\s*'Create an account to ask to join'/);
});

await test('VG5 tries are counted per kind per day, and nothing else is kept', () => {
  assert.equal(funnelKey('GET', '/try/', ''), FUNNEL_KEYS.plain);
  assert.equal(funnelKey('GET', '/try', ''), FUNNEL_KEYS.plain);
  assert.equal(funnelKey('GET', '/try/', '?from=share'), FUNNEL_KEYS.share);
  assert.equal(funnelKey('GET', '/try/', `?coop=${ID}&from=share`), FUNNEL_KEYS.share);
  assert.equal(funnelKey('GET', '/try/', `?coop=${ID}`), FUNNEL_KEYS.coop);
  assert.equal(funnelKey('GET', '/try/', '?coop=junk'), FUNNEL_KEYS.plain);
  for (const [m, p] of [['HEAD', '/try/'], ['POST', '/try/'], ['GET', '/try/x'], ['GET', '/network/']]) assert.equal(funnelKey(m, p, ''), null);
  // the counts are keys that no co-op link can take (VL1 forbids ':', and "try" is reserved)
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE workspaces (id TEXT, visibility TEXT, state_json TEXT)');
  const clock = Date.parse('2026-12-12T12:00:00Z');
  const links = createValleyLinks(db, { now: () => clock });
  links.count(FUNNEL_KEYS.plain);
  links.count(FUNNEL_KEYS.plain);
  links.count(FUNNEL_KEYS.share);
  links.count(`try:${ID}`);
  links.count('mad-river');
  links.count(undefined);
  const rows = db.prepare('SELECT link, day, visits FROM link_visits ORDER BY link').all().map((r) => ({ ...r }));
  assert.deepEqual(rows, [
    { link: 'try', day: '2026-12-12', visits: 2 },
    { link: 'try:share', day: '2026-12-12', visits: 1 },
  ]);
  assert.deepEqual(Object.keys(rows[0]).sort(), ['day', 'link', 'visits'], 'a number per kind per day');
  // the gateway counts before it hands the page on, and the weekly counts report tries apart
  const server = read('../self-hosted/server.mjs');
  assert.match(server, /const tryKind = funnelKey\(req\.method, url\.pathname, url\.search\);\s*if \(tryKind\) valleyLinks\.count\(tryKind\);/);
  const weekly = read('../self-hosted/weekly-counts.mjs');
  assert.match(weekly, /tries,/);
  assert.match(weekly, /fromShare: count\(FUNNEL_KEYS\.share\)/);
});

await test('VG6 an agent is given the try page as the next step for a landowner', async () => {
  const { createServer } = await import('../mcp/server.mjs');
  const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
  const { InMemoryTransport } = await import('@modelcontextprotocol/sdk/inMemory.js');
  const server = createServer({ hostedPublic: true });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(a);
  const client = new Client({ name: 'vg6', version: '1' });
  await client.connect(b);
  const result = await client.callTool({ name: 'vergecommon_capabilities', arguments: {} });
  const land = result.structuredContent.for_a_landowner;
  assert.equal(land.try_without_account, `${result.structuredContent.origin}/try/`);
  assert.match(land.note, /Nothing about the land is sent, and no account is needed/);
  const { tools } = await client.listTools();
  assert.match(tools.find((t) => t.name === 'vergecommon_capabilities').description, /for_a_landowner/);
  await client.close();
});
