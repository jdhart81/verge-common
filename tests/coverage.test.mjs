// Where each public data source reaches (lib/coverage.mjs):
//  CV1 scored plans cover the planning engine's own box, every corner inside;
//  CV2 outside it the choice says so in plain words and cannot be started;
//  CV3 the server refuses the same way before asking the planning services anything;
//  CV4 the aerial photo and the stream lines are asked for only where the Survey has them;
//  CV5 hectares first outside the United States, acres first inside, always both;
//  CV6 a short start does not put land elsewhere in a United States co-op priced in dollars.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { CURRENCY_BY_REGION, NOT_SET, PHOTO_OUTSIDE, PLANNING_BOX, PLANS_OUTSIDE, STREAMS_OUTSIDE, SURVEY_BOXES, middle, plansCover, sizeWords, startPlace, surveyCovers } from '../lib/coverage.mjs';
import { FIELDS_OFF, fieldChoiceBlock, landChoices } from '../lib/field-design-flow.mjs';
import { drawWords } from '../lib/draw-land.mjs';
import { quickStart } from '../lib/quick-start.mjs';
import { startSite } from '../server/field-design.mjs';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const square = (lon, lat, d = 0.002) => [[lon, lat], [lon + d, lat], [lon + d, lat + d], [lon, lat + d], [lon, lat]];
const VERMONT = square(-72.8, 44.2), MONTANA = square(-114.2, 48.3);
const PLACES = { france: square(0.9, 44.9), kenya: square(36.8, -0.4), india: square(77.2, 28.6), brazil: square(-47.9, -15.8), australia: square(149.1, -35.3), japan: square(138.5, 36.2), ontario: square(-79.4, 50.2), mexico: square(-99.1, 19.4) };

await test('CV1 scored plans cover the planning engine’s own box, every corner inside', () => {
  assert.deepEqual([...PLANNING_BOX], [-125.0, 24.0, -66.5, 49.5], 'the same box as contour/site_builder.py');
  assert.equal(plansCover(VERMONT), true);
  assert.equal(plansCover(MONTANA), true);
  for (const [name, ring] of Object.entries(PLACES)) assert.equal(plansCover(ring), false, name);
  assert.equal(plansCover(square(-150.0, 61.2)), false, 'Alaska is outside the engine’s box');
  assert.equal(plansCover(square(-157.9, 21.3)), false, 'so is Hawaii');
  // one corner over the line is outside
  assert.equal(plansCover([[-66.6, 45], [-66.4, 45], [-66.4, 45.1], [-66.6, 45.1], [-66.6, 45]]), false);
  for (const bad of [null, undefined, [], 'x', [[1, 2]], [[-72, 44], [-72, 'x'], [-71, 44]]]) assert.equal(plansCover(bad), false);
});

await test('CV2 outside it the choice says so in plain words and cannot be started', async () => {
  const view = (ring, allowed = true) => ({ parcels: [{ id: 'p', mine: true, name: 'Land', boundaries: [{ geometry: { coordinates: [ring] }, externalSearchAllowed: allowed }] }] });
  const [home] = landChoices(view(VERMONT));
  assert.equal(home.covered, true);
  assert.equal(fieldChoiceBlock(home, true), '');
  for (const [name, ring] of Object.entries(PLACES)) {
    const [land] = landChoices(view(ring));
    assert.equal(land.covered, false, name);
    assert.equal(fieldChoiceBlock(land, true), PLANS_OUTSIDE);
    assert.equal(fieldChoiceBlock(land, false), PLANS_OUTSIDE, 'said first, wherever the site runs');
    assert.ok(land.drawn && land.ring, 'the outline is still there for woods sketches');
  }
  assert.equal(fieldChoiceBlock(landChoices(view(PLACES.france, false))[0], true), PLANS_OUTSIDE, 'permission is not asked for a plan that cannot be made');
  assert.equal(landChoices({ parcels: [{ id: 'p', mine: true, boundaries: [] }] })[0].covered, null, 'unknown until the land is drawn');
  assert.equal(fieldChoiceBlock({ covered: null }, false), FIELDS_OFF);
  assert.match(PLANS_OUTSIDE, /do not cover this land yet\. Choose Woods: its sketches work anywhere in the world\.$/);
  for (const words of [PLANS_OUTSIDE, PHOTO_OUTSIDE, STREAMS_OUTSIDE]) assert.doesNotMatch(words, /SB1|CONUS|longitude|contiguous|error|certif|proven/i);
  const panel = await read('components/field-design-panel.tsx');
  assert.match(panel, /disabled=\{!!fieldChoiceBlock\(land, fields\)\}/);
});

await test('CV3 the server refuses the same way before asking the planning services anything', async () => {
  const state = (ring) => ({ members: [{ userId: 'u1', status: 'active', role: 'steward' }], parcels: [{ id: 'p1', createdBy: 'u1', status: 'submitted', boundaries: [{ id: 'b1', geometry: { type: 'Polygon', coordinates: [ring] }, externalSearchAllowed: true }] }] });
  const input = { parcelId: 'p1', landCover: 'cropland', region: 'northeast', soil: 'loam', machineryM: 12 };
  let asked = 0;
  const siteHost = new Proxy({}, { get: () => async () => { asked += 1; throw Object.assign(new Error('unreachable'), { status: 502 }); } });
  for (const [name, ring] of Object.entries(PLACES)) {
    await assert.rejects(startSite(state(ring), 'u1', input, { siteHost }), (error) => error.message === PLANS_OUTSIDE && error.status === 422, name);
  }
  assert.equal(asked, 0, 'nothing was asked of the planning services');
  const source = await read('server/field-design.mjs');
  const start = source.slice(source.indexOf('export async function startSite'));
  assert.ok(start.indexOf('plansCover(') > 0 && start.indexOf('plansCover(') < start.indexOf('siteHost.'), 'checked before the first call');
});

