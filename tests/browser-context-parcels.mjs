// Public parcel outlines kept with a landscape, in a real browser (CX1 to CX8,
// lib/context-parcels.mjs): a steward fetches them, the landscape plan reports them apart from
// the woodlots, a member sees totals and no rows, and a steward removes them. Three synthetic
// identities on the DFM watershed fixture set down in Vermont's parcel-map area
// (tests/vermont-fixture.mjs); the parcel map is answered here, so no outside service is asked.
// Run against a local self-hosted build with woodland projects on:
//   VERGE_WOODLAND_DFM=1 ... npm run start:selfhost
//   VERGE_TEST_ORIGIN=http://localhost:3001 node tests/browser-context-parcels.mjs
// Without Chrome installed: VERGE_BROWSER_CHANNEL=bundled (Playwright's own Chromium).
const { chromium } = await import(process.env.VERGE_PLAYWRIGHT_MODULE || 'playwright');
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { vermontWatershed, squareAt } from './vermont-fixture.mjs';
import { CONTEXT_BEFORE, CONTEXT_LABEL } from '../lib/context-parcels.mjs';
import { PARCEL_SOURCES } from '../lib/public-parcels.mjs';
import { STREAM_SOURCE } from '../lib/public-streams.mjs';
import { PLAN_BEFORE, PLAN_LABEL } from '../lib/plan-lines.mjs';

const base = process.env.VERGE_TEST_ORIGIN || 'http://localhost:3000';
assert.ok(['http://localhost:3000', 'http://localhost:3001'].includes(base), 'Browser fixtures are restricted to local development.');
const out = resolve('outputs/context-parcels-review');
await mkdir(out, { recursive: true });
const channel = process.env.VERGE_BROWSER_CHANNEL || 'chrome';
const browser = await chromium.launch({ headless: true, ...(channel === 'bundled' ? {} : { channel }) });
const contexts = await Promise.all(Array.from({ length: 3 }, () => browser.newContext({ viewport: { width: 1440, height: 1100 } })));
const pages = await Promise.all(contexts.map((c) => c.newPage()));
const [steward, reviewer, member] = pages;
const errors = [], external = [], parcelRequests = [], streamRequests = [];
const mark = (name) => console.log('PASS', name);

