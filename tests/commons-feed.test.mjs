// What anyone can see before joining (lib/commons-feed.mjs, CF1 to CF5) and joining with no land (OD2).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { mayStart, POST_STARTERS } from '../lib/post-starters.mjs';
import { commonsFeed, PER_COOP } from '../lib/commons-feed.mjs';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const NOW = 1_800_000_000_000, DAY = 86_400_000;
const uid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const coop = (n, more = {}) => ({
  id: uid(n), name: `Brook Woods ${n}`, region: 'Moretown, Vermont', country: 'US', summary: 'Neighbors along the brook.', visibility: 'public', createdAt: NOW - 30 * DAY,
  members: [{ id: uid(n * 100), userId: 'secret-user', name: 'Ann Secretname', role: 'steward', status: 'active' }],
  projects: [{ id: uid(n * 100 + 1), name: 'The brook', summary: 'Banks', region: 'Moretown', kind: 'woodland', status: 'active', visibility: 'public' }],
  updates: [], events: [], comments: [], parcels: [{ id: 'land', name: 'Secret back field' }], ...more,
});
const post = (n, more = {}) => ({ id: uid(9000 + n), projectId: '', text: `Saw ${n} otters`, visibility: 'public', createdAt: NOW - n * 1000, createdBy: 'secret-user', ...more });
const walk = (n, more = {}) => ({ id: uid(7000 + n), projectId: uid(101), title: 'Winter walk', summary: 'An easy hour.', visibility: 'public', status: 'scheduled', startsAt: NOW + n * DAY, endsAt: NOW + n * DAY + 3_600_000, timeZone: 'America/New_York', meetingDetails: 'Behind the red barn', ...more });

await test('CF1 only what a public page already shows', () => {
  const feed = commonsFeed([
    coop(1, { updates: [post(1), post(2, { visibility: 'members' }), post(3, { hidden: true })] }),
    coop(2, { visibility: 'private', updates: [post(4)] }),
    coop(3, { visibility: 'archived', updates: [post(5)] }),
    coop(4, { operatorRestriction: { reason: 'x' }, updates: [post(6)] }),
  ], { now: NOW });
  assert.deepEqual(feed.items.map((i) => [i.kind, i.text]), [['post', 'Saw 1 otters'], ['coop', 'Neighbors along the brook.']]);
});

await test('CF2 no person, land or meeting place', () => {
  const said = JSON.stringify(commonsFeed([coop(1, { updates: [post(1, { photo: { assetId: 'asset-1', alt: 'A stream' } })], events: [walk(1)] })], { now: NOW }));
  assert.match(said, /A stream/);
  assert.doesNotMatch(said, /Secret|secret|barn|asset-1|member|going/i);
});

await test('CF3, CF4 real records in time order; events until they end', () => {
  const feed = commonsFeed([
    coop(1, { updates: [post(5), post(1)], events: [walk(3), walk(1), walk(2, { status: 'cancelled' }), walk(-2)] }),
    coop(2, { updates: [post(3)] }),
  ], { now: NOW });
  assert.deepEqual(feed.items.filter((i) => i.kind === 'post').map((i) => i.text), ['Saw 1 otters', 'Saw 3 otters', 'Saw 5 otters']);
  assert.deepEqual(feed.coming.map((e) => e.startsAt), [NOW + DAY, NOW + 3 * DAY]);
  assert.deepEqual(commonsFeed([], { now: NOW }), { items: [], coming: [] });
});

await test('CF5 one busy co-op does not fill the page', () => {
  const busy = coop(1, { updates: Array.from({ length: 40 }, (_, i) => post(i + 1)) });
  const feed = commonsFeed([busy, coop(2, { updates: [post(500)] })], { now: NOW });
  assert.equal(feed.items.filter((i) => i.kind === 'post' && i.coopId === uid(1)).length, PER_COOP);
  assert.ok(feed.items.some((i) => i.coopId === uid(2)));
});

await test('OD1 the answer is asked for with no sign-in, and the page shows nothing when there is nothing', () => {
  const route = read('../app/api/commons/route.ts');
  assert.doesNotMatch(route, /authenticated|identity|cookie|headers/);
  assert.match(route, /visibility = 'public'/);
  assert.match(read('../components/commons-feed.tsx'), /if \(!feed \|\| \(!feed\.items\.length && !feed\.coming\.length\)\) return null;/);
});

await test('OD2 a person with no land joins by the same request as anyone else', () => {
  const server = read('../server/valley.ts'), page = read('../components/valley-page.tsx');
  assert.match(server, /input\.do === 'join'\) \{[\s\S]{0,400}op: 'request_membership'/);
  assert.match(page, /named && coopId && !valley\.coop\.member && valley\.coop\.public && <button[^>]*data-no-land/);
  assert.match(page, /Joining commits you to nothing, and you can leave at any time/);
});

await test('OD3 someone standing elsewhere is taken there, an invited person is not, and a message is brought into sight', () => {
  const page = read('../components/valley-page.tsx');
  assert.match(page, /if \(guest\) \{ setError\('You are outside this landscape/);
  assert.match(page, /if \(t\) return way\.town\(t, at\); way\.map\(at\)/);
  assert.match(page, /if \(error\) card\.current\?\.querySelector\('\[role=alert\]'\)\?\.scrollIntoView/);
});

await test('OD3 a position is asked for only by a press, and an app that cannot give one shows no button', () => {
  const bridge = read('../lib/app-bridge.mjs');
  assert.match(bridge, /insideApp\(\) \? appCan\('where'\) : 'geolocation' in navigator/);
  for (const file of ['valley-page', 'valley-door']) {
    const source = read(`../components/${file}.tsx`);
    assert.doesNotMatch(source, /geolocation/, file);
    for (const line of source.split('\n').filter((l) => l.includes('whereNow()'))) assert.match(line, /onClick|const at = await whereNow\(\)/);
  }
});

await test('OD6 first words are the same everywhere, and never replace what somebody wrote', () => {
  assert.ok(mayStart('') && mayStart('  ') && mayStart(POST_STARTERS[1]));
  assert.ok(!mayStart(`${POST_STARTERS[1]}an otter`));
  for (const file of ['../ios/VergeCommon/HomeViews.swift', '../android/app/src/main/java/org/vergecommon/app/ui/Home.kt'])
    assert.ok(read(file).includes(POST_STARTERS.map((s) => `"${s}"`).join(', ')), file);
});
