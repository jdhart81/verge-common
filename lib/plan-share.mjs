// "How much of my land": the owner changes a layout by the share of land it plants.
// Invariants (tests in tests/plan-share.test.mjs; see docs/FIELD_DESIGN.md):
//  PE1 the percentage is a request and the engine's preview is the answer. The figure shown after
//      a change is the engine's own tree share, never the one asked for;
//  PE2 the steps are only layouts the engine can draw: hedge widths in whole 5 m steps, alleys in
//      whole machinery passes and never fewer than the engine's minimum. More land never means
//      less planting;
//  PE3 no step asks for more than this land's tree-cover limit;
//  PE4 the changed layout is the one that is scored: it replaces the option's layout and the
//      layout sent with the job, and nothing else about the option changes;
//  PE5 when only one step fits, there is nothing to change and no control is shown.
export const HEDGE_STEP_M = 5;           // the engine's grid
export const MIN_PASSES = 2;             // the landscape rule's own minimum
const MAX_PASSES = 40;

const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const round = (v) => Math.round(v * 1000) / 1000;

/** The share of a square field of `areaHa` that a ring of `width` metres takes (the engine's own default rule, HW1). */
export const hedgeShare = (width, areaHa) => {
  const side = Math.sqrt(areaHa * 1e4);
  return 2 * width >= side ? 1 : 1 - (1 - (2 * width) / side) ** 2;
};

/**
 * PE2, PE3: the layouts this option can become, smallest share first. `option` is one of
 * optionCards(...).options. Each step is { share, layout, detail }; `share` is an estimate until the
 * engine answers (PE1).
 */
export function shareSteps(option, { areaHa, limit, machineryM = 5 }) {
  const layout = option?.layout;
  if (!layout || !finite(areaHa) || areaHa <= 0 || !finite(limit) || !finite(machineryM) || machineryM <= 0) return [];
  const rowM = option.frame?.rows?.row_m;
  const steps = [];
  if (layout.mode === 'perimeter_hedge' && !layout.with_alleys) {
    for (let w = HEDGE_STEP_M; w <= 200; w += HEDGE_STEP_M) {
      const share = hedgeShare(w, areaHa);
      if (share > limit + 1e-9) break;
      steps.push({ share: round(share), layout: { ...layout, hedge_width_m: w }, detail: `a hedge ${w} m wide` });
    }
  } else if (finite(rowM) && rowM > 0 && (layout.mode === 'parallel_contour' || layout.with_alleys)) {
    const base = layout.with_alleys ? hedgeShare(layout.hedge_width_m, areaHa) : 0;
    for (let passes = MAX_PASSES; passes >= MIN_PASSES; passes--) {
      const alley = passes * machineryM;
      const share = base + (1 - base) * (rowM / (alley + rowM));
      if (share > limit + 1e-9) break;
      const next = layout.with_alleys ? { ...layout, with_alleys: { ...layout.with_alleys, alley_m: alley } } : { ...layout, alley_m: alley };
      steps.push({ share: round(share), layout: next, detail: `tree rows every ${alley} m` });
    }
  }
  return steps;
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** Where the option's present layout sits among its steps (nearest by share when it is not one of them). */
export function currentStep(steps, option) {
  const exact = steps.findIndex((step) => same(step.layout, option?.layout));
  if (exact >= 0) return exact;
  const now = option?.share ?? option?.preview?.figures?.treeShare ?? 0;
  return steps.reduce((best, step, i) => (Math.abs(step.share - now) < Math.abs(steps[best].share - now) ? i : best), 0);
}

/** PE5: whether there is anything to change. */
export const canChange = (steps) => steps.length > 1;

/** PE1, PE4: the site answer with one option's layout and preview replaced by the engine's answer. */
export function withChangedOption(site, id, layout, preview) {
  if (!site || !preview) return site;
  return {
    ...site,
    options: (site.options ?? []).map((option) => (option.id === id ? { ...option, layout, preview } : option)),
    jobLayouts: (site.jobLayouts ?? []).map((item) => (item.id === id ? { ...item, layout } : item)),
  };
}