await test('CV4 the photo and the stream lines are asked for only where the Survey has them', async () => {
  assert.deepEqual(SURVEY_BOXES[0], PLANNING_BOX);
  for (const point of [[-72.8, 44.2], [-114.2, 48.3], [-149.9, 61.2], [-157.9, 21.3], [-66.1, 18.4]]) assert.equal(surveyCovers(point), true, String(point));
  for (const ring of Object.values(PLACES)) assert.equal(surveyCovers(middle(ring)), false);
  for (const bad of [null, [], ['a', 1], [NaN, 2]]) assert.equal(surveyCovers(bad), false);
  const map = await read('components/boundary-map.tsx');
  assert.match(map, /const here = !!centre && surveyCovers\(\[centre\.lng, centre\.lat\]\);\s+setPhotoOutside\(!photo && !here\);\s+if \(photo \|\| here\) setPhoto\(!photo\);/);
  assert.match(map, /\{photoOutside \? PHOTO_OUTSIDE : PHOTO_BUTTON_NOTE\}/);
  const editor = await read('components/woodland-map-editor.tsx');
  const fetchAt = editor.indexOf('await fetch(streamQuery(box, page))');
  const guard = editor.indexOf('if (!surveyCovers([(box[0] + box[2]) / 2, (box[1] + box[3]) / 2]))');
  assert.ok(guard > 0 && guard < fetchAt, 'the area is checked before the Survey is asked');
  assert.match(editor.slice(guard, fetchAt), /setStreamsNote\(STREAMS_OUTSIDE\);\s+return;/);
  assert.match(PHOTO_OUTSIDE, /United States only\. The street map works everywhere\.$/);
  // Outside the Survey's reach the steward is pointed to the elevation reading, then to drawing.
  assert.match(STREAMS_OUTSIDE, /United States only\. Use “Read streams from elevation” for a draft, draw the stream lines yourself/);
});

await test('CV5 hectares first outside the United States, acres first inside, always both', () => {
  assert.equal(sizeWords(40468.564224, [-72.8, 44.2]), 'about 10.0 acres (4.05 hectares)');
  assert.equal(sizeWords(40468.564224, [0.9, 44.9]), 'about 4.05 hectares (10.0 acres)');
  assert.equal(sizeWords(40468.564224, null), 'about 10.0 acres (4.05 hectares)', 'acres first when the place is unknown, as before');
  assert.equal(sizeWords(2500000, [36.8, -0.4]), 'about 250 hectares (618 acres)');
  const text = (ring) => JSON.stringify({ type: 'Polygon', coordinates: [ring] });
  assert.match(drawWords(text(PLACES.kenya)).text, /^4 corners, about [\d.]+ hectares \([\d.]+ acres\)\./);
  assert.match(drawWords(text(VERMONT)).text, /^4 corners, about [\d.]+ acres \([\d.]+ hectares\)\./);
});

await test('CV6 a short start does not put land elsewhere in a United States co-op priced in dollars', async () => {
  const supported = Intl.supportedValuesOf('currency');
  assert.deepEqual(startPlace({ ring: VERMONT, locale: 'fr-FR' }), { country: 'US', currency: 'USD' }, 'the land decides, not the browser');
  assert.deepEqual(startPlace({ ring: PLACES.france, locale: 'fr-FR' }), { country: 'France', currency: 'EUR' });
  assert.deepEqual(startPlace({ ring: PLACES.kenya, locale: 'en-KE' }), { country: 'Kenya', currency: 'KES' });
  assert.deepEqual(startPlace({ ring: PLACES.india, locale: 'hi-IN' }), { country: 'India', currency: 'INR' });
  assert.deepEqual(startPlace({ ring: PLACES.japan, locale: 'ja' }), { country: 'Japan', currency: 'JPY' }, 'a language alone names its likely country');
  // a browser set to the United States says nothing about land that is elsewhere
  for (const locale of ['en-US', 'en', '', 'not a locale', 'xx-ZZ']) assert.deepEqual(startPlace({ ring: PLACES.brazil, locale }), { country: NOT_SET, currency: 'USD' }, locale);
  assert.deepEqual(startPlace({ ring: PLACES.france, locale: 'fr-FR', supported: ['USD'] }), { country: NOT_SET, currency: 'USD' }, 'a currency this runtime cannot format is not chosen');
  for (const [region, currency] of Object.entries(CURRENCY_BY_REGION)) {
    assert.match(region, /^[A-Z]{2}$/);
    assert.ok(supported.includes(currency), `${region}: ${currency}`);
  }
  assert.ok(Object.keys(CURRENCY_BY_REGION).length > 150);
  const made = (ring, locale) => quickStart({ landName: 'Home', land: 'woods', geometry: { type: 'Polygon', coordinates: [ring] }, confirmed: true, locale }).steps[0].payload;
  assert.deepEqual([made(VERMONT, 'en-US').country, made(VERMONT, 'en-US').currency], ['US', 'USD']);
  assert.deepEqual([made(PLACES.australia, 'en-AU').country, made(PLACES.australia, 'en-AU').currency], ['Australia', 'AUD']);
  assert.deepEqual([made(PLACES.mexico, 'en-US').country, made(PLACES.mexico, 'en-US').currency], [NOT_SET, 'USD']);
  assert.match(await read('components/quick-start.tsx'), /locale: navigator\.language,/);
});
