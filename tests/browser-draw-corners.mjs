// The zoom hint and removing a chosen corner on the "Try it on your woods" page, in a real
// browser at phone width (ZH1, ZH2, RC1 to RC4, lib/draw-land.mjs). The background map's style is
// answered here, so the check contacts no outside service.
// Run against a local self-hosted build:
//   VERGE_TEST_ORIGIN=http://localhost:3001 node tests/browser-draw-corners.mjs
// Without Chrome installed: VERGE_BROWSER_CHANNEL=bundled (Playwright's own Chromium).
const { chromium } = await import(process.env.VERGE_PLAYWRIGHT_MODULE || 'playwright');
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { REMOVE_CORNER_LABEL, TOUCH_TARGET_PX, ZOOM_IN_WORDS } from '../lib/draw-land.mjs';

const base = process.env.VERGE_TEST_ORIGIN || 'http://localhost:3000';
assert.ok(['http://localhost:3000', 'http://localhost:3001'].includes(base), 'Browser fixtures are restricted to local development.');
const out = resolve('outputs/draw-corners-review');
await mkdir(out, { recursive: true });
const channel = process.env.VERGE_BROWSER_CHANNEL || 'chrome';
const browser = await chromium.launch({ headless: true, ...(channel === 'bundled' ? {} : { channel }) });
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, timezoneId: 'Atlantic/Azores', geolocation: { longitude: -40, latitude: 30 }, permissions: ['geolocation'] });
const page = await context.newPage();
const errors = [], outside = [], steps = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('request', (request) => { if (new URL(request.url()).pathname === '/count/step') steps.push(request.postData()); });
const mark = (name) => console.log('PASS', name);
await context.route('**/*', (route) => {
  const url = route.request().url();
  if (url.startsWith(base)) return route.continue();
  if (url === 'https://tiles.openfreemap.org/styles/liberty') return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ version: 8, sources: {}, layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#eef2ea' } }] }) });
  if (!url.startsWith('data:') && !url.startsWith('blob:')) outside.push(url);
  return route.abort();
});

