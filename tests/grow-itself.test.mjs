// The app grows itself: every landowner can be a founder, and public co-ops can be found
// (lib/quick-start.mjs GS1-GS4, lib/next-step.mjs GS5, lib/findable.mjs GS6-GS7). Synthetic data.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import {
  QUICK_PROGRESS,
  SHARE_PRIVATE,
  SHARE_PUBLIC,
  quickStart,
  runQuickStart,
  shareLink,
  shareName,
  shareSummary,
} from '../lib/quick-start.mjs';
import { applyCommand, newWorkspace, publicWorkspace } from '../lib/network.mjs';
import { joinPolicy } from '../lib/join-policy.mjs';
import { coopMeta, coopSitemap, findable } from '../lib/findable.mjs';
import { createValleyLinks, SITEMAP_PATH } from '../self-hosted/valley-links.mjs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const ring = [[-72.80, 44.20], [-72.796, 44.20], [-72.796, 44.203], [-72.80, 44.203], [-72.80, 44.20]];
const geometry = { type: 'Polygon', coordinates: [ring] };
const LAND = 'SECRET HOLLOW LOT';
let n = 0;
const newId = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;

/** Runs the start's steps through the same command code the server uses. */
function server(user = { id: 'founder' }, failOn = '') {
  let state = null;
  let t = Date.parse('2026-12-12T12:00:00Z');
  const send = async (body) => {
    if (body.op === failOn) throw new Error('The server said no.');
    t += 1000;
    if (body.op === 'create') {
      state = newWorkspace({ ...body.payload, displayName: 'PRIVATE FOUNDER NAME' }, user, t, 'c0000000-0000-4000-8000-000000000001');
      state.id = 'c0000000-0000-4000-8000-000000000001';
      return { id: state.id, version: 1, state };
    }
    state = applyCommand(state, user, { op: body.op, payload: body.payload }, t, body.requestId);
    return { version: 1, state };
  };
  return { send, get state() { return state; } };
}

