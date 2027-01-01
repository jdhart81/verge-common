import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { newWorkspace, memberView } from '../lib/network.mjs';
import { newsFor } from '../lib/news.mjs';
import { partsTogether } from '../lib/open-part.mjs';
import { feedPage, homeFeed } from '../lib/social-feed.mjs';
import { createValleyLinks } from '../self-hosted/valley-links.mjs';
import { askForPlan, growth, invitedPath, MILESTONES, opensLandscape, progress } from '../lib/second-neighbor.mjs';

const DAY = 86_400_000, NOW = 100 * DAY + 5 * 3_600_000, uid = () => randomUUID();
const PLAN = { slug: 'brook-woods', version: 'one' };
/** A drawn piece of land and the part its owner added to the plan. */
function addPart(s, who, at, { name = 'SECRET field', areaM2 = 12345 } = {}) {
  const parcelId = uid(), outline = uid();
  s.parcels.push({ id: parcelId, name, createdBy: who, status: 'private', boundaries: [{ id: outline, geometry: { type: 'Polygon', coordinates: [[[0, 0], [0, 1], [1, 1], [0, 0]]] } }] });
  s.openParts.push({ parcelId, at, areaM2, outline, plan: PLAN.slug, version: PLAN.version });
}
/** A co-op whose founder is a steward, with `n` more members, the first `parts` of whom added a part at the given times. */
function coop(n, times) {
  const ana = { id: uid() }, s = newWorkspace({ name: 'Brook Woods', summary: 'Synthetic', region: 'Test', displayName: 'Ana' }, ana, 1, uid()), people = [];
  s.openParts = [];
  for (let i = 0; i < n; i++) {
    const id = uid(); people.push({ id });
    s.members.push({ id: uid(), userId: id, name: `Neighbor ${i}`, role: 'member', status: 'active', joinedAt: 5, approvedAt: 5 });
    if (times[i] !== undefined) addPart(s, id, times[i]);
  }
  return { s, ana, people };
}
const grown = (s, who, now = NOW, plan = PLAN) => growth(s, memberView(s, who.id).state, { userId: who.id, now, plan });

void test('SN1 only a person opening a page in a browser is sent to the landscape', () => {
  assert.equal(opensLandscape({ 'sec-fetch-dest': 'document', 'sec-fetch-mode': 'navigate' }), true);
  for (const headers of [undefined, {}, { 'user-agent': 'VergeCommon/7' }, { 'sec-fetch-dest': 'empty', 'sec-fetch-mode': 'cors' }]) assert.equal(opensLandscape(headers), false);
  assert.equal(invitedPath('a b'), '/landscape/?coop=a%20b&invited=1');
});

void test('SN1 the short link itself: a browser gets the landscape, the apps get the public page they read', () => {
  const db = new DatabaseSync(':memory:');
  db.exec("CREATE TABLE workspaces (id TEXT, state_json TEXT, visibility TEXT, updated_at INTEGER)");
  db.prepare('INSERT INTO workspaces VALUES (?, ?, ?, 1)').run('c1', JSON.stringify({ link: 'brook-woods' }), 'public');
  const links = createValleyLinks(db), go = (headers) => { let sent; links.handle({ method: 'GET', url: '/v/brook-woods', headers }, { writeHead: (status, h) => { sent = { status, ...h }; }, end() {} }); return sent; };
  assert.deepEqual([go({ 'sec-fetch-dest': 'document', 'sec-fetch-mode': 'navigate' }).location, go({}).location], ['/landscape/?coop=c1&invited=1', '/network/?coop=c1']);
  assert.equal(go({})['cache-control'], 'no-store', 'one answer is never kept for the other');
});

void test('SN2 progress counts members, and never how many added a part', () => {
  assert.match(progress({ members: 1, together: null }).words, /^1 of 3 neighbors\. 2 more to go\./);
  assert.match(progress({ members: 2, together: null }).words, /^2 of 3 neighbors\. One more to go\./);
  assert.match(progress({ members: 7, together: null }).words, /^7 neighbors are here\. Once three have added a part, the parts show together\.$/);
  assert.equal(progress({ members: 7, together: { neighbors: 3 } }), null);
  assert.equal(progress({ members: 0, together: null }), null);
  assert.equal(progress({ members: 5, together: null, plain: true }), null);
  assert.doesNotMatch(progress({ members: 1, together: null, plain: true }).words, /parts/);
});

