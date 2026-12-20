// Public parcel lines on the "Try it on your woods" page, in a real browser (PP1 to PP7,
// lib/public-parcels.mjs). The background map's style and the parcel map are both answered
// here, so the check contacts no outside service.
// Run against a local self-hosted build:
//   VERGE_TEST_ORIGIN=http://localhost:3001 node tests/browser-parcel-lines.mjs
// Without Chrome installed: VERGE_BROWSER_CHANNEL=bundled (Playwright's own Chromium).
const { chromium } = await import(process.env.VERGE_PLAYWRIGHT_MODULE || 'playwright');
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { PARCEL_SOURCES, PARCELS_BEFORE, PARCELS_DRAFT, PARCELS_OUTSIDE, PARCELS_LABEL } from '../lib/public-parcels.mjs';

const base = process.env.VERGE_TEST_ORIGIN || 'http://localhost:3000';
assert.ok(['http://localhost:3000', 'http://localhost:3001'].includes(base), 'Browser fixtures are restricted to local development.');
const out = resolve('outputs/parcel-lines-review');
await mkdir(out, { recursive: true });
const channel = process.env.VERGE_BROWSER_CHANNEL || 'chrome';
const browser = await chromium.launch({ headless: true, ...(channel === 'bundled' ? {} : { channel }) });
const MORETOWN = { longitude: -72.7234, latitude: 44.2501 };
const context = await browser.newContext({ viewport: { width: 1280, height: 1000 }, timezoneId: 'Europe/Paris', geolocation: MORETOWN, permissions: ['geolocation'] });
const page = await context.newPage();
const errors = [], parcelRequests = [], outside = [];
page.on('pageerror', (e) => errors.push(e.message));
const mark = (name) => console.log('PASS', name);

// A square of side `m` metres centred on (lon, lat).
const square = (lon, lat, m) => {
  const dx = m / 2 / (Math.cos((lat * Math.PI) / 180) * 111320), dy = m / 2 / 111320;
  return [[lon - dx, lat - dy], [lon + dx, lat - dy], [lon + dx, lat + dy], [lon - dx, lat + dy], [lon - dx, lat - dy]];
};
const answer = { type: 'FeatureCollection', features: [
  { type: 'Feature', properties: { OBJECTID: 1 }, geometry: { type: 'Polygon', coordinates: [square(MORETOWN.longitude, MORETOWN.latitude, 120)] } },
  { type: 'Feature', properties: { OBJECTID: 2 }, geometry: { type: 'Polygon', coordinates: [square(MORETOWN.longitude + 0.003, MORETOWN.latitude, 120)] } },
] };
await context.route('**/*', (route) => {
  const url = route.request().url();
  if (url.startsWith(base)) return route.continue();
  if (url === 'https://tiles.openfreemap.org/styles/liberty') return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ version: 8, sources: {}, layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#eef2ea' } }] }) });
  if (url.startsWith(PARCEL_SOURCES[0].url)) { parcelRequests.push(url); return route.fulfill({ contentType: 'application/geo+json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(answer) }); }
  if (!url.startsWith('data:') && !url.startsWith('blob:')) outside.push(url);
  return route.abort();
});

try {
  await page.goto(base + '/try/', { waitUntil: 'networkidle' });
  const land = page.locator('[data-draw-land]');
  await land.getByRole('button', { name: 'Show the map', exact: true }).click();
  const button = land.locator('[data-parcel-lines]');
  const note = land.locator('[data-parcel-note]');
  await button.waitFor();
  await assert.doesNotReject(page.waitForFunction(() => !document.querySelector('[data-parcel-lines]')?.hasAttribute('disabled'), null, { timeout: 30000 }));
  assert.equal((await button.innerText()).trim(), PARCELS_LABEL);
  assert.equal((await note.innerText()).trim(), PARCELS_BEFORE);
  assert.equal(parcelRequests.length, 0);
  mark('PP1 before the button is pressed the note says who is contacted and nothing has been asked');

  // The map opened on Europe (the time zone): no source covers it.
  await button.click();
  await page.waitForFunction((words) => document.querySelector('[data-parcel-note]')?.textContent?.trim() === words, PARCELS_OUTSIDE);
  assert.equal(parcelRequests.length, 0);
  mark('PP3 outside Vermont the member is told and no request is made');

  await land.getByRole('button', { name: 'Go to my location', exact: true }).click();
  await page.waitForTimeout(6000);
  await button.click();
  await page.waitForFunction(() => /2 parcel outlines shown/.test(document.querySelector('[data-parcel-note]')?.textContent ?? ''), null, { timeout: 20000 });
  assert.equal(parcelRequests.length, 1);
  const asked = new URL(parcelRequests[0]);
  assert.equal(asked.searchParams.get('geometry'), '-72.73,44.24,-72.71,44.26');
  assert.equal(asked.searchParams.get('outFields'), 'OBJECTID');
  assert.ok(!/outline|corner|coop|member|user/i.test(asked.search.replace('esriGeometryEnvelope', '')));
  const shown = (await note.innerText()).trim();
  assert.ok(shown.includes(PARCEL_SOURCES[0].credit) && /tax-map lines, not a survey/.test(shown));
  assert.equal((await button.innerText()).trim(), 'Stop choosing a parcel line');
  await page.screenshot({ path: out + '/parcel-lines-shown.png' });
  mark('PP1/PP2/PP7 one request with a rounded box and only the row number; two outlines shown and credited');

  // A tap inside the outline at the middle of the map chooses it, and adds no corner of its own.
  const canvas = land.locator('.boundary-map-canvas canvas').first();
  const box = await canvas.boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForFunction(() => /follows the public parcel line \(4 corners\)/.test(document.querySelector('[data-parcel-note]')?.textContent ?? ''), null, { timeout: 10000 });
  const words = (await land.locator('.draw-land-words').innerText()).trim();
  assert.match(words, /^4 corners, /);
  assert.match((await note.innerText()).trim(), /tax-map line, not a survey: check it against your land/);
  assert.equal(await land.getByRole('button', { name: /^Select corner \d$/ }).count(), 4);
  assert.equal((await button.innerText()).trim(), PARCELS_LABEL);
  await page.screenshot({ path: out + '/parcel-line-chosen.png' });
  mark('PP5/PP6 a tap inside a public outline makes it the draft: four corners, said to be a tax-map line');

  await button.click();
  await page.waitForFunction((w) => document.querySelector('[data-parcel-note]')?.textContent?.trim() === w, PARCELS_DRAFT);
  assert.equal(parcelRequests.length, 1);
  mark('PP6 with corners on the map the lines are not offered and nothing is asked');

  assert.deepEqual(errors, []);
  assert.deepEqual(outside.filter((u) => !u.startsWith('https://tiles.openfreemap.org/')), [], 'no other outside service was contacted');
  mark('PP4 no browser errors; the only outside addresses asked for were the map and the parcel map');
} finally {
  await browser.close();
}
