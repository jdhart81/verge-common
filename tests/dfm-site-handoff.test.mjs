// The handoff from dendriticforest.com: a Landscape Package downloaded from its "Open your own
// landscape" page is imported here, saved and checked, and gives the answer it gave there.
// Fixtures in tests/fixtures/dfm-site-*.json were written by that page's code at hdfm-framework
// f840d5c (dfm-core 0.4.0) from its bundled fictional examples. Synthetic data only.
//   AT1 every link kind the engine takes can be imported and saved (lib/woodland-spine.mjs);
//   HO1 an imported package passes the same validation a steward's save applies;
//   HO2 the corridor check on the imported layers links the same number of core pairs as the
//       engine does on the package itself;
//   HO3 links the engine proposed arrive as planned links still marked proposed, and the
//       network they were proposed for is as robust here as it was there;
//   AT2 the gap-crossing setting (stepping stones, water narrower than the gap) comes across with
//       its source, so coast, delta, lake and prairie designs check here as they did there;
//   HO4 what is left out is said in the import notes, never dropped silently.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  LIGHT_INTENSITIES,
  SPINE_LINK_KINDS,
  checkConnectivitySync,
  deriveSpine,
  fromLandscapePackage,
  spineNetwork,
  validateInput,
} from '@viridis/dfm-core';
import { importDraft, importNotes, draftProblems } from '../lib/woodland-editor.mjs';
import { cleanLayers, woodlandCheckInput } from '../lib/woodland-input.mjs';
import { LINK_KINDS, spineProblems, spineParams } from '../lib/woodland-spine.mjs';

const load = async (name) =>
  JSON.parse(await readFile(new URL(`./fixtures/dfm-site-${name}.json`, import.meta.url), 'utf8'));
/** What save_woodland_layers validates (lib/woodland.mjs), without a co-op around it. */
function saved(pkg) {
  const draft = importDraft(pkg, 'layers');
  assert.deepEqual(draftProblems(draft.layers, [], LIGHT_INTENSITIES), []);
  const layers = cleanLayers(draft.layers);
  const p = draft.params;
  const params = { minWidthM: Number(p.minWidthM), minWidthSource: p.minWidthSource, ...(p.roadWidthM != null ? { roadWidthM: Number(p.roadWidthM) } : {}), ...spineParams(p) };
  assert.deepEqual(validateInput({ ...layers, params, treatments: [] }).errors, []);
  assert.deepEqual(spineProblems(layers, params, 2026), []);
  if (layers.streams?.length || layers.connectors?.length)
    assert.equal(deriveSpine({ ...layers, params }).status, 'ok');
  return { layers, params };
}
const linked = (r) => r.linkedBefore.length;

await test('AT1 + AT2 + HO1 + HO2 packages from plateau and coast country import, save and check as they did', async () => {
  assert.deepEqual([...LINK_KINDS], [...SPINE_LINK_KINDS]);
  const kinds = new Set();
  for (const name of ['terrain-plateau', 'terrain-coast']) {
    const pkg = await load(name);
    for (const f of pkg.layers.connectors) kinds.add(f.properties.kind);
    const { layers, params } = saved(pkg);
    assert.equal(layers.connectors.length, pkg.layers.connectors.length);
    assert.deepEqual(layers.connectors.map((f) => f.properties.kind), pkg.layers.connectors.map((f) => f.properties.kind));
    const here = checkConnectivitySync(woodlandCheckInput(layers, [], [], params));
    const there = checkConnectivitySync({ ...fromLandscapePackage(pkg), treatments: [], parcels: [] });
    assert.equal(here.status, there.status, name);
    assert.equal(here.status, 'pass', name);
    assert.equal(linked(here), linked(there), name);
    assert.ok(linked(here) >= 1, name);
    if (pkg.params.gapCrossingM) {
      // AT2: kept with its source, and named in the result's own limitations.
      assert.equal(params.gapCrossingM, pkg.params.gapCrossingM);
      assert.equal(params.gapCrossingSource, pkg.params.gapCrossingSource);
      assert.match(here.limitations.join(' '), /stepping stones/);
      // Without the setting the inlet separates the cores it joins with it.
      const { gapCrossingM: _g, gapCrossingSource: _s, ...strict } = params;
      assert.ok(linked(checkConnectivitySync(woodlandCheckInput(layers, [], [], strict))) < linked(here), name);
    }
  }
  // Kinds no forest-only list held.
  assert.ok([...kinds].some((k) => !['ridge', 'valley', 'saddle', 'planned'].includes(k)), [...kinds].join());
});

await test('HO3 proposed loops arrive as planned links marked proposed, and the network is as robust as promised', async () => {
  const pkg = await load('watershed-with-loops');
  const proposedThere = pkg.layers.connectors.filter((f) => f.properties.proposed === true);
  assert.equal(proposedThere.length, 3);
  const { layers, params } = saved(pkg);
  const proposedHere = layers.connectors.filter((f) => f.properties.proposed === true);
  assert.equal(proposedHere.length, 3);
  assert.ok(proposedHere.every((f) => f.properties.kind === 'planned'));
  // The original loop-n names survive as the links' names.
  assert.deepEqual(proposedHere.map((f) => f.properties.name).sort(), ['loop-1', 'loop-2', 'loop-3']);
  const net = spineNetwork({ ...woodlandCheckInput(layers, [], [], params) });
  assert.equal(net.status, 'ok');
  assert.deepEqual([net.summary.robustPairs, net.summary.totalPairs, net.singlePointsOfFailure.length], [6, 6, 0]);
});

await test('HO4 what an import leaves out is said: woodlots, units, and settings not used here', async () => {
  const loops = importNotes(await load('watershed-with-loops'), 'layers').join(' ');
  assert.match(loops, /Not imported: woodlots \(record each one, with its holder’s consent/);
  assert.match(loops, /treatment units/);
  assert.doesNotMatch(loops, /proposed/); // kept now, so not listed as dropped
  const coast = importNotes(await load('terrain-coast'), 'layers').join(' ');
  assert.doesNotMatch(coast, /gapCrossingM/); // AT2: used now
  // A gap distance needs its source.
  assert.match(spineProblems({}, { minWidthM: 60, gapCrossingM: 40 }, 2026).join(' '), /Record where the gap-crossing distance comes from/);
  assert.match(spineProblems({}, { minWidthM: 60, gapCrossingM: 5000, gapCrossingSource: 'x' }, 2026).join(' '), /between 0 and 1,000 m/);
  // A known limit, stated rather than hidden: the editor takes no polygon with a hole, so a
  // lake with an island must be redrawn before it can be saved.
  const lakes = importDraft(await load('terrain-lakes'), 'layers');
  assert.match(draftProblems(lakes.layers, [], LIGHT_INTENSITIES).join(' '), /water: .*without holes/);
});