void test('SN3 members hear a number from three on, a day later, with no name or size', () => {
  const day = 98 * DAY, { s, ana, people } = coop(5, [day + 1, day + 2, day + 3]);
  assert.deepEqual(grown(s, people[4]).map((g) => [g.id, g.at]), [['grew-3', 99 * DAY]]);
  assert.doesNotMatch(JSON.stringify(grown(s, people[4])), /Neighbor \d|SECRET|12345/);
  assert.deepEqual(grown(s, people[4], day + 4), [], 'not the same day');
  s.openParts.pop();
  assert.deepEqual(grown(s, people[4]), [], 'two is never told');
  assert.deepEqual(grown(s, ana).map((g) => g.title), ['Neighbor 0 added a part', 'Neighbor 1 added a part'], 'a steward sees each part');
  assert.ok(MILESTONES[0] >= 3);
});

void test('SN3 not a steward\'s own part, nor that of a blocked member, nor what grew before a person came', () => {
  const { s, ana, people } = coop(5, [10 * DAY, 11 * DAY, 12 * DAY]);
  s.members.push({ id: uid(), userId: 'late', name: 'Late', role: 'member', status: 'active', joinedAt: 50 * DAY, approvedAt: 50 * DAY });
  assert.deepEqual(grown(s, { id: 'late' }), [], 'it grew before they came');
  addPart(s, ana.id, 13 * DAY, { name: 'Mine', areaM2: 1 });
  assert.equal(grown(s, ana).length, 3);
  s.blocks.push({ id: uid(), userId: ana.id, blockedUserId: people[0].id, createdAt: 1 });
  assert.deepEqual(grown(s, ana).map((g) => g.author), ['Neighbor 1', 'Neighbor 2']);
});

void test('SN3 the feed and the news carry it once each', () => {
  const { s, ana, people } = coop(5, [98 * DAY, 98 * DAY, 98 * DAY]), rows = [{ state: s, version: 1, plan: PLAN }];
  const news = (who) => newsFor(rows, { userId: who.id, since: NOW - 2 * DAY, now: NOW }).news.filter((n) => ['part', 'grew'].includes(n.kind)).map((n) => n.title);
  assert.deepEqual(news(people[4]), ['Your landscape grew: 3 neighbors have added a part']);
  assert.equal(newsFor(rows, { userId: people[4].id, since: 99 * DAY, now: NOW }).news.filter((n) => n.kind === 'grew').length, 0, 'told once');
  const items = (who) => homeFeed(rows, { userId: who.id, origin: 'https://x.test', now: NOW }).items.filter((i) => ['part', 'grew'].includes(i.kind));
  assert.deepEqual(items(people[4]).map((i) => [i.kind, i.words, i.author]), [['grew', 'Your landscape grew: 3 neighbors have added a part', '']]);
  assert.deepEqual(new Set(items(ana).map((i) => i.kind)), new Set(['part']));
  assert.doesNotMatch(JSON.stringify([items(ana), items(people[4])]), /SECRET|12345/);
});

void test('SN6 a number told is never more than the landscape page counts: parts out of date are in neither', () => {
  const times = [90, 91, 92, 93, 94].map((d) => d * DAY), told = (s, who, plan) => Math.max(0, ...grown(s, who, NOW, plan).map((g) => Number(g.id.slice(5))));
  const { s, people } = coop(6, times), reader = people[5], redraw = (i) => s.parcels[i].boundaries.push({ ...s.parcels[i].boundaries[0], id: uid() });
  assert.deepEqual([told(s, reader), partsTogether(s, PLAN).neighbors], [5, 5]);
  redraw(0);                                                                          // four are current
  assert.deepEqual([told(s, reader), partsTogether(s, PLAN).neighbors], [3, 4]);
  assert.equal(grown(s, reader)[0].at, 94 * DAY, 'the third that still counts came on day 93');
  redraw(1); redraw(2);                                                               // two are
  assert.deepEqual([told(s, reader), partsTogether(s, PLAN)], [0, null]);
  s.openParts[0] = { ...s.openParts[0], outline: s.parcels[0].boundaries.at(-1).id, at: 95 * DAY };
  assert.equal(told(s, reader), 3, 'picking again counts again');
});

