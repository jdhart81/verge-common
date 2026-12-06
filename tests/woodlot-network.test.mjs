// "My woods on the corridor network" (lib/woodlot-network.mjs):
//  ON1 the network is the co-op's latest reviewed layers only; ON2 the share is measured and the
//  sketch is the network clipped to the outline; ON3 worked out in the browser, nothing stored or sent;
//  ON4 the words say what was measured and carry the limit; ON5 no network is said plainly.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { area } from '@turf/area';
import { NETWORK_WORDS, coopNetwork } from '../lib/woodlot-network.mjs';
import { woodlotOptions } from '../lib/woodlot-options.mjs';
import { sketchRecord } from '../lib/land-sketch.mjs';

const x = -73.25, y = 44.05, dx = 400 / (111320 * Math.cos((y * Math.PI) / 180)), dy = 200 / 111320;
const outline = [[x, y], [x + dx, y], [x + dx, y + dy], [x, y + dy]];
const box = (x0, x1, y0, y1) => ({ type: 'Feature', properties: { spine: true }, geometry: { type: 'Polygon', coordinates: [[[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]] } });
// a band across the western quarter of the woods, running far beyond them north and south
const band = box(x, x + dx / 4, y - dy, y + 2 * dy);
const layers = (status, retained, projectId = 'w1') => ({ projectId, status, layers: { retained, coreAreas: [], streams: [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [[x, y], [x, y + dy]] } }] } });

await test('ON1 only the latest reviewed layers are the network', () => {
  assert.deepEqual(coopNetwork({}), { mapped: false, features: [] });
  assert.equal(coopNetwork({ woodlandLayers: [layers('submitted', [band])] }).mapped, false, 'a draft is not the network');
  const far = box(x + 1, x + 1.01, y, y + dy);
  const net = coopNetwork({ woodlandLayers: [layers('reviewed', [far]), layers('reviewed', [band]), layers('submitted', [far]), layers('reviewed', [far], 'w2')] });
  assert.equal(net.features.length, 2, 'the latest reviewed version of each woodland project');
  assert.deepEqual(net.features[0].geometry, band.geometry);
  assert.ok(net.features.every((f) => f.properties.kind === 'network' && Object.keys(f.properties).length === 1), 'no names or notes come along');
  assert.equal(coopNetwork({ woodlandLayers: [layers('reviewed', [])] }).mapped, false, 'lines alone are not a corridor');
});

await test('ON2 the share is measured and the sketch is the network clipped to the woods', () => {
  const made = woodlotOptions(outline, coopNetwork({ woodlandLayers: [layers('reviewed', [band])] }));
  assert.deepEqual(made.options.map((o) => o.id), ['network', 'along', 'across']);
  assert.equal(made.network.state, 'on');
  assert.ok(Math.abs(made.network.share - 0.25) < 0.002);
  const step = made.options[0].steps[0];
  assert.equal(step.widthM, null);
  const kinds = step.overlay.collection.features.map((f) => f.properties.kind);
  assert.deepEqual(kinds, ['field', 'network', 'corridor']);
  const [woods, , corridor] = step.overlay.collection.features;
  assert.ok(Math.abs(area(corridor) / area(woods) - 0.25) < 0.002);
  for (const [lon, lat] of corridor.geometry.coordinates.flat()) assert.ok(lon >= x - 1e-9 && lon <= x + dx / 4 + 1e-9 && lat >= y - 1e-9 && lat <= y + dy + 1e-9, 'the sketch stays inside both shapes');
  const whole = woodlotOptions(outline, coopNetwork({ woodlandLayers: [layers('reviewed', [box(x - 1, x + 1, y - 1, y + 1)])] }));
  assert.equal(whole.network.share, 1, 'woods wholly inside the network are all of it, never more');
});

await test('ON4 ON5 the words say what was measured, and no network is said plainly', () => {
  const on = woodlotOptions(outline, coopNetwork({ woodlandLayers: [layers('reviewed', [band])] })).network;
  assert.match(on.words, /^About 25% of your woods lies on the corridor network your co-op has mapped/);
  assert.match(on.words, /structural connectivity only/);
  const off = woodlotOptions(outline, coopNetwork({ woodlandLayers: [layers('reviewed', [box(x + 1, x + 1.01, y, y + dy)])] }));
  assert.equal(off.network.state, 'off');
  assert.deepEqual(off.options.map((o) => o.id), ['along', 'across']);
  assert.match(off.network.words, /not on the corridor network/);
  const none = woodlotOptions(outline, coopNetwork({}));
  assert.deepEqual([none.network.state, none.network.words], ['none', NETWORK_WORDS.none]);
  assert.equal(woodlotOptions(outline).network.state, 'none');
  assert.equal(none.options.length, 2, 'the owner still gets their own sketches');
  for (const words of [on.words, off.network.words, NETWORK_WORDS.none]) assert.doesNotMatch(words, /species|carbon|earn|certif|old.growth condition|priority|must/i);
});

await test('ON2 a sketch that follows the network is kept without a width', () => {
  const record = sketchRecord({ kind: 'woods-corridor', direction: 'network', share: 0.25, widthM: 40 }, '2026-12-06');
  assert.equal(record.widthM, undefined);
  assert.deepEqual(record.figures.map((f) => f.id), ['share', 'follows']);
  assert.equal(sketchRecord({ kind: 'woods-corridor', direction: 'network', share: 1 }, 'd').share, 1);
  assert.throws(() => sketchRecord({ kind: 'woods-corridor', direction: 'network', share: 0 }, 'd'), /more than none/);
  assert.throws(() => sketchRecord({ kind: 'woods-corridor', direction: 'along', widthM: 40, share: 0.6 }, 'd'), /at most half/);
  assert.throws(() => sketchRecord({ kind: 'hedge', direction: 'network', share: 0.2 }, 'd'), /5 to 400/, 'only a woods corridor can follow the network');
});

await test('ON3 worked out in the browser: the rules call nothing and store nothing', () => {
  const rules = readFileSync(new URL('../lib/woodlot-network.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(rules, /fetch\(|https?:\/\/|localStorage|XMLHttpRequest/);
});
