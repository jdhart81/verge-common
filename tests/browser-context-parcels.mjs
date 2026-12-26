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
import { FOREST_SOURCES, FOREST_BEFORE, FOREST_LABEL } from '../lib/forest-layers.mjs';

const base = process.env.VERGE_TEST_ORIGIN || 'http://localhost:3000';
assert.ok(['http://localhost:3000', 'http://localhost:3001'].includes(base), 'Browser fixtures are restricted to local development.');
const out = resolve('outputs/context-parcels-review');
await mkdir(out, { recursive: true });
const channel = process.env.VERGE_BROWSER_CHANNEL || 'chrome';
const browser = await chromium.launch({ headless: true, ...(channel === 'bundled' ? {} : { channel }) });
const contexts = await Promise.all(Array.from({ length: 3 }, () => browser.newContext({ viewport: { width: 1440, height: 1100 } })));
const pages = await Promise.all(contexts.map((c) => c.newPage()));
const [steward, reviewer, member] = pages;
const errors = [], external = [], parcelRequests = [], streamRequests = [], forestRequests = [];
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
// The forest map's and the road map's answers (FL2): four blocks around the fixture's streams and
// two roads between them, as in tests/forest-layers.test.mjs, with fields a real answer carries.
const fAt = (x, y) => [Math.round((-72.8 + x) * 1e5) / 1e5, Math.round((44.2 + y) * 1e5) / 1e5];
const fRect = (x0, y0, x1, y1) => [fAt(x0, y0), fAt(x1, y0), fAt(x1, y1), fAt(x0, y1), fAt(x0, y0)];
const blockAnswer = { type: 'FeatureCollection', features: [fRect(-0.005, 0.013, 0.009, 0.022), fRect(0.01, 0.013, 0.017, 0.0225), fRect(0.002, 0.004, 0.01, 0.012), fRect(0.0215, 0.0005, 0.0245, 0.003)]
  .map((ring, i) => ({ type: 'Feature', properties: { OBJECTID: 1600 + i, cons_pct: 12.5, ACRES: 100 }, geometry: { type: 'Polygon', coordinates: [ring] } })) };
