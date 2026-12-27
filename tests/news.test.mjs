import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { newWorkspace } from '../lib/network.mjs';
import { newsFor, newsSince, LOOK_BACK_DAYS, NEWS_LIMIT } from '../lib/news.mjs';
import { linkFile } from '../lib/app-links.mjs';
import { progressSvg, shareWords } from '../lib/share-picture.mjs';
import { memberView } from '../lib/network.mjs';

const H = 3_600_000, NOW = 100 * 24 * H, uid = () => randomUUID();
const ana = { id: uid() }, ben = { id: uid() }, cat = { id: uid() };
function coop() {
  const s = newWorkspace({ name: 'Brook Woods', summary: 'Synthetic', region: 'Test', displayName: 'Ana' }, ana, 1, uid());
  s.members.push({ id: uid(), userId: ben.id, name: 'Ben', role: 'member', status: 'active', joinedAt: 5, approvedAt: 5 });
  return s;
}
const post = (s, by, at, extra = {}) => { const u = { id: uid(), projectId: '', text: 'SECRET words', createdBy: by.id, author: s.members.find((m) => m.userId === by.id).name, visibility: 'members', hidden: false, createdAt: at, ...extra }; s.updates.push(u); return u; };
const reply = (s, by, u, at, extra = {}) => { const c = { id: uid(), updateId: u.id, text: 'SECRET reply', createdBy: by.id, author: s.members.find((m) => m.userId === by.id).name, hidden: false, createdAt: at, ...extra }; s.comments.push(c); return c; };
const ask = (s, who, since = NOW - H) => newsFor([{ state: s, version: 1 }], { userId: who.id, since, now: NOW }).news;

void test('NW2, NW3 a reply, a post, a neighbor and a waiting person, with no words from any of them', () => {
  const s = coop(), mine = post(s, ana, 10), theirs = post(s, ben, NOW - 10);
  reply(s, ben, mine, NOW - 20); reply(s, ana, mine, NOW - 15); reply(s, ben, theirs, NOW - 5);
  s.members.push({ id: uid(), userId: cat.id, name: 'Cat', role: 'member', status: 'pending', joinedAt: NOW - 30 });
  const news = ask(s, ana);
  assert.deepEqual(news.map((n) => [n.kind, n.title, n.body]), [['post', 'Ben posted', 'Brook Woods'], ['reply', 'Ben replied to your post', 'Brook Woods'], ['waiting', 'Cat asked to join', 'Brook Woods']]);
  assert.doesNotMatch(JSON.stringify(news), /SECRET/);
  assert.equal(news[0].postId, theirs.id);
  assert.deepEqual(ask(s, ben).map((n) => n.kind), [], 'their own acts are not news, and only a steward hears who is waiting');
  s.members.at(-1).status = 'active'; s.members.at(-1).approvedAt = NOW - 3;
  assert.deepEqual(ask(s, ben).map((n) => n.title), ['Cat joined']);
});
void test('NW1 hidden posts, blocked members, other co-ops and people still waiting give nothing', () => {
  const s = coop(), mine = post(s, ana, 10);
  post(s, ben, NOW - 10, { hidden: true });
  assert.deepEqual(ask(s, ana), []);
  post(s, ben, NOW - 9); reply(s, ben, mine, NOW - 8);
  s.blocks.push({ id: uid(), userId: ana.id, blockedUserId: ben.id });
  assert.deepEqual(ask(s, ana), []);
  assert.deepEqual(ask(s, cat), []);
  s.members.push({ id: uid(), userId: cat.id, name: 'Cat', role: 'member', status: 'pending', joinedAt: 2 });
  assert.deepEqual(ask(s, cat), []);
});
void test('NW2 an event only for someone who said they are going, once, in its last day', () => {
  const s = coop(), e = { id: uid(), projectId: '', title: 'Brook walk', summary: 'x', meetingDetails: 'SECRET gate', startsAt: NOW + 20 * H, endsAt: NOW + 22 * H, timeZone: 'America/New_York', status: 'scheduled', visibility: 'members', createdBy: ben.id, rsvps: [], capacity: 0 };
  s.events.push(e);
  assert.deepEqual(ask(s, ana), []);
  e.rsvps.push({ userId: ana.id, response: 'going' });
  const [n] = ask(s, ana);
  assert.equal(n.title, 'Soon: Brook walk'); assert.equal(n.key, `event:${e.id}:${e.startsAt}`); assert.doesNotMatch(JSON.stringify(n), /SECRET/);
  e.startsAt = NOW + 30 * H; assert.deepEqual(ask(s, ana), []);
});
void test('NW4 many posts are one line with a steady key, and there are never too many', () => {
  const s = coop(); for (let i = 0; i < 9; i++) post(s, ben, NOW - 100 + i);
  const news = ask(s, ana); assert.equal(news.length, 1); assert.equal(news[0].title, '9 new posts'); assert.equal(news[0].postId, undefined);
  assert.deepEqual(ask(s, ana).map((n) => n.key), news.map((n) => n.key));
  const mine = post(s, ana, 10); for (let i = 0; i < 9; i++) reply(s, ben, mine, NOW - 50 + i);
  assert.equal(ask(s, ana).length, NEWS_LIMIT);
});
void test('NW5 it looks back a week at most and refuses anything that is not a moment', () => {
  assert.equal(newsSince('5', NOW), NOW - LOOK_BACK_DAYS * 24 * H); assert.equal(newsSince(String(NOW - 5), NOW), NOW - 5);
  for (const bad of [null, '', '-1', 'x', '1e9']) assert.throws(() => newsSince(bad, NOW), /since when/);
});
void test('AL1 to AL3 the link files name our apps, for vergecommon.com alone', () => {
  const apple = linkFile('/.well-known/apple-app-site-association', 'https://vergecommon.com');
  assert.deepEqual(apple.applinks.details[0].appIDs, ['ST9K746229.org.vergecommon.app']);
  assert.deepEqual(apple.applinks.details[0].components.map((c) => c['/']), ['/v/*', '/network/*']);
  assert.doesNotMatch(JSON.stringify(apple), /join|account|auth/);
  const [android] = linkFile('/.well-known/assetlinks.json', 'https://vergecommon.com');
  assert.equal(android.target.package_name, 'org.vergecommon.app');
  for (const print of android.target.sha256_cert_fingerprints) assert.match(print, /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);
  assert.equal(linkFile('/.well-known/assetlinks.json', 'https://woods.example'), null);
  assert.equal(linkFile('/.well-known/toString', 'https://vergecommon.com'), null);
});
void test('SP2, SP3 the progress picture holds totals and escapes the name', () => {
  const s = coop(); s.name = 'A <b> & co'; s.visibility = 'public';
  const words = shareWords(memberView(s, ana.id).state, { coopId: s.id, origin: 'https://vergecommon.com' });
  assert.equal(words.progress, null);
  const svg = progressSvg({ ...words, progress: { joined: 1, woodlots: 4 } });
  assert.match(svg, /A &lt;b&gt; &amp; co/); assert.match(svg, /2 neighbors/); assert.match(svg, /width="270"/); assert.doesNotMatch(svg, /Ben|Ana/);
});
