import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { newWorkspace, applyCommand, publicWorkspace } from '../lib/network.mjs';
import { coopInviteCard } from '../lib/share-card.mjs';
import { LINK_TAKEN, RESERVED_LINKS, cleanLink, linkFromPath, linkUrl, linkWords, publicPagePath } from '../lib/valley-link.mjs';
import { createValleyLinks, isLinkPath } from '../self-hosted/valley-links.mjs';

const coop = (id = 'c0000000-0000-4000-8000-000000000001') => {
  let s = newWorkspace({ name: 'Test valley co-op', region: 'Test valley', summary: 'Synthetic test only', displayName: 'Steward' }, { id: 'owner' }, 1, 'coop');
  s.id = id;
  let n = 1;
  const run = (op, payload = {}, actor = { id: 'owner' }) => { s = applyCommand(s, actor, { op, payload }, 100 + n, `id-${n++}`); return s; };
  return { get s() { return s; }, run };
};

await test('VL1 a steward sets and clears the link; the shape and reserved words are checked', () => {
  const f = coop();
  f.run('update_coop', { name: 'Test valley co-op', region: 'Test valley', summary: 'Synthetic test only', visibility: 'public' });
  f.run('set_link', { link: '  Mad-River ' });
  assert.equal(f.s.link, 'mad-river');
  f.run('member_status', { id: f.run('request_membership', { name: 'Member' }, { id: 'member' }).audit.at(-1).id, status: 'active' });
  assert.throws(() => f.run('set_link', { link: 'mine' }, { id: 'member' }), /steward/i);
  for (const bad of ['ab', 'a--b', '-ab', 'ab-', 'a b', 'a_b', 'x'.repeat(41), 'café']) assert.throws(() => f.run('set_link', { link: bad }), /3 to 40/, bad);
  for (const word of ['admin', 'api', 'woodland']) assert.throws(() => f.run('set_link', { link: word }), /kept for the site/);
  assert.ok(RESERVED_LINKS.has('share') && RESERVED_LINKS.has('join'));
  f.run('set_link', { link: '' });
  assert.equal('link' in f.s, false);
  assert.deepEqual(cleanLink('ok-123'), { link: 'ok-123' });
  const restricted = coop();
  restricted.s.operatorRestriction = { reason: 'review' };
  assert.throws(() => restricted.run('set_link', { link: 'valley' }), /restricted/);
});

await test('VL2 the server refuses a link another co-op holds', async () => {
  const server = await readFile(new URL('../server/workspaces.ts', import.meta.url), 'utf8');
  assert.match(server, /input\.op === 'set_link' && next\.link/);
  assert.match(server, /WHERE id != \? AND json_extract\(state_json, '\$\.link'\) = \? LIMIT 1/);
  assert.match(server, /throw new DomainError\(LINK_TAKEN, 409\)/);
  assert.match(LINK_TAKEN, /Another co-op already uses that link/);
});

const db = () => {
  const d = new DatabaseSync(':memory:');
  d.exec('CREATE TABLE workspaces (id TEXT PRIMARY KEY, state_json TEXT NOT NULL, visibility TEXT NOT NULL)');
  return d;
};
const put = (d, id, state, visibility) => d.prepare('INSERT INTO workspaces (id, state_json, visibility) VALUES (?, ?, ?)').run(id, JSON.stringify(state), visibility);
const call = (links, method, path) => {
  const res = { status: 0, headers: {}, body: undefined, writeHead(s, h) { this.status = s; this.headers = h; }, end(b) { this.body = b; } };
  links.handle({ method, url: path, headers: { cookie: 'session=abc' } }, res);
  return res;
};

