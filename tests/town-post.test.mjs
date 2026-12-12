// Town posts (lib/town-post.mjs, TP1-TP4). Synthetic data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { memberPostWays, publicFacts, townPost } from '../lib/town-post.mjs';

const now = Date.parse('2026-12-11T12:00:00Z');
const LINK = 'https://vergecommon.com/v/test-valley';
const view = () => ({
  visibility: 'public',
  name: 'Test Valley Woods',
  region: 'Test valley',
  summary: 'Synthetic test only',
  link: 'test-valley',
  members: [{ id: 'm1', name: 'PRIVATE PERSON', status: 'active', isYou: true }],
  parcels: [{ id: 'p1', name: 'PRIVATE FIELD', mine: true, areaHa: 12.5 }],
  projects: [
    { id: 'j1', name: 'Public woods', visibility: 'public', status: 'active' },
    { id: 'j2', name: 'PRIVATE PROJECT', visibility: 'members', status: 'active' },
  ],
  events: [
    { id: 'e1', projectId: 'j1', title: 'Boundary walk', visibility: 'public', status: 'scheduled', startsAt: '2026-12-20T15:00:00Z', timeZone: 'America/New_York' },
    { id: 'e2', projectId: 'j2', title: 'PRIVATE MEETING', visibility: 'members', status: 'scheduled', startsAt: '2026-12-14T15:00:00Z', timeZone: 'America/New_York' },
    { id: 'e3', projectId: 'j1', title: 'Cancelled walk', visibility: 'public', status: 'cancelled', startsAt: '2026-12-13T15:00:00Z', timeZone: 'America/New_York' },
  ],
  pro: { active: true, price: '$20' },
});

const BANNED = /certif|guarantee|earn|income|carbon|credit|price|\$|\bpro\b|wildlife will|promise|proven|ai\b/i;

await test('TP1 a ready post for any active member of a public co-op; the app posts nothing', () => {
  assert.deepEqual(memberPostWays(view()), { memberCard: true, townPost: true });
  const post = townPost(publicFacts(view(), now), LINK);
  assert.match(post, /^I'm part of Test Valley Woods, neighbors in Test valley mapping our woods together/);
  assert.match(post, /Happy to answer questions here\.$/);
  const card = readFileSync(new URL('../components/invite-neighbor.tsx', import.meta.url), 'utf8');
  assert.match(card, /data-town-post/);
  assert.doesNotMatch(card, /mailto:|sms:|frontporchforum\.com\/|nextdoor\.com\//);
});

await test('TP2 built only from the public projection and the link', () => {
  const facts = publicFacts(view(), now);
  assert.deepEqual(Object.keys(facts).sort(), ['event', 'name', 'region', 'summary']);
  assert.equal(facts.event.title, 'Boundary walk', 'the next public, uncancelled event of a public project');
  const post = townPost(facts, LINK);
  assert.match(post, /Next walk: Boundary walk, Sunday, December 20\./);
  assert.doesNotMatch(post, /PRIVATE|12\.5|hectare|acre/);
  // anything else handed over is ignored
  const stuffed = townPost({ ...facts, members: ['PRIVATE PERSON'], parcels: [{ name: 'PRIVATE FIELD' }], price: '$20' }, LINK);
  assert.equal(stuffed, post);
  // no public event, no walk line; an unset region is left out
  const quiet = townPost({ name: 'Test Valley Woods', region: 'Not set yet' }, LINK);
  assert.doesNotMatch(quiet, /Next walk|Not set yet/);
  assert.match(quiet, /^I'm part of Test Valley Woods, neighbors mapping/);
  // a profile awaiting moderation gives nothing to post
  assert.equal(publicFacts({ ...view(), summary: 'I will kill you' }, now), null);
});

await test('TP3 house rules and voice; the link exactly once', () => {
  for (const facts of [publicFacts(view(), now), { name: 'Test Valley Woods' }]) {
    const post = townPost(facts, LINK);
    assert.equal(post.split(LINK).length - 1, 1, 'the link appears once');
    assert.doesNotMatch(post, BANNED);
    assert.match(post, /your land stays yours, and joining commits you to nothing/);
  }
  assert.throws(() => townPost({ name: 'X' }, 'http://vergecommon.com/v/x'), /https/);
});

await test('TP4 a private or archived co-op offers neither the card nor the post', () => {
  for (const visibility of ['private', 'archived', 'members', undefined]) {
    assert.deepEqual(memberPostWays({ ...view(), visibility }), { memberCard: false, townPost: false });
    assert.equal(publicFacts({ ...view(), visibility }, now), null);
  }
  assert.deepEqual(memberPostWays(undefined), { memberCard: false, townPost: false });
});
