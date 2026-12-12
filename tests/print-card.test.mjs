import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { CARD_FOOT, MAP_LINE, MEMBER_CARD_LINE, invitationCard, memberCard, noticeCard, scanCode, typedLink } from '../lib/print-card.mjs';
import { inviteMessage } from '../lib/neighbor-invite.mjs';
import { NOT_SET } from '../lib/coverage.mjs';

const LINK = 'https://vergecommon.com/join/#c0000000-0000-4000-8000-000000000001.' + 'a'.repeat(36) + '-' + 'b'.repeat(35);
const NOW = Date.parse('2026-12-10T12:00:00Z');

await test('PC1 an invitation card says only what the invitation message says', () => {
  const made = { coopName: 'Test valley co-op', link: LINK, expiresAt: NOW + 7 * 86400000, reason: 'corridor' };
  const card = invitationCard(made);
  const message = inviteMessage({ ...made, kind: 'invitation' });
  assert.equal(card.title, message.title);
  assert.deepEqual(card.lines, [message.text]);
  assert.equal(card.url, message.url);
  assert.equal(card.foot, CARD_FOOT);
  assert.deepEqual(invitationCard({ ...made, showsMap: true }).lines, [message.text, MAP_LINE]);
  assert.deepEqual(Object.keys(card).sort(), ['ask', 'foot', 'kind', 'lines', 'title', 'url', 'words']);
});

await test('PC2 a notice is made from the public page, with the next public event', () => {
  const coop = {
    id: 'x', name: 'Test valley co-op', region: 'Test valley', summary: 'Neighbors mapping woods. '.repeat(30), memberCount: 9,
    events: [
      { title: 'Past walk', startsAt: '2026-12-01T15:00:00Z', status: 'scheduled', timeZone: 'America/New_York' },
      { title: 'Later walk', startsAt: '2027-01-20T15:00:00Z', status: 'scheduled', timeZone: 'America/New_York' },
      { title: 'Woods walk', startsAt: '2026-12-19T15:00:00Z', status: 'scheduled', timeZone: 'America/New_York' },
      { title: 'Cancelled walk', startsAt: '2026-12-12T15:00:00Z', status: 'cancelled', timeZone: 'America/New_York' },
    ],
  };
  const card = noticeCard(coop, 'https://vergecommon.com/v/mad-river', NOW);
  assert.equal(card.title, 'Test valley co-op');
  assert.equal(card.region, 'Test valley');
  assert.ok(card.lines[0].length <= 320 && card.lines[0].endsWith('…'));
  assert.equal(card.lines[1], 'Next: Woods walk, Saturday, December 19 at 10:00 AM.');
  assert.equal(card.words, 'vergecommon.com/v/mad-river');
  assert.doesNotMatch(JSON.stringify(card), /memberCount|9 members/);
  assert.equal(noticeCard({ name: 'X', summary: '', events: [] }, 'https://vergecommon.com/v/x', NOW).lines.length, 1);
  assert.equal(noticeCard({ name: 'X', region: NOT_SET, summary: '' }, 'https://vergecommon.com/v/x', NOW).region, '', 'a region not chosen yet is left off');
});

await test('PC3 the scan code encodes the printed link, and the printed words can be typed', async () => {
  const svg = await scanCode('https://vergecommon.com/v/mad-river');
  assert.match(svg, /^<svg [^>]*viewBox="0 0 \d+ \d+"/);
  assert.doesNotMatch(svg, /<script|<foreignObject|href=/);
  assert.notEqual(svg, await scanCode('https://vergecommon.com/v/mad-rivers'), 'a different link, a different code');
  assert.equal(typedLink('https://vergecommon.com/v/mad-river'), 'vergecommon.com/v/mad-river');
  assert.equal(typedLink(LINK), LINK.slice('https://'.length));
  const screen = await readFile(new URL('../components/print-card.tsx', import.meta.url), 'utf8');
  assert.match(screen, /scanCode\(card\.url\)/, 'the code is made from the same url the card prints');
  assert.match(screen, /\{sheet\.card\.words\}/);
});

await test('PC4 the words keep the house rules', () => {
  const all = JSON.stringify([
    invitationCard({ coopName: 'A', link: LINK, expiresAt: NOW, showsMap: true }),
    noticeCard({ name: 'A', region: 'B', summary: 'C', events: [] }, 'https://vergecommon.com/v/a', NOW),
  ]);
  assert.doesNotMatch(all, /certif|proven|guarantee|carbon credit|\bAI\b|income|habitat for/i);
});

await test('PC5 a member card: the co-op name, one line, the link as words and a scan code; nothing about people, land or place', async () => {
  const url = 'https://vergecommon.com/v/test-valley';
  const card = memberCard({ coopName: '  Test   Valley Woods ', url, policy: 'open', members: ['PRIVATE PERSON'], parcels: [{ name: 'PRIVATE FIELD' }], region: 'PRIVATE VALLEY' });
  assert.deepEqual(Object.keys(card).sort(), ['ask', 'foot', 'kind', 'lines', 'title', 'url', 'words']);
  assert.equal(card.kind, 'member');
  assert.equal(card.title, 'Test Valley Woods');
  assert.deepEqual(card.lines, [MEMBER_CARD_LINE]);
  assert.equal(card.url, url);
  assert.equal(card.words, 'vergecommon.com/v/test-valley');
  assert.equal(card.ask, 'See the co-op and join:');
  assert.equal(memberCard({ coopName: 'X', url }).ask, 'See the co-op and ask to join:');
  assert.equal(card.foot, CARD_FOOT);
  assert.doesNotMatch(JSON.stringify(card), /PRIVATE/);
  assert.doesNotMatch(JSON.stringify(card), /certif|proven|guarantee|carbon credit|\bAI\b|income|habitat for/i);
  // PC3: the scan code is made from exactly the printed link
  assert.equal(await scanCode(card.url), await scanCode(url));
  const screen = await readFile(new URL('../components/invite-neighbor.tsx', import.meta.url), 'utf8');
  assert.match(screen, /memberCard\(\{ coopName, url: link, policy \}\)/, 'the card uses the same link as the message');
  assert.match(screen, /posts\.memberCard/, 'offered only where TP4 allows');
});