try {
  await page.goto(base + '/try/', { waitUntil: 'networkidle' });
  const land = page.locator('[data-draw-land]');
  const words = land.locator('.draw-land-words');
  const remove = land.getByRole('button', { name: REMOVE_CORNER_LABEL, exact: true });
  const markers = land.getByRole('button', { name: /^Select corner \d+$/ });
  const text = land.getByLabel('GeoJSON Polygon or Feature', { exact: true });
  const ring = async () => { const value = await text.inputValue(); return value ? JSON.parse(value).coordinates[0].slice(0, -1) : []; };
  const count = (n) => page.waitForFunction((want) => document.querySelectorAll('[aria-label^="Select corner "]').length === want, n, { timeout: 10000 });

  await land.getByRole('button', { name: 'Show the map', exact: true }).tap();
  await page.waitForFunction(() => [...document.querySelectorAll('button')].some((b) => b.textContent === 'Go to my location' && !b.disabled), null, { timeout: 30000 });
  assert.equal((await words.innerText()).trim(), ZOOM_IN_WORDS);
  const shown = async () => { const m = await land.locator('.boundary-map-canvas').boundingBox(), w = await words.boundingBox(); return { gap: w.y - (m.y + m.height), height: w.y + w.height - m.y }; };
  const first = await shown();
  assert.ok(first.gap >= 0 && first.gap < 24 && first.height < 600, `the words are right under the map, on the same phone screen (${JSON.stringify(first)})`);
  await page.waitForTimeout(500);
  assert.ok(!steps.includes('step:zoom-hint'), 'ZH2: shown, but no tap was made');
  await words.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await page.waitForTimeout(300);
  await page.screenshot({ path: out + '/zoom-hint.png' });
  mark('ZH1/ZH2 the words to zoom in show before any tap, and are not counted as one');

  const canvas = land.locator('.boundary-map-canvas canvas').first();
  await canvas.scrollIntoViewIfNeeded();
  const at = async (dx, dy) => { const b = await canvas.boundingBox(); return [b.x + b.width / 2 + dx, b.y + b.height / 2 + dy]; };
  await page.touchscreen.tap(...(await at(0, 0)));
  await page.waitForTimeout(500);
  assert.equal(await markers.count(), 0);
  assert.ok(steps.includes('step:zoom-hint'));
  mark('PH1/ZH2 a tap made too far out adds nothing and is counted');

  await land.getByRole('button', { name: 'Go to my location', exact: true }).tap();
  await page.waitForFunction((w) => document.querySelector('.draw-land-words')?.textContent?.trim() !== w, ZOOM_IN_WORDS, { timeout: 20000 });
  assert.equal((await words.innerText()).trim(), 'Tap each corner of your land, going around its edge.');
  mark('ZH1 the words clear once zoomed in');

  await land.getByText('Type coordinates or import a file instead', { exact: true }).tap();
  await land.getByText('Edit GeoJSON directly', { exact: true }).tap();
  await canvas.scrollIntoViewIfNeeded();
  const spots = [[-90, -90], [90, -90], [90, 90], [-90, 90]];
  for (const [i, spot] of spots.entries()) {
    await page.touchscreen.tap(...(await at(...spot)));
    await count(i + 1);
  }
  const four = await ring();
  assert.equal(four.length, 4);
  assert.equal(await remove.count(), 0, 'RC1: no button until a corner is chosen');

  // RC1, RC2: a tap on a corner chooses it and adds none
  await markers.nth(1).tap();
  await remove.waitFor();
  await page.waitForTimeout(500);
  assert.deepEqual(await ring(), four);
  assert.equal(await markers.nth(1).getAttribute('aria-pressed'), 'true');
  assert.equal(await markers.nth(0).getAttribute('aria-pressed'), 'false');
  assert.ok((await remove.boundingBox()).height >= TOUCH_TARGET_PX);
  const mapBox = await land.locator('.boundary-map-canvas').boundingBox();
  const gap = (await remove.boundingBox()).y - (mapBox.y + mapBox.height);
  assert.ok(gap >= 0 && gap < 24, `the button is right under the map (${gap}px)`);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'no sideways scrolling');
  await page.screenshot({ path: out + '/corner-chosen.png' });
  mark('RC1/RC2 a tap on a corner chooses it, adds none, and offers a finger-sized button under the map');

  await remove.tap();
  await count(3);
  assert.deepEqual(await ring(), [four[0], four[2], four[3]]);
  assert.equal(await remove.count(), 0);
  assert.match((await words.innerText()).trim(), /^3 corners, /);
  await page.screenshot({ path: out + '/corner-removed.png' });
  mark('RC1/RC3 the button removes that corner; the map, the words and the coordinates agree');

  // RC2: a drag moves a corner and neither chooses, removes nor adds one, also when let go where it began
  const three = await ring();
  const box = await markers.nth(1).boundingBox();
  const from = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move(from[0] - 30, from[1] - 20, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(700);
  const moved = await ring();
  assert.equal(moved.length, 3);
  assert.notDeepEqual(moved[1], three[1]);
  assert.deepEqual([moved[0], moved[2]], [three[0], three[2]]);
  assert.equal(await remove.count(), 0);
  const again = await markers.nth(1).boundingBox();
  const home = [again.x + again.width / 2, again.y + again.height / 2];
  await page.mouse.move(...home);
  await page.mouse.down();
  await page.mouse.move(home[0] + 30, home[1], { steps: 6 });
  await page.mouse.move(...home, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(700);
  assert.equal((await ring()).length, 3, 'no corner added where the drag ended');
  assert.equal(await remove.count(), 0);
  // the same with a finger, and the next tap on the corner still counts
  const before = await ring();
  const finger = await markers.nth(2).boundingBox();
  const [x, y] = [finger.x + finger.width / 2, finger.y + finger.height / 2];
  const touch = await context.newCDPSession(page);
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (let i = 1; i <= 6; i++) await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + i * 6, y: y - i * 5 }] });
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(350);
  const after = await ring();
  assert.equal(after.length, 3);
  assert.notDeepEqual(after[2], before[2]);
  assert.deepEqual(after.slice(0, 2), before.slice(0, 2));
  assert.equal(await remove.count(), 0);
  await markers.nth(2).tap();
  await remove.waitFor();
  mark('RC2 a drag, by mouse or finger, moves a corner and does nothing else');

  // RC3: a choice ends when the outline changes some other way
  await markers.nth(0).tap();
  await remove.waitFor();
  await land.getByRole('button', { name: 'Undo last corner', exact: true }).tap();
  await count(2);
  assert.equal(await remove.count(), 0);
  mark('RC3 the choice ends when the outline changes');

  // RC2: by keyboard
  const two = await ring();
  await markers.nth(0).focus();
  await page.keyboard.press('Enter');
  await remove.waitFor();
  assert.ok(await markers.nth(0).evaluate((el) => el === document.activeElement), 'choosing keeps the focus on the corner');
  await remove.focus();
  await page.keyboard.press('Enter');
  await count(1);
  assert.deepEqual(await ring(), [two[1]]);
  assert.ok(await canvas.evaluate((el) => el === document.activeElement), 'the focus stays at the map');
  await markers.nth(0).focus();
  await page.keyboard.press('Space');
  await remove.focus();
  await page.keyboard.press('Space');
  await count(0);
  assert.equal(await text.inputValue(), '');
  mark('RC2/RC3 choosing and removing work by keyboard, down to an empty outline');

  // ZH1: with no corners again, zooming out brings the words back
  for (let i = 0; i < 4; i++) {
    await land.getByRole('button', { name: 'Zoom out', exact: true }).tap();
    await page.waitForTimeout(600);
  }
  assert.equal((await words.innerText()).trim(), ZOOM_IN_WORDS);
  mark('ZH1 the words come back when zoomed out with no corners');

  assert.deepEqual(errors, []);
  assert.deepEqual(outside.filter((u) => !u.startsWith('https://tiles.openfreemap.org/')), []);
  mark('RC4 no browser errors, and only the map was asked for outside');
} finally {
  await page.screenshot({ path: out + '/last-page.png', fullPage: true });
  await browser.close();
}