const roadAnswer = { type: 'FeatureCollection', features: [
  { type: 'Feature', properties: { OBJECTID: 1, AOTCLASS: 30, PRIMARYNAME: 'SYNTHETIC HIGHWAY' }, geometry: { type: 'LineString', coordinates: [fAt(0.0095, 0.0122), fAt(0.0095, 0.0235)] } },
  { type: 'Feature', properties: { OBJECTID: 2, AOTCLASS: 3, PRIMARYNAME: 'SYNTHETIC ROAD' }, geometry: { type: 'LineString', coordinates: [fAt(-0.001, 0.0125), fAt(0.02, 0.0125)] } },
] };
for (const page of pages) {
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/*', (route) => {
    const url = route.request().url();
    if (url.startsWith(base) || /^(?:data|blob):/.test(url)) return route.continue();
    if (url.startsWith(STREAM_SOURCE.url)) { streamRequests.push(url); return route.fulfill({ contentType: 'application/geo+json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(surveyAnswer) }); }
    // With VERGE_MAP_SHOT the background map gets an empty style, so the co-op's own layers draw without the tile host.
    if (process.env.VERGE_MAP_SHOT && url === 'https://tiles.openfreemap.org/styles/liberty') return route.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ version: 8, sources: {}, layers: [{ id: 'paper', type: 'background', paint: { 'background-color': '#f4f4ef' } }], glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf' }) });
    if (url.startsWith(FOREST_SOURCES[0].blocks.url)) { forestRequests.push(url); return route.fulfill({ contentType: 'application/geo+json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(blockAnswer) }); }
    if (url.startsWith(FOREST_SOURCES[0].roads.url)) { forestRequests.push(url); return route.fulfill({ contentType: 'application/geo+json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(roadAnswer) }); }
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

  // ---- forest blocks and roads, and where the blocks join (FL1 to FL7, JN1 to JN4)
  await open(steward);
  const forestCard = steward.locator('[data-forest-layers]');
  await forestCard.scrollIntoViewIfNeeded();
  assert.equal((await forestCard.locator('[data-forest-note]').innerText()).trim(), FOREST_BEFORE);
  assert.equal((await forestCard.locator('[data-forest-fetch]').innerText()).trim(), FOREST_LABEL);
  assert.equal(forestRequests.length, 0, 'nothing is asked for before the press');
  const joinsButton = steward.getByRole('button', { name: 'See where the forest blocks join', exact: true });
  assert.ok(await joinsButton.isDisabled(), 'no reading before the layers are stored');
  await forestCard.locator('[data-forest-fetch]').click();
  await forestCard.getByText('Stored.', { exact: false }).waitFor({ timeout: 30_000 });
  assert.equal(forestRequests.length, 2);
  for (const u of forestRequests) assert.ok(!/coop|member|user|woodlot/i.test(u), u);
  const heldForest = (await state(steward)).state.forestLayers;
  assert.equal(heldForest.length, 1);
  assert.deepEqual([heldForest[0].blocks.length, heldForest[0].roads.length], [4, 2]);
  assert.ok(!/SYNTHETIC|cons_pct|ACRES|OBJECTID/.test(JSON.stringify(heldForest)), 'only outlines, lines and a highway flag are kept');
  assert.equal(Math.min(...heldForest[0].blocks.flatMap((b) => b.rings.flat().map((p) => p[0]))), heldForest[0].box[0], 'a block is cut at the edge of the box');
  await forestCard.getByText('4 forest blocks and 2 road lines (1 of them state highway) are stored', { exact: false }).waitFor();
  await joinsButton.click();
  const joinsCard = steward.locator('[data-spine-result="joins"]');
  await joinsCard.waitFor({ timeout: 60_000 });
  assert.equal(await joinsCard.getAttribute('data-status'), 'ok');
  assert.equal(await joinsCard.getAttribute('data-joins'), '1');
  const joinsText = (await joinsCard.innerText()).replace(/\s+/g, ' ');
  assert.match(joinsText, /4 forest blocks lie in this landscape\. The stream lines join them into 3 groups \(1 block is reached by no stream\)\. 1 join, 0\.1 km in all, would make 2 groups; 1 of 1 crosses a road\./);
  assert.match(joinsText, /of the plan’s corridor \(\d+ of \d+ ha\) lies inside a forest block/);
  assert.match(joinsText, /The joins to look at first/);
  assert.ok(!/NaN|undefined/.test(joinsText), joinsText.slice(0, 300));
  const link = await joinsCard.locator('a[href^="https://www.openstreetmap.org/"]').first().getAttribute('href');
  assert.match(link, /mlat=44\.2\d+&mlon=-72\.7\d+/);
  await joinsCard.screenshot({ path: out + '/steward-joins.png' });
  // JN2 on the map, when asked for (VERGE_MAP_SHOT=1): the background map loads tiles from its
  // own host, so this step is left out of the run that proves no other service is contacted.
  if (process.env.VERGE_MAP_SHOT) {
    const editor = steward.locator('.woodland-map-editor, [data-woodland-editor]').first();
    await steward.getByRole('button', { name: 'Load background map', exact: true }).first().click();
    const mapBox = steward.locator('[data-forest-joins]').first();
    await mapBox.waitFor({ timeout: 30_000 });
    assert.deepEqual([await mapBox.getAttribute('data-forest-blocks'), await mapBox.getAttribute('data-forest-roads'), await mapBox.getAttribute('data-forest-joins'), await mapBox.getAttribute('data-forest-places')], ['4', '2', '1', '5']);
    await steward.waitForTimeout(4000);
    await mapBox.scrollIntoViewIfNeeded();
    await mapBox.screenshot({ path: out + '/steward-forest-map.png' });
    void editor;
    mark('JN2 the map carries 4 blocks, 2 roads, 1 join and 5 places');
  }
  mark('FL1-FL4 forest blocks and roads fetched and stored on one press, as outlines and lines only, cut to the box; JN1-JN2 the joins are read: 3 groups, 1 join across a road');
  // JN3: a member sees the same reading, and no fetch button.
  await open(member);
  assert.equal(await member.locator('[data-forest-fetch]').count(), 0);
  await member.getByRole('button', { name: 'See where the forest blocks join', exact: true }).click();
  const memberJoins = member.locator('[data-spine-result="joins"]');
  await memberJoins.waitFor({ timeout: 60_000 });
  assert.equal(await memberJoins.getAttribute('data-joins'), '1');
  mark('JN3 a member sees the same joins and cannot fetch or remove the layers');
  // ---- how woodlots off the plan tie in (TI1 to TI5)
  await member.getByRole('button', { name: 'See how woodlots off the plan tie in', exact: true }).click();
  const memberTie = member.locator('[data-spine-result="tiein"]');
  await memberTie.waitFor({ timeout: 60_000 });
  assert.equal(await memberTie.getAttribute('data-status'), 'ok');
  const memberTieText = (await memberTie.innerText()).replace(/\s+/g, ' ');
  assert.match(memberTieText, /Of \d+ mapped woodlots?, the plan’s corridors already reach \d+\./);
  assert.match(memberTieText, /You see the woodlots you recorded\. Stewards see every woodlot\./);
  assert.ok(!/NaN|undefined/.test(memberTieText), memberTieText.slice(0, 300));
  await open(steward);
  await steward.getByRole('button', { name: 'See how woodlots off the plan tie in', exact: true }).click();
  const stewardTie = steward.locator('[data-spine-result="tiein"]');
  await stewardTie.waitFor({ timeout: 60_000 });
  assert.equal(await stewardTie.getAttribute('data-status'), 'ok');
  assert.ok(Number(await stewardTie.getAttribute('data-rows')) >= Number(await memberTie.getAttribute('data-rows')));
  const stewardTieText = (await stewardTie.innerText()).replace(/\s+/g, ' ');
  assert.ok(!/Roads were not read/.test(stewardTieText), 'the stored roads are read');
  assert.ok(!/NaN|undefined/.test(stewardTieText), stewardTieText.slice(0, 300));
  await stewardTie.screenshot({ path: out + '/steward-tiein.png' });
  mark('TI1-TI3 the tie-in is read for a member (own woodlots) and a steward (every woodlot), with the stored roads');
  // ---- ground a member will keep (KG1 to KG5), and the tie-in reading on it (TI6)
  const keptCard = member.locator('[data-kept-ground]');
  await keptCard.waitFor({ timeout: 15_000 });
  assert.equal(await keptCard.getAttribute('data-kept-count'), '0');
  assert.match((await keptCard.innerText()).replace(/\s+/g, ' '), /No ground is marked as kept on this woodlot\./);
  assert.match((await keptCard.innerText()).replace(/\s+/g, ' '), /protects nothing by itself/);
  assert.equal(await steward.locator('[data-kept-ground]').count(), 0, 'a steward with no woodlot of their own is shown no card');
  const wr = memberWoodlot.geometry.coordinates[0];
  const cx = wr.slice(0, -1).reduce((t, q) => t + q[0], 0) / (wr.length - 1), cy = wr.slice(0, -1).reduce((t, q) => t + q[1], 0) / (wr.length - 1);
  const keptPatch = { type: 'Polygon', coordinates: [[[cx - 0.0008, cy - 0.0008], [cx + 0.0008, cy - 0.0008], [cx + 0.0008, cy + 0.0008], [cx - 0.0008, cy + 0.0008], [cx - 0.0008, cy - 0.0008]]] };
  const keptRefused = await steward.request.post(base + '/api/workspaces', { headers: { Origin: base }, data: { id: coop, version: (await state(steward)).version, op: 'set_kept_ground', payload: { parcelId: parcel.id, geometry: keptPatch }, requestId: crypto.randomUUID() } });
  assert.equal(keptRefused.status(), 403, 'a steward cannot mark it for the member');
  await keptCard.locator('[data-kept-open]').click();
  await keptCard.getByRole('button', { name: 'Save this patch', exact: true }).waitFor();
  await keptCard.getByRole('button', { name: 'Cancel', exact: true }).click();
  await command(member, 'set_kept_ground', { parcelId: parcel.id, geometry: keptPatch });
  await open(member);
  const keptAfter = member.locator('[data-kept-ground]');
  await keptAfter.waitFor({ timeout: 15_000 });
  assert.equal(await keptAfter.getAttribute('data-kept-count'), '1');
  assert.match((await keptAfter.innerText()).replace(/\s+/g, ' '), /\d+\.\d\d ha is marked as ground you will keep/);
  await member.getByRole('button', { name: 'See how woodlots off the plan tie in', exact: true }).click();
  const keptTie = member.locator('[data-spine-result="tiein"]');
  await keptTie.waitFor({ timeout: 60_000 });
  assert.equal(await keptTie.getAttribute('data-status'), 'ok');
  assert.match((await keptTie.innerText()).replace(/\s+/g, ' '), /ha kept/, 'the row says the kept ground was the node');
  await keptAfter.screenshot({ path: out + '/member-kept.png' });
  await keptAfter.locator('[data-kept-remove]').click();
  await keptAfter.getByText('No ground is marked as kept on this woodlot.', { exact: true }).waitFor({ timeout: 15_000 });
  assert.equal((await state(member)).state.keptGround, undefined);
  mark('KG1-KG5 a member marks ground they will keep, the tie-in reads that patch, a steward cannot mark it, and the member removes it');
  // ---- a proposed link goes into the layers draft, and nowhere else (OF1 to OF4)
  assert.equal(await steward.locator('[data-offered-links]').count(), 0, 'nothing is offered before a reading returns a link');
  await steward.getByRole('button', { name: 'See where the forest blocks join', exact: true }).click();
  await steward.locator('[data-spine-result="joins"]').waitFor({ timeout: 60_000 });
  const offeredBox = steward.locator('[data-offered-links]');
  await offeredBox.waitFor({ timeout: 15_000 });
  assert.equal(await offeredBox.getAttribute('data-offered-links'), '1');
  assert.match((await offeredBox.innerText()).replace(/\s+/g, ' '), /Join between two forest blocks, 111 m, across 1 road/);
  const layersBeforeOffer = JSON.stringify((await state(steward)).state.woodlandLayers);
  const add = offeredBox.locator('[data-offered-add]');
  assert.equal((await add.innerText()).trim(), 'Add to the draft');
  await add.click();
  await offeredBox.getByRole('button', { name: 'In the draft', exact: true }).waitFor();
  assert.ok(await offeredBox.locator('[data-offered-add]').isDisabled());
  assert.equal(JSON.stringify((await state(steward)).state.woodlandLayers), layersBeforeOffer, 'adding to the draft saves nothing');
  assert.equal(await member.locator('[data-offered-links]').count(), 0, 'a member is offered no link');
  await offeredBox.screenshot({ path: out + '/steward-offered.png' });
  mark('OF1-OF4 the join is offered to the steward, goes into the draft as a planned link, is not offered twice, and nothing is saved');
  // ---- second ways round the network (LL1 to LL4)
  await steward.getByRole('button', { name: 'Find second ways round the network', exact: true }).click();
  const backupsCard = steward.locator('[data-spine-result="backups"]');
  await backupsCard.waitFor({ timeout: 60_000 });
  assert.equal(await backupsCard.getAttribute('data-status'), 'ok');
  const backupsText = (await backupsCard.innerText()).replace(/\s+/g, ' ');
  assert.match(backupsText, /Today \d+ lines? (is|are) a single way out, with [\d.]+ ha of corridor that one break would cut off\./);
  assert.ok(!/Roads were not read/.test(backupsText), 'the stored roads are read');
  assert.ok(!/NaN|undefined/.test(backupsText), backupsText.slice(0, 400));
  const backupLinks = Number(await backupsCard.getAttribute('data-links'));
  if (backupLinks > 0) assert.ok(Number(await steward.locator('[data-offered-links]').getAttribute('data-offered-links')) > 1, 'the second ways are offered for the draft');
  await backupsCard.screenshot({ path: out + '/steward-backups.png' });
  await member.getByRole('button', { name: 'Find second ways round the network', exact: true }).click();
  const memberBackups = member.locator('[data-spine-result="backups"]');
  await memberBackups.waitFor({ timeout: 60_000 });
  assert.equal(await memberBackups.getAttribute('data-links'), String(backupLinks), 'a member sees the same reading');
  assert.equal(await member.locator('[data-offered-links]').count(), 0, 'a member is still offered no link');
  mark(`LL1-LL4 second ways round the network: ${backupLinks} links read with the stored roads, the same for a member, offered to the steward only`);
  // ---- how much of the kept ground works as one piece (CN1 to CN5)
  await steward.getByRole('button', { name: 'See how much of the kept ground works as one piece', exact: true }).click();
  const connectedCard = steward.locator('[data-spine-result="connected"]');
  await connectedCard.waitFor({ timeout: 60_000 });
  assert.equal(await connectedCard.getAttribute('data-status'), 'ok');
  const connectedText = (await connectedCard.innerText()).replace(/\s+/g, ' ');
  assert.match(connectedText, /come to [\d.]+ ha in \d+ pieces?, and work like one unbroken patch of [\d.]+ ha \(\d+% of it connected\)\./);
  assert.match(connectedText, /It does not show that any plant or animal moves between pieces/);
  assert.ok(!/NaN|undefined/.test(connectedText), connectedText.slice(0, 400));
  const connectedHa = await connectedCard.getAttribute('data-connected-ha');
  assert.ok(Number(connectedHa) > 0);
  await connectedCard.screenshot({ path: out + '/steward-connected.png' });
  await member.getByRole('button', { name: 'See how much of the kept ground works as one piece', exact: true }).click();
  const memberConnected = member.locator('[data-spine-result="connected"]');
  await memberConnected.waitFor({ timeout: 60_000 });
  assert.equal(await memberConnected.getAttribute('data-connected-ha'), connectedHa, 'a member sees the same reading');
  mark(`CN1-CN5 connected area: the kept ground works like ${connectedHa} ha, the same for a member`);
  // ---- the reserve record (RR1 to RR7)
  const year = new Date().getUTCFullYear();
  await open(steward);   // the member's readings above changed the co-op; a stale page would be refused
  const reserve = steward.locator('[data-reserve-record]');
  assert.equal(await reserve.getAttribute('data-readings'), '0');
  assert.match(await reserve.locator('[data-reserve-words]').innerText(), /No reading has been recorded yet\./);
  assert.equal(await member.locator('[data-reserve-record]').count(), 0, 'a member sees no empty record and no button');
  await reserve.getByRole('button', { name: `Record the ${year} reading`, exact: true }).click();
  await steward.waitForFunction(() => document.querySelector('[data-reserve-record]')?.getAttribute('data-readings') === '1', null, { timeout: 60_000 });
  const reserveText = (await reserve.innerText()).replace(/\s+/g, ' ');
  assert.match(reserveText, new RegExp(`On record since ${year}: 1 reading\\. In ${year} the kept ground works like one unbroken patch of [\\d.]+ ha\\. It has not yet held a year`));
  assert.match(reserveText, /This is a record, not a certificate\./);
  assert.equal(await reserve.getByRole('button', { name: /Record the/ }).count(), 0, 'one reading a year: the button is gone');
  // readings are kept to a tenth of a hectare
  assert.equal(Number(await reserve.getAttribute('data-on-record-ha')), Math.round(Number(connectedHa) * 10) / 10, 'the reading is the connected-area reading, taken by the server');
  await reserve.screenshot({ path: out + '/steward-reserve-record.png' });
  // RR8: the record as one file, with a checksum of its own contents
  const [fileDownload] = await Promise.all([steward.waitForEvent('download'), reserve.locator('[data-reserve-download]').click()]);
  assert.equal(fileDownload.suggestedFilename(), `reserve-record-${year}.json`);
  const { readFileSync } = await import('node:fs');
  const { createHash } = await import('node:crypto');
  const { canonicalJson } = await import('../lib/reserve-record.mjs');
  const { sha256, ...recordBody } = JSON.parse(readFileSync(await fileDownload.path(), 'utf8'));
  assert.equal(recordBody.format, 'vergecommon-reserve-record/1');
  assert.equal(recordBody.readings.length, 1); assert.equal(recordBody.readings[0].year, year);
  assert.equal(sha256, createHash('sha256').update(canonicalJson(recordBody)).digest('hex'), 'the checksum is of the file\u2019s own contents');
  assert.ok(recordBody.coop && recordBody.project, 'the co-op and project are named');

  await open(member);
  const memberReserve = member.locator('[data-reserve-record]');
  await memberReserve.waitFor({ timeout: 30_000 });
  assert.equal(await memberReserve.getAttribute('data-readings'), '1');
  assert.equal(await memberReserve.getByRole('button', { name: /Record the/ }).count(), 0);
  assert.equal(await memberReserve.locator('[data-reserve-download]').count(), 0, 'only a steward downloads the record');
  mark(`RR1-RR7 reserve record: the ${year} reading stands at ${connectedHa} ha, seen by a member, with no way to record a second`);
  await open(steward);
  await steward.locator('[data-forest-remove]').click();
  await steward.locator('[data-forest-layers]').getByText('No forest blocks or roads are stored for this project.', { exact: true }).waitFor();
  assert.equal((await state(steward)).state.forestLayers, undefined);
  mark('FL1 a steward removes them and nothing is left');

  await open(steward);
  await steward.locator('[data-context-remove]').click();
  await steward.locator('[data-context-parcels]').getByText('No public parcel lines are stored for this project.', { exact: true }).waitFor();
  assert.equal((await state(steward)).state.contextParcels, undefined);
  mark('CX4 a steward removes them and nothing is left');

  assert.deepEqual(errors, []);
  assert.deepEqual(external.filter((u) => !u.startsWith('https://tiles.openfreemap.org/')), []);
  assert.equal(streamRequests.length, 1);
  assert.equal(parcelRequests.length, 1);
  assert.equal(forestRequests.length, 2);
  mark('No browser errors; the parcel map was asked once, the forest and road maps once each, and no other outside service at all');
} finally {
  if (created) await command(steward, 'update_coop', { name: 'Context browser fixture', region: 'Synthetic', summary: 'Disposable local acceptance fixture', visibility: 'archived' }).catch(() => {});
  await browser.close();
}