void test('SN6 a new plan, another plan or none at all: nothing is told, in Home or on a phone', () => {
  const { s, people } = coop(5, [90 * DAY, 91 * DAY, 92 * DAY]), reader = people[4];
  const heard = (plan) => {
    const rows = [{ state: s, version: 1, plan }];
    return [
      homeFeed(rows, { userId: reader.id, origin: 'https://x.test', now: NOW }).items.filter((i) => i.kind === 'grew').length,
      newsFor(rows, { userId: reader.id, since: 89 * DAY, now: NOW }).news.filter((n) => n.kind === 'grew').length,
    ];
  };
  assert.deepEqual(heard(PLAN), [1, 1]);
  for (const plan of [{ ...PLAN, version: 'two' }, { ...PLAN, slug: 'other-woods' }, null, undefined]) assert.deepEqual(heard(plan), [0, 0], JSON.stringify(plan));
});

void test('SN3 a steward still hears who added a part when it has since gone out of date', () => {
  const { s, ana } = coop(3, [90 * DAY, 91 * DAY]);
  assert.deepEqual(grown(s, ana, NOW, { ...PLAN, version: 'two' }).map((g) => g.title), ['Neighbor 0 added a part', 'Neighbor 1 added a part']);
});

void test('SF7 "Show older" goes on from every kind of item, whatever the page ends on', () => {
  const one = coop(6, [96 * DAY, 96 * DAY, 96 * DAY, 97 * DAY, 97 * DAY]), two = coop(5, [96 * DAY, 96 * DAY, 96 * DAY]), reader = one.people[5];
  two.s.members.push({ id: uid(), userId: reader.id, name: 'Reader', role: 'steward', status: 'active', joinedAt: 5, approvedAt: 5 });
  for (const [i, c] of [one, two].entries()) for (let n = 0; n < 4; n++) c.s.updates.push({ id: uid(), projectId: '', text: `post ${i}${n}`, visibility: 'members', createdBy: c.ana.id, createdAt: 97 * DAY + (n % 2), hidden: false });
  const rows = [one, two].map((c) => ({ state: c.s, version: 1, plan: PLAN })), page = (options) => homeFeed(rows, { userId: reader.id, origin: 'https://x.test', now: NOW, ...options });
  const whole = page({ limit: 1000 }).items.map((i) => i.id), endings = new Set();
  assert.deepEqual(new Set(page({ limit: 1000 }).items.map((i) => i.kind)), new Set(['post', 'grew', 'part']));
  for (let limit = 1; limit <= whole.length; limit++) {
    const seen = [];
    let asked = {};
    for (let guard = 0; asked && guard <= whole.length; guard++) {
      const f = page({ ...asked, limit });
      seen.push(...f.items.map((i) => i.id));
      if (f.next) endings.add(f.items.at(-1).kind);
      // As the website and both apps send it, and as the server reads it.
      asked = f.next && feedPage(new URL(`https://x.test/api/feed?before=${f.next.before}&beforeId=${f.next.beforeId}`).searchParams);
    }
    assert.deepEqual(seen, whole, `pages of ${limit}`);
  }
  assert.deepEqual(endings, new Set(['post', 'grew', 'part']), 'a page ended on each kind');
});

void test('SF7 an address this feed did not make is still refused', () => {
  const id = uid(), read = (beforeId) => feedPage(new URLSearchParams({ before: '1', beforeId }));
  for (const good of [id, `${id}/part-${uid()}`, `${id}/grew-3`, `${id}/grew-100`]) assert.equal(read(good).beforeId, good);
  for (const wrong of ['', 'grew-3', `/${id}`, `${id}/`, `${id}/grew-`, `${id}/grew-x`, `${id}/grew-10000`, `${id}/part-3`, `${id}/part-${id}/x`, `${id}/${id}`, `${id}/../${id}`, `${id}/grew-3\n`, `${id} `, 'x'.repeat(200)]) assert.throws(() => read(wrong), /Invalid page/, wrong);
});

void test('SN4 the town\'s question is an email with no price', () => {
  const mail = decodeURIComponent(askForPlan('a@b.test', { title: 'T', place: 'P' }, 'Brook Woods'));
  assert.match(mail, /^mailto:a@b\.test\?subject=The full landscape plan: T&body=/);
  assert.doesNotMatch(mail, /[$€]|price/i);
});
