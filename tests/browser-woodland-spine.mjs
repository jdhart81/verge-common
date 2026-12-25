// Disposable self-hosted, local-only browser check of the old-growth spine in a woodland
// project. Three synthetic identities on the DFM watershed fixture; no hosted writes.
//   VERGE_WOODLAND_DFM=1 npm run start:selfhost   (PORT=3001, VERGE_ORIGIN=http://localhost:3001)
//   VERGE_TEST_ORIGIN=http://localhost:3001 node tests/browser-woodland-spine.mjs
// Without Chrome installed: VERGE_BROWSER_CHANNEL=bundled (Playwright's own Chromium), and
// VERGE_PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs when playwright is not a dependency here.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { deflateSync, crc32 } from 'node:zlib';
import { deriveSpine, toLandscapePackage } from '@viridis/dfm-core';
import { watershed, withAges, PARCELS } from './dfm-watershed-fixture.mjs';
const { chromium } = await import(
  process.env.VERGE_PLAYWRIGHT_MODULE || 'playwright'
);
const base = process.env.VERGE_TEST_ORIGIN || 'http://localhost:3001';
assert.ok(
  ['http://localhost:3000', 'http://localhost:3001'].includes(base),
  'Local origins only.',
);
const out = resolve('outputs/woodland-spine-review');
await mkdir(out, { recursive: true });
const round7 = (value) =>
  JSON.parse(
    JSON.stringify(value, (_k, v) =>
      typeof v === 'number' ? Math.round(v * 1e7) / 1e7 : v,
    ),
  );
// The package a forester might bring from the DFM workspace: spine lines with their own IDs,
// the reviewed corridors drafted from them with stand ages, cores with temperatures.
const fixture = watershed({ treatments: [] });
const drafted = deriveSpine(fixture);
assert.equal(drafted.status, 'ok');
const pkg = round7(
  toLandscapePackage(
    {
      coreAreas: fixture.coreAreas,
      retained: withAges(drafted.features),
      roads: fixture.roads,
      water: [],
      crossings: fixture.crossings,
      streams: fixture.streams,
      connectors: fixture.connectors,
      params: fixture.params,
    },
    { name: 'Synthetic watershed', generator: 'browser fixture' },
  ),
);
const pkgText = JSON.stringify(pkg);
assert.ok(pkgText.length < 100000, `${pkgText.length} bytes`);

// VERGE_BROWSER_CHANNEL=bundled uses Playwright's own Chromium where Chrome is not installed.
const channel = process.env.VERGE_BROWSER_CHANNEL || 'chrome';
const browser = await chromium.launch({
  headless: true,
  ...(channel === 'bundled' ? {} : { channel }),
});
const contexts = await Promise.all(
  Array.from({ length: 3 }, () =>
    browser.newContext({ viewport: { width: 1440, height: 1100 } }),
  ),
);
const pages = await Promise.all(contexts.map((c) => c.newPage()));
const [steward, reviewer, member] = pages;
const errors = [],
  consoleErrors = [],
  external = [],
  passed = [];