await test('GS1 a landowner starting alone chooses; neither answer is picked for them', () => {
  const screen = read('../components/quick-start.tsx');
  assert.match(screen, /useState<'' \| 'public' \| 'private'>\(''\)/, 'nothing chosen at first');
  assert.match(screen, /disabled=\{busy \|\| \(!coop && !share\)\}/, 'nothing runs until they choose');
  assert.match(screen, /\{!coop && \(\s*<fieldset className="quick-start-share" data-quick-share>/, 'a member who joined is not asked');
  assert.match(screen, /share: !coop && share === 'public' \? \{ place \} : null/);
  assert.match(SHARE_PUBLIC, /The name and outline of my land stay private\./);
  assert.match(SHARE_PRIVATE, /make it public later under Settings/);
  // a member adding land to a co-op they joined: no public steps even if asked
  const joined = quickStart({ landName: LAND, land: 'woods', geometry, confirmed: true, joined: true, share: { place: 'Moretown' }, newId });
  assert.deepEqual(joined.steps.map((s) => s.op), ['create_project', 'record_parcel', 'save_boundary']);
  // private stays exactly the short start as before
  const kept = quickStart({ landName: LAND, land: 'woods', geometry, confirmed: true, share: null, newId });
  assert.deepEqual(kept.steps.map((s) => s.op), ['create', 'create_project', 'record_parcel', 'save_boundary']);
});

await test('GS2 a public start is for a place: named for it, open to neighbors, with a short link, by existing commands', async () => {
  assert.equal(shareName('  Moretown '), 'Moretown Woods');
  assert.equal(shareLink('Moretown'), 'moretown-woods');
  assert.equal(shareLink('Mad River Valley'), 'mad-river-valley-woods');
  assert.equal(shareLink('Saint-Jérôme'), 'saint-jerome-woods');
  assert.equal(shareLink('!!!'), '');
  assert.ok(shareLink('A very long valley name that goes on and on and on').length <= 40);
  const plan = quickStart({ landName: LAND, land: 'woods', geometry, confirmed: true, share: { place: 'Moretown' }, newId });
  assert.deepEqual(plan.steps.map((s) => s.op), ['create', 'create_project', 'record_parcel', 'save_boundary', 'update_coop', 'set_join_policy', 'set_link']);
  const [update, policy, link] = plan.steps.slice(4);
  assert.deepEqual(update.payload, { name: 'Moretown Woods', region: 'Moretown, Vermont', summary: shareSummary('Moretown'), visibility: 'public' });
  assert.deepEqual(policy.payload, { policy: 'open' });
  assert.deepEqual(link.payload, { link: 'moretown-woods' });
  assert.equal(new Set(plan.steps.map((s) => s.requestId)).size, plan.steps.length, 'each step its own request id');
  assert.deepEqual(quickStart({ landName: LAND, land: 'woods', geometry, confirmed: true, share: { place: '  ' }, newId }), { ok: false, error: 'Name your town or valley, so neighbors can find the co-op.' });
  const s = server();
  const result = await runQuickStart(plan.steps, s.send);
  assert.equal(result.ok, true);
  assert.equal(s.state.visibility, 'public');
  assert.equal(s.state.name, 'Moretown Woods');
  assert.equal(joinPolicy(s.state), 'open');
  assert.equal(s.state.link, 'moretown-woods');
  assert.equal(s.state.parcels.length, 1, 'the land is in the co-op');
});

await test('GS3 the land and the person stay private on the public co-op', async () => {
  const s = server();
  await runQuickStart(quickStart({ landName: LAND, land: 'woods', geometry, confirmed: true, share: { place: 'Moretown' }, newId }).steps, s.send);
  const shown = JSON.stringify(publicWorkspace(s.state));
  for (const secret of [LAND, 'PRIVATE FOUNDER NAME', '-72.8', '44.2', 'areaSquareMetres'])
    assert.ok(!shown.includes(secret), secret);
  for (const payload of quickStart({ landName: LAND, land: 'woods', geometry, confirmed: true, share: { place: 'Moretown' }, newId }).steps.slice(4).map((s) => s.payload))
    assert.doesNotMatch(JSON.stringify(payload), /SECRET HOLLOW LOT/);
  assert.match(shareSummary('Moretown'), /^Neighbors in Moretown growing old woods back together/);
  assert.doesNotMatch(shareSummary('Moretown'), /certif|guarantee|carbon|income|wildlife will/i);
});

await test('GS4 a taken short link leaves the co-op without one; a failed public step says the co-op is still private', async () => {
  const plan = quickStart({ landName: LAND, land: 'woods', geometry, confirmed: true, share: { place: 'Moretown' }, newId });
  const noLink = server(undefined, 'set_link');
  const ok = await runQuickStart(plan.steps, noLink.send);
  assert.equal(ok.ok, true);
  assert.equal(noLink.state.visibility, 'public');
  assert.equal(noLink.state.link, undefined);
  const stillPrivate = server(undefined, 'update_coop');
  const failed = await runQuickStart(quickStart({ landName: LAND, land: 'woods', geometry, confirmed: true, share: { place: 'Moretown' }, newId }).steps, stillPrivate.send);
  assert.equal(failed.ok, false);
  assert.equal(failed.message, `${QUICK_PROGRESS.update_coop} The server said no.`);
  assert.equal(stillPrivate.state.visibility, 'private');
  assert.equal(stillPrivate.state.parcels.length, 1, 'the land was saved');
});

await test('GS5 a founder who started a public co-op with land is the first to invite', () => {
  const lib = read('../lib/next-step.mjs');
  assert.match(lib, /export function justJoined\(view, \{ now = Date\.now\(\) \} = \{\}\) \{\s*if \(view\?\.visibility !== 'public'\) return false;/);
  assert.doesNotMatch(lib, /if \(isOwner \|\|/);
});

await test('GS6 a public co-op page has its own title and description from its public projection only', () => {
  const coop = { id: 'c1', visibility: 'public', name: 'Moretown Woods', region: 'Moretown', summary: shareSummary('Moretown'), members: [{ name: 'PRIVATE PERSON' }], parcels: [{ name: LAND }] };
  const meta = coopMeta(coop);
  assert.deepEqual(meta, { title: 'Moretown Woods: a conservation co-op in Moretown · VergeCommon', description: shareSummary('Moretown'), path: '/network/?coop=c1' });
  assert.doesNotMatch(JSON.stringify(meta), /PRIVATE|SECRET/);
  assert.equal(coopMeta({ ...coop, region: 'Not set yet' }).title, 'Moretown Woods: a conservation co-op · VergeCommon');
  assert.equal(coopMeta({ ...coop, visibility: 'private' }), null);
  assert.equal(coopMeta({ ...coop, operatorRestriction: { reportId: 'r' } }), null);
  assert.equal(coopMeta({ ...coop, summary: 'I will kill you' }), null, 'awaiting moderation');
  const page = read('../app/network/page.tsx');
  assert.match(page, /export async function generateMetadata/);
  assert.match(page, /publicCoopMeta\(\(await searchParams\)\.coop\)/);
  const server = read('../server/public-coop.ts');
  assert.match(server, /coopMeta\(\{ \.\.\.JSON\.parse\(row\.state_json\), id \}\)/);
});

await test('GS7 the co-op sitemap lists only findable co-ops by their public page', () => {
  const rows = [
    { id: 'c1', updatedAt: Date.parse('2026-12-12T12:00:00Z'), state: { visibility: 'public', name: 'Moretown Woods', region: 'Moretown', summary: 'Neighbors.', members: [{ name: 'PRIVATE PERSON' }] } },
    { id: 'c2', updatedAt: 1, state: { visibility: 'private', name: 'Hidden', region: 'x', summary: 'y' } },
    { id: 'c3', updatedAt: 1, state: { visibility: 'public', name: 'Restricted', region: 'x', summary: 'y', operatorRestriction: { reportId: 'r' } } },
    { id: 'c4', updatedAt: 1, state: { visibility: 'public', name: 'Bad', region: 'x', summary: 'I will kill you' } },
    { id: 'c&5', updatedAt: NaN, state: { visibility: 'public', name: 'Amp', region: 'x', summary: 'y' } },
  ];
  const xml = coopSitemap(rows, 'https://vergecommon.com/anything');
  const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  assert.deepEqual(locs, ['https://vergecommon.com/network/?coop=c1', 'https://vergecommon.com/network/?coop=c%265']);
  assert.match(xml, /<lastmod>2026-12-12<\/lastmod>/);
  assert.doesNotMatch(xml, /PRIVATE|Moretown Woods|Hidden|Restricted/);
  assert.equal(findable(null), false);
  assert.equal(coopSitemap([], 'https://vergecommon.com'), '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n</urlset>\n');
  // the gateway answers it from the records, read-only, and robots.txt points to it
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE workspaces (id TEXT, visibility TEXT, state_json TEXT, updated_at INTEGER)');
  db.prepare('INSERT INTO workspaces VALUES (?,?,?,?)').run('c1', 'public', JSON.stringify(rows[0].state), rows[0].updatedAt);
  db.prepare('INSERT INTO workspaces VALUES (?,?,?,?)').run('c2', 'private', JSON.stringify(rows[1].state), 1);
  const links = createValleyLinks(db);
  let head; let body = '';
  links.sitemap({ method: 'GET' }, { writeHead: (status, headers) => { head = { status, headers }; }, end: (b) => { body = b ?? ''; } }, 'https://vergecommon.com');
  assert.equal(head.status, 200);
  assert.match(head.headers['content-type'], /application\/xml/);
  assert.match(body, /coop=c1/);
  assert.doesNotMatch(body, /coop=c2/);
  links.sitemap({ method: 'POST' }, { writeHead: (status) => { head = { status }; }, end: () => {} }, 'https://vergecommon.com');
  assert.equal(head.status, 405);
  assert.equal(SITEMAP_PATH, '/sitemap-coops.xml');
  assert.match(read('../self-hosted/server.mjs'), /if \(valleyLinks && url\.pathname === SITEMAP_PATH\) return valleyLinks\.sitemap\(req, res, origin\);/);
  assert.match(read('../public/robots.txt'), /^Sitemap: https:\/\/vergecommon\.com\/sitemap-coops\.xml$/m);
  assert.match(read('../public/llms.txt'), /https:\/\/vergecommon\.com\/try\//);
});