await test('VL3 VL4 only a public, unrestricted co-op opens, to its public page; the rest is one 404', () => {
  const d = db();
  const clock = Date.parse('2026-12-10T12:00:00Z');
  const links = createValleyLinks(d, { now: () => clock });
  put(d, 'open-id', { link: 'mad-river' }, 'public');
  put(d, 'private-id', { link: 'hidden-valley' }, 'private');
  put(d, 'archived-id', { link: 'old-valley' }, 'archived');
  put(d, 'restricted-id', { link: 'held-valley', operatorRestriction: { reason: 'x' } }, 'public');
  put(d, 'twin-a', { link: 'twin' }, 'public');
  put(d, 'twin-b', { link: 'twin' }, 'public');
  const ok = call(links, 'GET', '/v/mad-river');
  assert.equal(ok.status, 302);
  assert.equal(ok.headers.location, publicPagePath('open-id'));
  assert.equal(publicPagePath('open-id'), '/network/?coop=open-id');
  assert.equal(call(links, 'GET', '/v/mad-river/').status, 302, 'a trailing slash is the same link');
  const refusals = ['/v/hidden-valley', '/v/old-valley', '/v/held-valley', '/v/twin', '/v/nobody', '/v/Mad-River', '/v/../share', '/v/', '/v', '/v/a', '/v/mad-river/x'].map((p) => call(links, 'GET', p));
  for (const r of refusals) {
    assert.equal(r.status, 404);
    assert.equal(r.headers.location, undefined);
  }
  assert.equal(new Set(refusals.map((r) => r.body)).size, 1, 'one 404 for all');
  assert.equal(call(links, 'POST', '/v/mad-river').status, 404);
  assert.ok(isLinkPath('/v') && isLinkPath('/v/x') && !isLinkPath('/very') && !isLinkPath('/'));
  assert.equal(linkFromPath('/v/mad-river'), 'mad-river');
  assert.equal(linkFromPath('/v/MAD-RIVER'), null);
});

await test('VL5 a visit is one number per link per day; no cookie, address or browser is kept', async () => {
  const d = db();
  let clock = Date.parse('2026-12-10T12:00:00Z');
  const links = createValleyLinks(d, { now: () => clock });
  put(d, 'open-id', { link: 'mad-river' }, 'public');
  call(links, 'GET', '/v/mad-river');
  call(links, 'GET', '/v/mad-river');
  call(links, 'HEAD', '/v/mad-river');
  call(links, 'GET', '/v/nobody');
  clock += 86400000;
  const res = call(links, 'GET', '/v/mad-river');
  assert.equal(res.headers['set-cookie'], undefined);
  assert.deepEqual(d.prepare('SELECT link, day, visits FROM link_visits ORDER BY day').all().map((r) => ({ ...r })), [
    { link: 'mad-river', day: '2026-12-10', visits: 2 },
    { link: 'mad-river', day: '2026-12-11', visits: 1 },
  ]);
  const columns = d.prepare('PRAGMA table_info(link_visits)').all().map((c) => c.name);
  assert.deepEqual(columns, ['link', 'day', 'visits']);
  assert.deepEqual(links.visits(7), [{ link: 'mad-river', visits: 3 }]);
  const gateway = await readFile(new URL('../self-hosted/server.mjs', import.meta.url), 'utf8');
  assert.match(gateway, /if \(valleyLinks && isLinkPath\(url\.pathname\)\) return valleyLinks\.handle\(req, res\);/);
  const source = await readFile(new URL('../self-hosted/valley-links.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /headers\.(cookie|'user-agent'|'x-forwarded-for')|remoteAddress/);
});

await test('VL6 the public page and the invite card carry the short link', () => {
  const f = coop();
  f.run('update_coop', { name: 'Test valley co-op', region: 'Test valley', summary: 'Synthetic test only', visibility: 'public' });
  assert.equal(publicWorkspace(f.s).link, undefined);
  f.run('set_link', { link: 'mad-river' });
  assert.equal(publicWorkspace(f.s).link, 'mad-river');
  const card = coopInviteCard(publicWorkspace(f.s), 'https://vergecommon.com');
  assert.equal(card.joinUrl, 'https://vergecommon.com/v/mad-river');
  assert.match(card.text, /Join us: https:\/\/vergecommon\.com\/v\/mad-river/);
  assert.equal(linkUrl('https://vergecommon.com/x', 'mad-river'), 'https://vergecommon.com/v/mad-river');
  assert.equal(linkWords('https://vergecommon.com', 'mad-river'), 'vergecommon.com/v/mad-river');
  const held = structuredClone(f.s);
  held.operatorRestriction = { reason: 'x' };
  assert.equal(publicWorkspace(held).link, undefined, 'not shown while restricted');
  const plain = coopInviteCard({ ...publicWorkspace(f.s), link: undefined }, 'https://vergecommon.com');
  assert.match(plain.joinUrl, /\/network\/\?coop=/);
});