const TILE_ADDRESS = /^https:\/\/elevation-tiles-prod\.s3\.amazonaws\.com\/terrarium\/(\d+)\/(\d+)\/(\d+)\.png$/;
const tileRequests = [];
/** A synthetic terrarium tile: ground falling south, with a valley every 0.02 degrees of longitude. */
function elevationTile(z, x, y) {
  const n = 2 ** z, size = 256, raw = Buffer.alloc(size * (1 + size * 3));
  for (let py = 0; py < size; py++) {
    raw[py * (1 + size * 3)] = 0;
    for (let px = 0; px < size; px++) {
      const lon = ((x + (px + 0.5) / size) / n) * 360 - 180;
      const lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + (py + 0.5) / size)) / n))) * 180) / Math.PI;
      const across = Math.abs((((lon * 50) % 1) + 1) % 1 - 0.5);
      const v = 500 + lat * 3000 + across * 400 + 32768, i = py * (1 + size * 3) + 1 + px * 3;
      raw[i] = Math.floor(v / 256) % 256; raw[i + 1] = Math.floor(v) % 256; raw[i + 2] = Math.floor((v % 1) * 256);
    }
  }
  const chunk = (type, data) => {
    const head = Buffer.alloc(4), tail = Buffer.alloc(4), body = Buffer.concat([Buffer.from(type), data]);
    head.writeUInt32BE(data.length); tail.writeUInt32BE(crc32(body));
    return Buffer.concat([head, body, tail]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const coop = crypto.randomUUID();
let created = false;
for (const page of pages) {
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text());
  });
  page.on('request', (r) => {
    // EL1: elevation tiles are the one outside request this check makes, answered here by a
    // synthetic tile (see elevationTile); each is kept so its address can be checked.
    if (TILE_ADDRESS.test(r.url())) tileRequests.push(r.url());
    else if (!/^(?:data|blob):/.test(r.url()) && !r.url().startsWith(base))
      external.push(r.url());
  });
}
const mark = (name) => {
  passed.push(name);
  console.log('PASS', name);
};
async function call(page, data) {
  const r = await page.request.post(base + '/api/workspaces', {
    headers: { Origin: base },
    data,
  });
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
  return call(page, {
    id: coop,
    version: s.version,
    op,
    payload,
    requestId: crypto.randomUUID(),
  });
}
async function open(page) {
  await page.goto(base + '/workspace/?coop=' + coop);
  await page
    .getByRole('tab', { name: 'Woodland corridors', exact: true })
    .click();
  await page.locator('[data-woodland-spine], [data-woodland-editor]').first().waitFor({ state: 'attached' });
}
try {
  const suffix = Date.now().toString(36);
  for (const [i, page] of pages.entries()) {
    const r = await page.request.post(base + '/auth/register', {
      headers: { Origin: base },
      form: {
        acceptTerms: 'yes',
        username: `spine_${suffix}_${i}`,
        displayName: ['Spine steward', 'Review steward', 'Woodlot member'][i],
        password: 'Synthetic browser fixture password 2026!',
      },
    });
    assert.equal(r.status(), 201);
  }
  await call(steward, {
    op: 'create',
    requestId: coop,
    payload: {
      name: 'Spine browser fixture',
      region: 'Synthetic',
      summary: 'Disposable local acceptance fixture',
      displayName: 'Spine steward',
    },
  });
  created = true;
  await command(steward, 'update_coop', {
    name: 'Spine browser fixture',
    region: 'Synthetic',
    summary: 'Disposable local acceptance fixture',
    visibility: 'public',
  });
  for (const [page, name] of [
    [reviewer, 'Review steward'],
    [member, 'Woodlot member'],
  ]) {
    await call(page, {
      id: coop,
      op: 'request_membership',
      requestId: crypto.randomUUID(),
      payload: { name },
    });
    const pending = (await state()).state.members.find((m) => m.name === name);
    await command(steward, 'member_status', { id: pending.id, status: 'active' });
    if (page === reviewer)
      await command(steward, 'member_role', { id: pending.id, role: 'steward' });
  }
  const project = (
    await command(steward, 'create_project', {
      name: 'Synthetic watershed spine',
      summary: 'Keep the spine linked',
      region: 'Synthetic',
      kind: 'woodland',
    })
  ).state.projects[0].id;
  // Nine woodlots: the member records 4 and 5; consent on 1–3; planned years on 4, 5, 7, 8.
  const ids = {};
  for (const [parcelKey, , consent, years] of PARCELS) {
    const dfmId = /** @type {string} */ (parcelKey);
    const page = ['woodlot-4', 'woodlot-5'].includes(dfmId) ? member : steward;
    const name = `Woodlot ${dfmId.split('-')[1]}`;
    const recorded = await command(page, 'record_parcel', {
      projectId: project,
      name,
      landReference: `Synthetic ${dfmId}`,
      areaSquareMetres: 1,
      consentReference: 'Synthetic holder statement',
    });
    const parcel = recorded.state.parcels.find((p) => p.name === name);
    ids[dfmId] = parcel.id;
    await command(reviewer, 'review_parcel', { id: parcel.id, decision: 'approve' });
    const geometry = fixture.parcels.find((p) => p.properties.dfm_id === dfmId).geometry;
    const withBoundary = await command(page, 'save_boundary', {
      parcelId: parcel.id,
      geometry,
      consentReference: 'Synthetic boundary statement',
    });
    const boundary = withBoundary.state.parcels.find((p) => p.id === parcel.id).boundaries.at(-1);
    await command(reviewer, 'review_boundary', {
      parcelId: parcel.id,
      id: boundary.id,
      decision: 'approve',
    });
    if (consent === 'covered') {
      const recordedConsent = await command(page, 'record_parcel_consent', {
        parcelId: parcel.id,
        holder: 'Synthetic holder',
        authority: 'Synthetic authority',
        reference: 'Synthetic consent',
        scope: 'Pooling this woodlot',
        attested: true,
      });
      const c = recordedConsent.state.parcels.find((p) => p.id === parcel.id).consents.at(-1);
      await command(reviewer, 'review_parcel_consent', {
        parcelId: parcel.id,
        id: c.id,
        decision: 'approve',
        note: 'Synthetic review',
      });
    }
    if (years.planned_year)
      await command(page, 'plan_parcel_join', { parcelId: parcel.id, year: years.planned_year });
  }
  mark('Nine synthetic woodlots recorded with reviewed boundaries, three consents and four planned years');

  // Steward imports the package, redrafts the spine and keeps the recorded ages.
  await open(steward);
  await steward.locator('[data-map-tools] > summary').click();
  const editor = steward.locator('[data-woodland-editor="layers"]');
  await editor.getByLabel('Landscape Package upload', { exact: true }).setInputFiles({
    name: 'watershed.json',
    mimeType: 'application/json',
    buffer: Buffer.from(pkgText),
  });
  await editor.getByText('streams: 12 / 400', { exact: false }).waitFor();
  await editor.getByRole('button', { name: 'Draft spine corridors', exact: true }).click();
  await editor.getByText('Spine draft: 14 corridors in Retained corridors', { exact: true }).waitFor();
  await editor.getByLabel('Drawing layer', { exact: true }).selectOption('retained');
  await editor.getByLabel('Select feature', { exact: true }).selectOption({ index: 1 });
  assert.match(
    await editor.getByLabel('Stand age in years (optional)', { exact: true }).inputValue(),
    /^\d+$/,
    'drafting again keeps the stand age recorded on the imported corridor',
  );
  await editor.locator('[data-spine-settings] summary').click();
  assert.equal(await editor.getByLabel('Order 3 width (m)', { exact: true }).inputValue(), '180');
  mark('WS6 imported spine lines redraft into 14 corridors and keep imported stand ages and widths');
  // AT1: a link can follow any line the engine takes, not only a ridge, valley or saddle.
  await editor.getByLabel('Drawing layer', { exact: true }).selectOption('connectors');
  await editor.getByLabel('Select feature', { exact: true }).selectOption({ index: 1 });
  const kindMenu = editor.locator('select[id$="-kind"]');
  const kinds = await kindMenu.locator('option').allInnerTexts();
  assert.equal(kinds.length, 16, kinds.join());
  for (const k of ['ridge', 'saddle', 'shoreline', 'levee', 'hedgerow', 'right of way', 'planned'])
    assert.ok(kinds.includes(k), k);
  assert.equal(await kindMenu.inputValue(), 'saddle');
  mark('AT1 the link-kind menu offers all sixteen kinds, in words');
  const problems = await editor.getByLabel('Draft problems', { exact: true }).locator('li').allInnerTexts().catch(() => []);
  assert.deepEqual(problems, [], 'the imported and redrafted layers have no problems');
  await steward.getByLabel('Layer notes', { exact: true }).fill('Synthetic watershed layers');
  const saved = steward.waitForResponse(
    (r) => r.url().endsWith('/api/workspaces') && r.request().method() === 'POST',
  );
  await editor.getByRole('button', { name: 'Submit layers for review', exact: true }).click();
  assert.ok((await saved).ok());
  await open(reviewer);
  await reviewer.getByLabel('Layer review note', { exact: true }).fill('Checked against the synthetic map');
  await reviewer.getByRole('button', { name: 'Approve layers', exact: true }).click();
  await reviewer.locator('[data-woodland-spine]').waitFor();
  const reviewed = (await state(reviewer)).state.woodlandLayers.at(-1);
  assert.equal(reviewed.status, 'reviewed');
  assert.equal(reviewed.reviewNote, 'Checked against the synthetic map');
  assert.equal(reviewed.layers.streams.length, 12);
  mark('WS5/W1 layers with spine lines saved by one steward and reviewed by another, with a written note');

  // Analyses as the steward.
  await open(steward);
  const spine = steward.locator('[data-woodland-spine]');
  const runAnalysis = async (page, button, kind) => {
    const panel = page.locator('[data-woodland-spine]');
    await panel.getByRole('button', { name: button, exact: true }).click();
    const card = panel.locator(`[data-spine-result="${kind}"]`);
    await card.waitFor({ timeout: 45000 });
    assert.equal(await card.getAttribute('data-status'), 'ok');
    return card;
  };
  const network = await runAnalysis(steward, 'Test the network', 'network');
  await network.getByText('6 of 6 core-area pairs are linked through the spine.', { exact: false }).waitFor();
  const frontier = await runAnalysis(steward, 'Find the next woodlots', 'frontier');
  const firstRow = frontier.locator('tbody tr').first();
  assert.match(await firstRow.innerText(), /Woodlot 4/);
  assert.equal(await frontier.locator('tbody tr').count(), 5);
  const outlook = await runAnalysis(steward, 'Project the years ahead', 'outlook');
  assert.equal(await outlook.locator('tbody tr').count(), 5);
  const climate = await runAnalysis(steward, 'Find climate routes', 'climate');
  assert.equal(await climate.locator('tbody tr').count(), 4);
  await spine.screenshot({ path: out + '/steward-spine.png' });
  mark('WS7 steward runs network, frontier, outlook and climate analyses in the worker; next woodlot is Woodlot 4');
  // SH1 to SH3: what the spine asks of each woodlot.
  const shares = await runAnalysis(steward, 'See what the spine asks of each woodlot', 'shares');
  assert.equal(await shares.locator('tbody tr').count(), 9);
  await shares.getByText('The method designs toward 20 to 30 percent', { exact: false }).waitFor();
  const shareText = await shares.innerText();
  assert.match(shareText, /keep\s+\d+%\s+of the co-op’s\s+mapped woodlots standing/);
  assert.match(shareText, /within the band|below the band|above the band/);
  assert.ok(!/NaN|undefined/.test(shareText), shareText.slice(0, 300));
  await shares.screenshot({ path: out + '/steward-shares.png' });
  mark('SH1/SH2 a steward sees every woodlot’s kept share and the co-op’s against 20 to 30 percent');
  // LA1, LA2: the plan for the whole landscape, with what it asks of every woodlot.
  const landscape = await runAnalysis(steward, 'See the plan for the whole landscape', 'landscape');
  assert.equal(await landscape.locator('tbody tr').count(), 9);
  const landscapeText = await landscape.innerText();
  assert.match(landscapeText, /would put\s+\d+%\s+of the landscape in corridor joined to the spine/);
  assert.match(landscapeText, /(inside|below|above)\s+the 20 to 30 percent the method aims for across a landscape/);
  // The note about where the share was measured sits in the card's folded warnings.
  assert.match((await landscape.textContent()) ?? '', /measured inside the rectangle around the lines/);
  assert.ok(!/NaN|undefined/.test(landscapeText), landscapeText.slice(0, 300));
  await landscape.screenshot({ path: out + '/steward-landscape.png' });
  mark('LA1/LA2 a steward sees the landscape plan’s share and what it asks of each of the nine woodlots');
  // LO1 to LO3: one proposed loop, verified by the engine, inside the worker's deadline.
  const loopStarted = Date.now();
  const loop = await runAnalysis(steward, 'Propose a loop for the weakest point', 'loops');
  const loopMs = Date.now() - loopStarted;
  await loop.getByText('The engine proposes one link', { exact: false }).waitFor();
  const loopText = await loop.innerText();
  assert.match(loopText, /From\s+-?\d+\.\d{6}, -?\d+\.\d{6}\s+to\s+-?\d+\.\d{6}, -?\d+\.\d{6}\s+\(latitude, longitude\)/);
  assert.match(loopText, /Nothing is committed by a proposal/);
  assert.ok(!/NaN|undefined/.test(loopText), loopText.slice(0, 300));
  assert.ok(loopMs < 25000, `a proposed loop took ${loopMs} ms; the worker stops at 25 s`);
  console.log(`a proposed loop took ${loopMs} ms end to end`);
  await loop.screenshot({ path: out + '/steward-loop.png' });
  mark('LO1/LO2 a steward gets one proposed loop with its end points, inside the deadline');

  // The member sees the co-op total and their own woodlots, never the others' names or places.
  await open(member);
  const total = await runAnalysis(member, 'See the committed spine', 'frontier');
  assert.equal(await total.locator('tbody tr').count(), 0, 'no per-woodlot rows');
  await total.getByText('so members see the co-op total', { exact: false }).waitFor();
  assert.ok(!/Woodlot \d/.test(await total.innerText()), 'no woodlot names');
  const memberOutlook = await runAnalysis(member, 'Project the years ahead', 'outlook');
  const text = await memberOutlook.innerText();
  assert.ok(!/Woodlot [12356789]\b/.test(text.replace(/Woodlot 4|Woodlot 5/g, '')), 'no other woodlot names');
  await memberOutlook
    .getByText('counts planned join years only for woodlots you recorded', { exact: false })
    .waitFor();
  mark('WS8 a member sees the build-out total and only the woodlots they recorded, with counts for the rest');
  // SH3: the member's shares card holds the total and their own two woodlots; LO3: no loop button.
  const memberShares = await runAnalysis(member, 'See the share of land kept', 'shares');
  assert.equal(await memberShares.locator('tbody tr').count(), 2);
  const memberSharesText = await memberShares.innerText();
  assert.ok(!/Woodlot [12356789]\b/.test(memberSharesText.replace(/Woodlot 4|Woodlot 5/g, '')), 'no other woodlot names');
  await memberShares.getByText('You see the co-op total and the woodlots you recorded', { exact: false }).waitFor();
  assert.equal(await member.locator('[data-woodland-spine]').getByRole('button', { name: 'Propose a loop for the weakest point', exact: true }).count(), 0);
  mark('SH3/LO3 a member sees the total and their own woodlots, and is not offered loop proposals');
  // LA4: the member's landscape card holds the landscape's numbers and their own two woodlots.
  const memberLandscape = await runAnalysis(member, 'See the plan for the whole landscape', 'landscape');
  assert.equal(await memberLandscape.locator('tbody tr').count(), 2);
  const memberLandscapeText = await memberLandscape.innerText();
  assert.ok(!/Woodlot [12356789]\b/.test(memberLandscapeText.replace(/Woodlot 4|Woodlot 5/g, '')), 'no other woodlot names');
  await memberLandscape.getByText('You see the landscape’s numbers and the woodlots you recorded', { exact: false }).waitFor();
  mark('LA4 a member sees the landscape plan’s numbers and only their own woodlots');
  // ND1 to ND5: the member leaves a branch off their own woodlot and sees what it costs the whole.
  const node = memberLandscape.locator('[data-node]').first();
  assert.match(await node.locator('h4').innerText(), /^Woodlot [45]: the branches on your land$/);
  assert.equal(await memberLandscape.locator('[data-landscape-changes]').count(), 0);
  await memberLandscape.locator('[data-node-note]').getByText('It does not change the reviewed corridor layers or any harvest check', { exact: false }).waitFor();
  const layersBefore = JSON.stringify((await state(member)).state.woodlandLayers);
  await node.locator('[data-node-branch]').first().getByRole('button', { name: 'Leave it off my land', exact: true }).click();
  const cost = member.locator('[data-spine-result="landscape"] [data-landscape-changes]');
  await cost.waitFor({ timeout: 45000 });
  const costText = (await cost.innerText()).replace(/\s+/g, ' ');
  assert.match(costText, /Owners have switched one branch off on their own land\. That takes \d+\.\d ha of corridor out there and leaves \d+\.\d ha upstream cut off from the spine\./);
  assert.match(costText, /The whole plan is \d+% of the landscape; what stays joined is \d+%\./);
  const changedNode = member.locator('[data-spine-result="landscape"] [data-node]').first();
  assert.equal(await changedNode.locator('[data-node-branch][data-off="true"]').count(), 1);
  assert.match((await changedNode.innerText()).replace(/\s+/g, ' '), /your woodlot carries \d+\.\d ha of corridor where the plan asks \d+\.\d ha/);
  const held = (await state(member)).state;
  assert.equal(held.nodeChanges.length, 1);
  assert.deepEqual(Object.keys(held.nodeChanges[0]).sort(), ['at', 'branch', 'id', 'parcelId', 'projectId']);
  assert.equal(JSON.stringify(held.woodlandLayers), layersBefore, 'the reviewed layers are untouched');
  await member.locator('[data-spine-result="landscape"]').screenshot({ path: out + '/member-node-change.png' });
  mark('ND1/ND3/ND5 a member leaves a branch off their own woodlot: the cost to the whole is shown and the reviewed layers are untouched');
  // The steward sees the cost and which woodlot left a branch off, and is offered no change on it.
  const stewardAfter = await runAnalysis(steward, 'See the plan for the whole landscape', 'landscape');
  await stewardAfter.locator('[data-landscape-changes]').waitFor();
  const changedId = held.nodeChanges[0].parcelId;
  assert.equal(await stewardAfter.locator(`[data-node="${changedId}"]`).count(), 0);
  assert.ok((await stewardAfter.locator('[data-node]').count()) >= 1, 'the steward is offered changes on the woodlots the steward recorded');
  const leftOff = await stewardAfter.locator('table').first().locator('tbody tr').evaluateAll((rows) => rows.map((r) => r.lastElementChild?.textContent?.trim()));
  assert.deepEqual(leftOff.filter((v) => v === '1').length, 1);
  const refusedChange = await steward.request.post(base + '/api/workspaces', { headers: { Origin: base }, data: { id: coop, version: (await state(steward)).version, op: 'set_node_change', payload: { parcelId: changedId, branch: held.nodeChanges[0].branch, off: false }, requestId: crypto.randomUUID() } });
  assert.equal(refusedChange.status(), 403);
  mark('ND1/ND5 a steward sees the cost and which woodlot left a branch off, and cannot change another member’s woodlot');
  await member.locator('[data-spine-result="landscape"] [data-node-branch][data-off="true"]').getByRole('button', { name: 'Put it back', exact: true }).click();
  await member.locator('[data-spine-result="landscape"] [data-landscape-changes]').waitFor({ state: 'detached', timeout: 45000 });
  assert.equal((await state(member)).state.nodeChanges, undefined);
  mark('ND2 putting the branch back removes the record and the plan is whole again');
  await member.setViewportSize({ width: 390, height: 844 });
  await member.locator('[data-woodland-spine]').scrollIntoViewIfNeeded();
  assert.ok(
    await member.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    'no horizontal page overflow at 390 px',
  );
  await member.screenshot({ path: out + '/member-mobile.png', fullPage: true });
  mark('390 px mobile has no horizontal page overflow');

  // The planned-year form changes the member's own woodlot only.
  await member.setViewportSize({ width: 1440, height: 1100 });
  await member.locator('[data-planned-join] summary').click();
  await member.getByLabel(/^Woodlot 5/).fill('2031');
  await member
    .locator('[data-planned-join] form')
    .filter({ hasText: 'Woodlot 5' })
    .getByRole('button', { name: 'Save planned year', exact: true })
    .click();
  await member.getByText('Woodlot 5 · planned 2031', { exact: false }).waitFor();
  mark('WS9 a member sets a planned join year on their own woodlot from the spine panel');
  // OG7: the member records what protects their own woodlot and for how long.
  const protect = member.locator('details').filter({ has: member.locator('summary', { hasText: 'Record what protects it' }) }).first();
  await protect.locator('summary').click();
  await protect.getByLabel('Who holds it', { exact: true }).fill('Synthetic Land Trust');
  await protect.getByLabel('Source (deed, enrollment or agreement)', { exact: true }).fill('Synthetic agreement');
  assert.equal(await protect.getByLabel('How long it lasts', { exact: true }).inputValue(), 'unrecorded');
  await protect.getByLabel('How long it lasts', { exact: true }).selectOption('years');
  await protect.getByLabel('Number of years', { exact: true }).fill('30');
  const startYear = Number(await protect.getByLabel('Year it started', { exact: true }).inputValue());
  assert.equal(startYear, new Date().getUTCFullYear());
  await protect.getByRole('button', { name: 'Save', exact: true }).click();
  await member.getByText(`Until ${startYear + 30}.`, { exact: false }).first().waitFor();
  const stored = (await state(member)).state.parcels.find((x) => x.protection);
  assert.deepEqual(stored.protection.term, { years: 30, startYear });
  mark('OG7 a member records a 30-year protection on their own woodlot and the ladder reads its end year');
  // EL1-EL5: stream lines read off public elevation, with the tiles answered here.
  await steward.route(TILE_ADDRESS, (route) => {
    const [, z, x, y] = TILE_ADDRESS.exec(route.request().url());
    return route.fulfill({ status: 200, contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body: elevationTile(+z, +x, +y) });
  });
  await open(steward);
  const layersEditor = steward.locator('[data-woodland-editor="layers"]');
  const before = (await state(steward)).state.woodlandLayers.at(-1).layers.streams.length;
  await layersEditor.locator('[data-elevation-notice]').getByText('Nothing about your co-op, its woodlots or its members is sent', { exact: false }).waitFor();
  await layersEditor.locator('[data-read-elevation]').click();
  const elevationSaid = layersEditor.locator('[data-streams-notice]');
  await elevationSaid.getByText('read from public elevation', { exact: false }).waitFor({ timeout: 60_000 });
  const said = await elevationSaid.innerText();
  assert.match(said, /^(\d+) stream lines? read from public elevation, up to stream order \d+\./);
  assert.match(said, /not surveyed: check them on the ground/);
  const added = Number(/^(\d+)/.exec(said)[1]);
  assert.ok(added >= 2, said);
  await layersEditor.getByText(`streams: ${before + added} / 400`, { exact: false }).waitFor();
  const tiles = tileRequests.length;
  assert.ok(tiles >= 1 && tiles <= 12, String(tiles));
  // Read again: the lines read before are replaced, not added to (EL5).
  await layersEditor.locator('[data-read-elevation]').click();
  await steward.waitForTimeout(3000);
  await layersEditor.getByText(`streams: ${before + added} / 400`, { exact: false }).waitFor();
  // Nothing was saved by reading: the stored layers are as they were (EL6).
  assert.equal((await state(steward)).state.woodlandLayers.at(-1).layers.streams.length, before);
  mark(`EL1-EL6 ${added} stream lines read from ${tiles} mocked elevation tiles, replaced on a second read, nothing saved`);
  // EA1 to EA6: a steward drafts member-pool shares from the corridor each member carries.
  await steward.goto(base + '/workspace/?coop=' + coop);
  await steward.getByRole('button', { name: /^More tools/ }).click();
  await steward.getByRole('tab', { name: 'Get started', exact: true }).click();
  await steward.getByRole('button', { name: 'Open Governance', exact: true }).click();
  const shareCard = steward.locator('[data-corridor-shares]');
  await shareCard.getByText('Nothing is adopted until the members vote', { exact: false }).waitFor();
  const proposalsBefore = (await state(steward)).state.proposals.length;
  await shareCard.locator('[data-corridor-shares-work]').click();
  const shareDraft = shareCard.locator('[data-corridor-shares-draft]');
  await shareDraft.waitFor({ timeout: 45000 });
  const shareRows = await shareDraft.locator('tbody tr').evaluateAll((rows) => rows.map((r) => [...r.children].map((c) => c.textContent?.trim())));
  assert.equal(shareRows.length, 3, 'one row for each active member');
  const percents = shareRows.map((r) => Number(r[3].replace('%', '')));
  assert.ok(Math.abs(percents.reduce((a, b) => a + b, 0) - 100) < 0.005, percents.join());
  assert.ok(shareRows.some((r) => Number(r[1]) > 0));
  assert.match((await shareDraft.innerText()).replace(/\s+/g, ' '), /Not counted, because there is no current reviewed consent: Woodlot \d/);
  await shareDraft.locator('[data-corridor-shares-use]').click();
  const charter = steward.locator('form.action-form').filter({ hasText: 'Propose allocation charter' });
  await steward.waitForFunction(() => [...document.querySelectorAll('form.action-form input')].some((i) => i.value.startsWith('Corridor shares for ')));
  assert.equal(await charter.getByLabel('Policy title', { exact: true }).inputValue(), 'Corridor shares for Synthetic watershed spine');
  const basis = await charter.locator('textarea[name="text"]').inputValue();
  assert.match(basis, /hectares of reviewed retained corridor and core area on woodlots with a current reviewed consent/);
  assert.match(basis, /stays protected whatever position that member takes on the landscape plan/);
  const filled = await charter.locator('input[name^="share_"]').evaluateAll((inputs) => inputs.map((i) => Number(i.value)));
  assert.deepEqual(filled.slice().sort(), percents.slice().sort());
  assert.equal((await state(steward)).state.proposals.length, proposalsBefore, 'drafting opens no vote');
  await shareCard.screenshot({ path: out + '/corridor-share-draft.png' });
  mark('EA1-EA6 a steward drafts shares from the corridor each member carries; the form is filled with the basis written out, and no vote is opened');
  assert.deepEqual(errors, []);
  assert.deepEqual(consoleErrors, []);
  assert.deepEqual(external, []);
  mark('No browser errors and no third-party requests');
} finally {
  if (created)
    await command(steward, 'update_coop', {
      name: 'Spine browser fixture',
      region: 'Synthetic',
      summary: 'Disposable local acceptance fixture',
      visibility: 'archived',
    }).catch(() => {});
  await writeFile(out + '/results.json', JSON.stringify({ passed, errors, consoleErrors }, null, 2) + '\n');
  await browser.close();
}