const v = vermontWatershed();
// The parcel map's answer: one outline over the member's woodlot, eight 150 m squares set on
// the fixture's stream lines (one of them inside that woodlot), and two far from any line. Properties a real answer could carry
// are included so the check can see them dropped.
const onLines = v.layers.streams.slice(0, 8).map((line) => line.geometry.coordinates[Math.floor(line.geometry.coordinates.length / 2)]);
const memberWoodlot = v.parcels[3];
const feature = (ring, n) => ({ type: 'Feature', properties: { OBJECTID: n, OWNER1: 'SYNTHETIC OWNER', SPAN: '000-000' }, geometry: { type: 'Polygon', coordinates: [ring] } });
const answer = { type: 'FeatureCollection', features: [
  feature(memberWoodlot.geometry.coordinates[0], 1),
  ...onLines.map((p, i) => feature(squareAt(p, 150), i + 2)),
  feature(squareAt([-72.7701, 44.2001], 60), 20),
  feature(squareAt([-72.7702, 44.2291], 60), 21),
] };
// The Survey's answer: the fixture's own streams with its order field, and two order-1 branches
// the reviewed layers do not hold, each running into the middle of a stream.
const twig = (line) => { const [x, y] = line.geometry.coordinates[Math.floor(line.geometry.coordinates.length / 2)]; return [[x + 0.0005, y + 0.004], [x + 0.0002, y + 0.002], [x, y]]; };
const surveyAnswer = { type: 'FeatureCollection', features: [
  ...v.layers.streams.map((f, i) => ({ type: 'Feature', properties: { OBJECTID: i, streamorde: f.properties.stream_order, gnis_name: 'Synthetic Brook' }, geometry: f.geometry })),
  ...[v.layers.streams[0], v.layers.streams[3]].map((f, i) => ({ type: 'Feature', properties: { OBJECTID: 100 + i, streamorde: 1 }, geometry: { type: 'LineString', coordinates: twig(f) } })),
] };
for (const page of pages) {
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/*', (route) => {
    const url = route.request().url();
    if (url.startsWith(base) || /^(?:data|blob):/.test(url)) return route.continue();
    if (url.startsWith(STREAM_SOURCE.url)) { streamRequests.push(url); return route.fulfill({ contentType: 'application/geo+json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(surveyAnswer) }); }
    if (url.startsWith(PARCEL_SOURCES[0].url)) { parcelRequests.push(url); return route.fulfill({ contentType: 'application/geo+json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(answer) }); }
    external.push(url);
    return route.abort();
  });
}
const coop = crypto.randomUUID();
let created = false;
async function call(page, data) {
  const r = await page.request.post(base + '/api/workspaces', { headers: { Origin: base }, data });
  const j = await r.json();
  assert.ok(r.ok(), JSON.stringify(j));
  return j;
}
async function state(page = steward) {
  const r = await page.request.get(base + '/api/workspaces?id=' + coop);
  assert.ok(r.ok());
  return r.json();
}
async function command(page, op, payload) {
  const s = await state(page);
  return call(page, { id: coop, version: s.version, op, payload, requestId: crypto.randomUUID() });
}
async function open(page) {
  await page.goto(base + '/workspace/?coop=' + coop);
  await page.getByRole('tab', { name: 'Woodland corridors', exact: true }).click();
  await page.locator('[data-context-parcels], [data-woodland-spine]').first().waitFor();
}
async function landscape(page) {
  const panel = page.locator('[data-woodland-spine]');
  await panel.getByRole('button', { name: 'See the plan for the whole landscape', exact: true }).click();
  const card = panel.locator('[data-spine-result="landscape"]');
  await card.waitFor({ timeout: 60_000 });
  return card;
}
try {
  const suffix = Date.now().toString(36);
  for (const [i, page] of pages.entries()) {
    const r = await page.request.post(base + '/auth/register', { headers: { Origin: base }, form: { acceptTerms: 'yes', username: `context_${suffix}_${i}`, displayName: ['Context steward', 'Review steward', 'Woodlot member'][i], password: 'Synthetic browser fixture password 2026!' } });
    assert.equal(r.status(), 201);
  }
  const about = { name: 'Context browser fixture', region: 'Synthetic', summary: 'Disposable local acceptance fixture' };
  await call(steward, { op: 'create', requestId: coop, payload: { ...about, displayName: 'Context steward' } });
  created = true;
  await command(steward, 'update_coop', { ...about, visibility: 'public' });
  for (const [page, name] of [[reviewer, 'Review steward'], [member, 'Woodlot member']]) {
    await call(page, { id: coop, op: 'request_membership', requestId: crypto.randomUUID(), payload: { name } });
    const pending = (await state()).state.members.find((m) => m.name === name);
    await command(steward, 'member_status', { id: pending.id, status: 'active' });
    if (page === reviewer) await command(steward, 'member_role', { id: pending.id, role: 'steward' });
  }
  const project = (await command(steward, 'create_project', { name: 'Synthetic Vermont watershed', summary: 'Keep the spine linked', region: 'Synthetic', kind: 'woodland' })).state.projects[0].id;
  // One woodlot, the member's, with a reviewed boundary.
  const recorded = await command(member, 'record_parcel', { projectId: project, name: 'Woodlot 4', landReference: 'Synthetic woodlot-4', areaSquareMetres: 1, consentReference: 'Synthetic holder statement' });
  const parcel = recorded.state.parcels.find((p) => p.name === 'Woodlot 4');
  await command(reviewer, 'review_parcel', { id: parcel.id, decision: 'approve' });
  const withBoundary = await command(member, 'save_boundary', { parcelId: parcel.id, geometry: memberWoodlot.geometry, consentReference: 'Synthetic boundary statement' });
  await command(reviewer, 'review_boundary', { parcelId: parcel.id, id: withBoundary.state.parcels.find((p) => p.id === parcel.id).boundaries.at(-1).id, decision: 'approve' });
  const saved = await command(steward, 'save_woodland_layers', { projectId: project, layers: v.layers, params: v.params, notes: 'Synthetic watershed set down in Vermont' });
  await command(reviewer, 'review_woodland_layers', { id: saved.state.woodlandLayers.at(-1).id, decision: 'approve', note: 'Checked against the synthetic map' });
  mark('A woodland project in Vermont’s parcel-map area with reviewed lines and one member’s woodlot');

  await open(steward);
  const card = steward.locator('[data-context-parcels]');
  await card.getByText('No public parcel lines are stored for this project.', { exact: true }).waitFor();
  assert.equal((await card.locator('[data-context-note]').innerText()).trim(), CONTEXT_BEFORE);
  assert.equal((await card.locator('[data-context-fetch]').innerText()).trim(), CONTEXT_LABEL);
  assert.equal(parcelRequests.length, 0);
  // Before any outline is stored the landscape plan has no public part.
  const plain = await landscape(steward);
  assert.equal(await plain.locator('[data-landscape-public]').count(), 0);
  mark('CX7 before the press the note says who is contacted and what will be stored; nothing has been asked');

  await card.locator('[data-context-fetch]').click();
  await card.getByText('Stored 11 parcel outlines.', { exact: false }).waitFor({ timeout: 30_000 });
  assert.equal(parcelRequests.length, 1);
  const asked = new URL(parcelRequests[0]);
  assert.equal(asked.searchParams.get('geometry'), '-72.8,44.19,-72.77,44.23');
  assert.equal(asked.searchParams.get('outFields'), 'OBJECTID');
  assert.ok(!/coop|member|project|user/i.test(asked.search));
  const stored = (await state(steward)).state.contextParcels;
  assert.equal(stored.length, 1);
  assert.deepEqual(Object.keys(stored[0]).sort(), ['box', 'credit', 'fetchedAt', 'id', 'outlines', 'projectId', 'source']);
  assert.equal(stored[0].outlines.length, 11);
  assert.ok(!/SYNTHETIC OWNER|000-000|OBJECTID/.test(JSON.stringify(stored)));
  await card.getByText('11 public parcel outlines are stored for this project', { exact: false }).waitFor();
  assert.equal(await card.getAttribute('data-context-count'), '11');
  mark('CX2/CX7 one request with the rounded box and only the row number; 11 outlines stored as shapes, nothing else');

  await open(steward);
  const withPublic = await landscape(steward);
  const block = withPublic.locator('[data-landscape-public]');
  await block.waitFor();
  const words = (await block.innerText()).replace(/\s+/g, ' ');
  assert.match(words, /Of the 11 public parcel outlines stored for this landscape, the plan crosses 7 whose owners have not joined/);
  // One of the squares on the lines lies inside the member's woodlot, so two outlines are joined.
  assert.match(words, /2 outlines are covered by a member’s woodlot and counted there/);
  assert.match(words, /Nothing about its owner is held, and nothing here is agreed by them/);
  assert.equal(await block.locator('tbody tr').count(), 7);
  assert.match(await block.locator('tbody tr').first().innerText(), /^No\. \d+/);
  assert.equal(await withPublic.locator('table').first().locator('tbody tr').count(), 1, 'the member’s woodlot is the one woodlot row');
  assert.ok(!/NaN|undefined/.test(await withPublic.innerText()));
  await withPublic.screenshot({ path: out + '/steward-landscape-public.png' });
  mark('CX5/CX6 the plan crosses 7 public parcels listed apart from the woodlots; the two under the member’s woodlot are counted as joined');

  await open(member);
  const memberCard = member.locator('[data-context-parcels]');
  await memberCard.getByText('11 public parcel outlines are stored for this project', { exact: false }).waitFor();
  assert.equal(await memberCard.locator('button').count(), 0);
  const memberPlan = await landscape(member);
  const memberBlock = memberPlan.locator('[data-landscape-public]');
  assert.match((await memberBlock.innerText()).replace(/\s+/g, ' '), /the plan crosses 7 whose owners have not joined/);
  assert.equal(await memberBlock.locator('tbody tr').count(), 0);
  const refused = await member.request.post(base + '/api/workspaces', { headers: { Origin: base }, data: { id: coop, version: (await state(member)).version, op: 'remove_context_parcels', payload: { projectId: project }, requestId: crypto.randomUUID() } });
  assert.ok(!refused.ok());
  mark('CX1/CX8 a member sees the stored outlines and the totals, no rows and no buttons, and cannot remove them');

  // PL1 to PL6: stream lines of every order, stored for the plan alone.
  await open(steward);
  const planCard = steward.locator('[data-plan-lines]');
  await planCard.getByText('No stream lines are stored for the plan. The landscape plan is drawn on the reviewed lines.', { exact: true }).waitFor();
  assert.equal((await planCard.locator('[data-plan-note]').innerText()).trim(), PLAN_BEFORE);
  assert.equal((await planCard.locator('[data-plan-fetch]').innerText()).trim(), PLAN_LABEL);
  assert.equal(streamRequests.length, 0);
  const branchesBefore = Number(/(\d+) branches/.exec(await (await landscape(steward)).innerText())[1]);
  const layersBefore = JSON.stringify((await state(steward)).state.woodlandLayers);
  await planCard.locator('[data-plan-fetch]').click();
  await planCard.locator('[data-plan-fetched]').waitFor({ timeout: 30_000 });
  assert.equal(streamRequests.length, 1);
  assert.match(await planCard.locator('[data-plan-note]').innerText(), /^\d+ stream lines of every order came back\. They are not stored yet\.$/);
  assert.equal((await state(steward)).state.planLines, undefined, 'fetching stores nothing');
  // The fixture's reviewed widths reach order 1, so no width is asked for.
  assert.equal(await planCard.locator('input').count(), 0);
  await planCard.locator('[data-plan-store]').click();
  await planCard.getByText(/^Stored \d+ stream lines for the plan\./).waitFor({ timeout: 30_000 });
  const heldLines = (await state(steward)).state.planLines;
  assert.equal(heldLines.length, 1);
  assert.deepEqual(Object.keys(heldLines[0]).sort(), ['box', 'fetchedAt', 'id', 'lines', 'projectId', 'source']);
  assert.ok(heldLines[0].lines.every((l) => Object.keys(l).sort().join() === 'coordinates,order'));
  assert.ok(!/Synthetic Brook|OBJECTID/.test(JSON.stringify(heldLines)));
  assert.equal(JSON.stringify((await state(steward)).state.woodlandLayers), layersBefore, 'the reviewed layers are untouched');
  await open(steward);
  const onPlanLines = await landscape(steward);
  const planText = (await onPlanLines.innerText()).replace(/\s+/g, ' ');
  assert.match(planText, new RegExp(`Drawn on the ${heldLines[0].lines.length} stream lines of every order stored for the plan, and the reviewed links\\.`));
  assert.match(planText, /A corridor on every line of the plan would put \d+% of the landscape/);
  assert.ok(Number(/(\d+) branches/.exec(planText)[1]) > branchesBefore - 12, planText.slice(0, 200));
  assert.ok(!/NaN|undefined/.test(planText));
  await onPlanLines.screenshot({ path: out + '/steward-landscape-plan-lines.png' });
  mark(`PL1-PL6 ${heldLines[0].lines.length} stream lines fetched on one press, stored on a second, and the landscape plan is drawn on them; the reviewed layers are untouched`);
  await steward.locator('[data-plan-remove]').click();
  await steward.locator('[data-plan-lines]').getByText('No stream lines are stored for the plan.', { exact: false }).waitFor();
  assert.equal((await state(steward)).state.planLines, undefined);
  mark('PL1 a steward removes the plan lines and nothing is left');

  await open(steward);
  await steward.locator('[data-context-remove]').click();
  await steward.locator('[data-context-parcels]').getByText('No public parcel lines are stored for this project.', { exact: true }).waitFor();
  assert.equal((await state(steward)).state.contextParcels, undefined);
  mark('CX4 a steward removes them and nothing is left');

  assert.deepEqual(errors, []);
  assert.deepEqual(external.filter((u) => !u.startsWith('https://tiles.openfreemap.org/')), []);
  assert.equal(streamRequests.length, 1);
  assert.equal(parcelRequests.length, 1);
  mark('No browser errors; the parcel map was asked once and no other outside service at all');
} finally {
  if (created) await command(steward, 'update_coop', { name: 'Context browser fixture', region: 'Synthetic', summary: 'Disposable local acceptance fixture', visibility: 'archived' }).catch(() => {});
  await browser.close();
}
