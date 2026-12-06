// "How much of my land" (lib/plan-share.mjs):
//  PE1 the engine's preview is the answer; PE2 only layouts the engine can draw, and more land never means less planting;
//  PE3 never over the land's limit; PE4 the changed layout is the one scored; PE5 one step, no control.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { HEDGE_STEP_M, MIN_PASSES, canChange, currentStep, hedgeShare, shareSteps, withChangedOption } from '../lib/plan-share.mjs';

const hedge = { id: 'hedge', layout: { mode: 'perimeter_hedge', hedge_width_m: 10, planting: 'native' }, preview: { figures: { treeShare: 0.118 } } };
const rows = { id: 'rows', layout: { mode: 'parallel_contour', alley_m: 30 }, frame: { rows: { row_m: 5 } }, preview: { figures: { treeShare: 0.14 } } };
const both = { id: 'hedge-and-rows', layout: { mode: 'perimeter_hedge', hedge_width_m: 10, with_alleys: { mode: 'parallel_contour', alley_m: 30 } }, frame: { rows: { row_m: 5 } } };
const land = { areaHa: 10, limit: 0.25, machineryM: 5 };

await test('PE2 PE3 hedge steps are whole 5 m widths under the limit, growing with the share', () => {
  const steps = shareSteps(hedge, land);
  assert.deepEqual(steps.map((s) => s.layout.hedge_width_m), [5, 10, 15, 20]);
  for (const s of steps) {
    assert.equal(s.layout.hedge_width_m % HEDGE_STEP_M, 0);
    assert.ok(s.share <= 0.25);
    assert.equal(s.layout.planting, 'native', 'everything else about the layout is kept');
    assert.equal(s.share, Math.round(hedgeShare(s.layout.hedge_width_m, 10) * 1000) / 1000);
  }
  assert.deepEqual(steps.map((s) => s.share), steps.map((s) => s.share).sort((a, b) => a - b));
  assert.ok(hedgeShare(25, 10) > 0.25, 'the next width would be over the limit');
  assert.equal(currentStep(steps, hedge), 1);
  assert.equal(steps[1].detail, 'a hedge 10 m wide');
});

await test('PE2 PE3 row steps are whole machinery passes, never fewer than the minimum', () => {
  const steps = shareSteps(rows, land);
  const alleys = steps.map((s) => s.layout.alley_m);
  assert.equal(alleys[0], 200);
  assert.equal(alleys.at(-1), 15, '10 m alleys would plant a third of the field');
  for (const a of alleys) assert.ok(a % 5 === 0 && a / 5 >= MIN_PASSES);
  assert.deepEqual(steps.map((s) => s.share), steps.map((s) => s.share).sort((a, b) => a - b));
  assert.ok(steps.every((s) => s.share <= 0.25 && s.layout.mode === 'parallel_contour'));
  assert.equal(steps[currentStep(steps, rows)].layout.alley_m, 30);
  const wide = shareSteps(rows, { ...land, machineryM: 12 });
  assert.ok(wide.every((s) => s.layout.alley_m % 12 === 0 && s.layout.alley_m >= 24));
});

await test('PE2 hedge with rows keeps its hedge and changes the rows', () => {
  const steps = shareSteps(both, land);
  assert.ok(steps.length > 2);
  for (const s of steps) {
    assert.equal(s.layout.hedge_width_m, 10);
    assert.equal(s.layout.with_alleys.mode, 'parallel_contour');
    assert.ok(s.share > hedgeShare(10, 10) && s.share <= 0.25);
  }
});

await test('PE5 one step or none means no control', () => {
  const yard = shareSteps({ layout: { mode: 'perimeter_hedge', hedge_width_m: 5, planting: 'native' } }, { areaHa: 0.2, limit: 0.5 });
  assert.equal(yard.length, 1);
  assert.equal(canChange(yard), false);
  assert.equal(canChange(shareSteps(hedge, land)), true);
  for (const bad of [{}, { areaHa: 0, limit: 0.25 }, { areaHa: 10 }, { areaHa: 10, limit: 0.25, machineryM: 0 }]) assert.deepEqual(shareSteps(hedge, bad), []);
  assert.deepEqual(shareSteps({ layout: { mode: 'straight', alley_m: 30 } }, land), [], 'a layout this screen cannot change is left alone');
  assert.deepEqual(shareSteps(null, land), []);
  assert.deepEqual(shareSteps({ layout: { mode: 'parallel_contour', alley_m: 30 } }, land), [], 'no row width from the engine, no guess');
});

await test('PE1 PE4 the engine\'s answer replaces the option, and the changed layout is the one scored', () => {
  const site = {
    siteId: 's', placement: { lon0: 1 },
    options: [{ id: 'hedge', title: 'T', summary: 'S', layout: hedge.layout, preview: { figures: { treeShare: 0.118 } } }, { id: 'rows', layout: rows.layout, preview: {} }],
    jobLayouts: [{ id: 'designer-choice' }, { id: 'hedge', label: 'T', layout: hedge.layout }, { id: 'rows', layout: rows.layout }],
  };
  const asked = { ...hedge.layout, hedge_width_m: 15 };
  const answer = { figures: { treeShare: 0.171 }, label: 'derived', frame: { hedge: { width_m: 15 } } };
  const next = withChangedOption(site, 'hedge', asked, answer);
  assert.equal(next.options[0].preview.figures.treeShare, 0.171, 'the figure is the engine\'s, not the estimate');
  assert.deepEqual(next.options[0].layout, asked);
  assert.deepEqual([next.options[0].title, next.options[0].summary], ['T', 'S']);
  assert.deepEqual(next.jobLayouts[1], { id: 'hedge', label: 'T', layout: asked });
  assert.deepEqual(next.options[1], site.options[1]);
  assert.deepEqual(next.jobLayouts[0], { id: 'designer-choice' });
  assert.deepEqual(next.placement, site.placement);
  assert.equal(site.options[0].layout.hedge_width_m, 10, 'the original answer is not altered');
  assert.equal(withChangedOption(site, 'hedge', asked, null), site, 'no answer from the engine, no change');
});

await test('PE1 the screen asks the engine and shows its figure', () => {
  const screen = readFileSync(new URL('../components/field-design-panel.tsx', import.meta.url), 'utf8');
  assert.match(screen, /ask\('preview'/);
  assert.match(screen, /withChangedOption\(/);
  assert.match(screen, /setSite\(\(now\) => now \?\? fieldDesign\)/, 'a late answer about the site never replaces one the owner is changing');
  assert.doesNotMatch(screen, /step\.share\s*\*\s*100[^\n]*of the land/, 'an estimate is never shown as the land\'s figure');
});
