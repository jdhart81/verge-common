// Woods in "Plan my land" (lib/woodlot-options.mjs):
//  WO1 the DFM engine's own draft, clipped to the outline, with a measured share;
//  WO2 two ready sketches with 5 m width steps; the width is the owner's choice, never a reviewed minimum;
//  WO3 the words say what the corridor is and carry the standing limit;
//  WO4 geometry only, labelled derived; WO5 worked out in the browser, nothing sent.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { area } from '@turf/area';
import { SPINE_VERSION } from '@viridis/dfm-core';
import { CORRIDOR_NOTE, MAX_SHARE, MIN_WIDTH_M, WIDTH_SOURCE, WIDTH_STEP_M, WOODS_CHOICE, woodlotOptions } from '../lib/woodlot-options.mjs';

// about 400 m east-west by 200 m north-south
const x = -73.25, y = 44.05, dx = 400 / (111320 * Math.cos((y * Math.PI) / 180)), dy = 200 / 111320;
const outline = [[x, y], [x + dx, y], [x + dx, y + dy], [x, y + dy]];
const made = woodlotOptions(outline);

await test('WO1 the corridor is the engine\'s, lies inside the woods, and its share is measured', () => {
  assert.ok(Math.abs(made.areaHa - 8) < 0.1);
  for (const option of made.options)
    for (const step of option.steps) {
      assert.equal(step.engine, SPINE_VERSION);
      const [woods, band] = step.overlay.collection.features;
      assert.deepEqual([woods.properties.kind, band.properties.kind], ['field', 'corridor']);
      assert.ok(Math.abs(step.share - area(band) / area(woods)) < 0.001);
      assert.ok(area(band) <= area(woods));
    }
  const along = made.options.find((o) => o.id === 'along').steps.find((s) => s.widthM === 40);
  assert.ok(Math.abs(along.share - 40 / 200) < 0.01, 'a 40 m band the long way through 200 m of woods is a fifth of it');
  const across = made.options.find((o) => o.id === 'across').steps.find((s) => s.widthM === 40);
  assert.ok(Math.abs(across.share - 40 / 400) < 0.01, 'the short way, a tenth');
  for (const [lon, lat] of along.overlay.collection.features[1].geometry.coordinates.flat(along.overlay.collection.features[1].geometry.type === 'MultiPolygon' ? 2 : 1))
    assert.ok(lon >= x - 1e-6 && lon <= x + dx + 1e-6 && lat >= y - 1e-6 && lat <= y + dy + 1e-6, 'every corner of the corridor is inside the woods');
});

await test('WO2 two sketches, 5 m steps, wider is more, never over half the woods', () => {
  assert.deepEqual(made.options.map((o) => o.id), ['along', 'across']);
  for (const option of made.options) {
    const widths = option.steps.map((s) => s.widthM);
    assert.equal(widths[0], MIN_WIDTH_M);
    assert.ok(widths.every((w, i) => w % WIDTH_STEP_M === 0 && (i === 0 || w === widths[i - 1] + WIDTH_STEP_M)));
    const shares = option.steps.map((s) => s.share);
    assert.deepEqual(shares, shares.toSorted((a, b) => a - b));
    assert.ok(shares.at(-1) <= MAX_SHARE);
    assert.ok(option.start >= 0 && option.start < option.steps.length);
  }
  assert.equal(made.options[0].steps[made.options[0].start].widthM, 40, 'opens near a fifth of the woods');
  assert.match(WIDTH_SOURCE, /landowner/);
  assert.match(WIDTH_SOURCE, /not a reviewed minimum/);
});

await test('WO3 WO4 the words say what it is, carry the limit, and claim nothing', () => {
  assert.match(CORRIDOR_NOTE, /crown trees/);
  assert.match(CORRIDOR_NOTE, /never cut/);
  assert.match(CORRIDOR_NOTE, /structural connectivity only/);
  assert.match(CORRIDOR_NOTE, /no carbon, money or verdict/);
  assert.equal(made.note, CORRIDOR_NOTE);
  for (const option of made.options) {
    assert.equal(option.label, 'derived');
    assert.doesNotMatch(`${option.title} ${option.summary}`, /old.growth condition|species|genetic|carbon|earn|certif|guarantee/i);
  }
  assert.deepEqual(WOODS_CHOICE, { id: 'woods', label: 'Woods', hint: 'Trees already growing' });
});

await test('WO1 an outline that is not one gets nothing', () => {
  for (const bad of [null, [], [[0, 0], [1, 1]], [[0, 0], [1, 'a'], [1, 1]], [[1, 1], [1, 1], [1, 1]]]) assert.equal(woodlotOptions(bad), null);
  const closed = woodlotOptions([...outline, outline[0]]);
  assert.equal(closed.options.length, 2, 'a closed ring is read the same as an open one');
});

await test('WO5 worked out in the browser: the rules call nothing', () => {
  const rules = readFileSync(new URL('../lib/woodlot-options.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(rules, /fetch\(|https?:\/\/|XMLHttpRequest/);
});
