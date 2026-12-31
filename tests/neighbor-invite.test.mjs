// "Bring in a neighbor" (lib/neighbor-invite.mjs):
//  IV1 the software sends nothing and looks nobody up;
//  IV2 a member is offered only what the co-op allows;
//  IV3 the message holds the co-op's name and the link and says truthfully what the link does; nothing about land, members or place;
//  IV4 an archived co-op invites nobody.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JOIN_WORDS, inviteMessage, inviteText, inviteWays, shareLink } from '../lib/neighbor-invite.mjs';

await test('IV2 IV4 each member is offered only what the co-op allows', () => {
  assert.deepEqual(inviteWays({ visibility: 'private' }, { steward: true }), { invitation: true, publicPage: false, askSteward: false });
  assert.deepEqual(inviteWays({ visibility: 'private' }, { steward: false }), { invitation: false, publicPage: false, askSteward: true });
  assert.deepEqual(inviteWays({ visibility: 'public' }, { steward: false }), { invitation: false, publicPage: true, askSteward: false });
  assert.deepEqual(inviteWays({ visibility: 'public' }, { steward: true }), { invitation: true, publicPage: true, askSteward: false });
  for (const steward of [true, false]) assert.deepEqual(inviteWays({ visibility: 'archived' }, { steward }), { invitation: false, publicPage: false, askSteward: false });
  assert.deepEqual(inviteWays(undefined, { steward: true }), { invitation: false, publicPage: false, askSteward: false });
});

await test('IV3 the message holds the name and the link and says what the link does', () => {
  const expiresAt = Date.parse('2027-05-17T12:00:00Z');
  const invitation = inviteMessage({ coopName: '  Mill   Brook Co-op ', link: 'https://vergecommon.com/join/?invitation=abc', kind: 'invitation', expiresAt });
  assert.deepEqual(Object.keys(invitation).sort(), ['text', 'title', 'url']);
  assert.equal(invitation.title, 'Join Mill Brook Co-op');
  assert.equal(invitation.url, 'https://vergecommon.com/join/?invitation=abc');
  assert.match(invitation.text, /^Mill Brook Co-op is a neighborhood conservation co-op on VergeCommon/);
  assert.match(invitation.text, /works once, until 2027-05-17\./);
  assert.match(invitation.text, /A steward approves each request, and joining commits you to nothing\./);
  assert.match(inviteMessage({ coopName: 'X', link: 'https://vergecommon.com/join/', kind: 'invitation' }).text, /works once, for seven days\./);
  const open = inviteMessage({ coopName: 'Mill Brook Co-op', link: 'https://vergecommon.com/network/?coop=1', kind: 'public' });
  assert.doesNotMatch(open.text, /works once|for you/);
  assert.match(open.text, /approves each request to join/);
  assert.equal(inviteText(open), `${open.text}\nhttps://vergecommon.com/network/?coop=1`);
  assert.equal(inviteMessage({ coopName: '', link: 'http://127.0.0.1:3100/join/', kind: 'public' }).title, 'Our co-op');
  // only the name and the link go in: anything else handed over is ignored
  const stuffed = inviteMessage({ coopName: 'Mill Brook Co-op', link: 'https://vergecommon.com/join/', kind: 'invitation', region: 'PRIVATE VALLEY', members: ['PRIVATE PERSON'], parcels: [{ name: 'PRIVATE FIELD' }], label: 'PRIVATE REMINDER' });
  assert.doesNotMatch(JSON.stringify(stuffed), /PRIVATE/);
  for (const link of ['http://vergecommon.com/join/', 'javascript:alert(1)', 'not a link', '']) assert.throws(() => inviteMessage({ coopName: 'X', link, kind: 'public' }), /link/);
  assert.throws(() => inviteMessage({ coopName: 'X', link: 'https://vergecommon.com/', kind: 'email' }), /Choose/);
  assert.doesNotMatch(invitation.text + open.text, /guarantee|certif|earn|income|carbon/i);
});

await test('IV1 the screen shares through the device or by copying, and never sends', () => {
  const card = readFileSync(new URL('../components/invite-neighbor.tsx', import.meta.url), 'utf8');
  assert.match(card, /navigator\.share/);
  assert.match(card, /clipboard/);
  assert.doesNotMatch(card, /mailto:|sms:|sendEmail|\/api\/(email|sms|messages)/);
  const calls = [...card.matchAll(/fetch\(\s*'([^']+)'/g)].map((m) => m[1]);
  assert.deepEqual(calls, ['/api/invitations'], 'the only request creates the one-time invitation');
});

await test('WJ2 every member of a public co-op shares its short link when it has one, else its landscape (SN1)', () => {
  assert.equal(shareLink('https://vergecommon.com', { id: 'c1', link: 'test-valley' }), 'https://vergecommon.com/v/test-valley');
  assert.equal(shareLink('https://vergecommon.com/anything', { id: 'c1' }), 'https://vergecommon.com/landscape/?coop=c1&invited=1');
  assert.equal(shareLink('https://vergecommon.com', { id: 'c1', link: 'Bad Link' }), 'https://vergecommon.com/landscape/?coop=c1&invited=1');
  assert.throws(() => shareLink('https://vergecommon.com', {}), /public co-op/);
  for (const steward of [true, false]) assert.equal(inviteWays({ visibility: 'public' }, { steward }).publicPage, true);
  const card = readFileSync(new URL('../components/invite-neighbor.tsx', import.meta.url), 'utf8');
  assert.match(card, /shareLink\(location\.origin/);
  assert.doesNotMatch(card, /\/network\/\?coop=\$\{/, 'no hand-built public link');
  assert.match(card, /navigator\.share/);
  assert.match(card, /Copy the message/);
  assert.match(card, /<PrintCard card=\{card\}/);
});

await test('WJ3 the words are truthful for the join policy and still name only the co-op and the link', () => {
  const link = 'https://vergecommon.com/v/test-valley';
  const open = inviteMessage({ coopName: 'Test Valley Woods', link, kind: 'public', policy: 'open' });
  const asks = inviteMessage({ coopName: 'Test Valley Woods', link, kind: 'public', policy: 'approval' });
  assert.equal(open.text, `Come and see our landscape in 3D, and find your land in it. Test Valley Woods is neighbors caring for our land together. ${JOIN_WORDS.open} Your land stays yours, and joining commits you to nothing.`);
  assert.match(open.text, /You can join straight away/);
  assert.doesNotMatch(open.text, /steward approves/);
  assert.match(asks.text, /A steward approves each request/);
  assert.doesNotMatch(asks.text, /straight away/);
  assert.equal(inviteMessage({ coopName: 'X', link, kind: 'public' }).text, inviteMessage({ coopName: 'X', link, kind: 'public', policy: 'approval' }).text, 'absent means approval');
  const single = inviteMessage({ coopName: 'X', link: 'https://vergecommon.com/join/', kind: 'invitation', policy: 'open' });
  assert.match(single.text, /You can join straight away, and joining commits you to nothing\./);
  for (const m of [open, asks, single]) {
    assert.deepEqual(Object.keys(m).sort(), ['text', 'title', 'url']);
    assert.doesNotMatch(m.text, /guarantee|certif|earn|income|carbon|acre|hectare/i);
  }
  const stuffed = inviteMessage({ coopName: 'Test Valley Woods', link, kind: 'public', policy: 'open', region: 'PRIVATE VALLEY', members: ['PRIVATE PERSON'] });
  assert.doesNotMatch(JSON.stringify(stuffed), /PRIVATE/);
});
