// A proposed loop for the weakest point (dfm-core 0.4.0 placeLoops), as the "loops" spine
// analysis. Invariants LO1 to LO3 in lib/woodland-spine.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { placeLoops, spineNetwork } from '@viridis/dfm-core';
import {
  SPINE_ANALYSES,
  LOOP_LINKS,
  LOOP_TRIALS,
  loopsOptions,
  loopEnds,
  spineAnalysisInput,
  spineResultForViewer,
} from '../lib/woodland-spine.mjs';
import { runSpineAnalysis } from '../lib/woodland-spine-run.mjs';
import { woodlandAnalysis, clearAnalysisCache } from '../server/woodland-analysis.mjs';
import { NOW, spineCoop, reviewWatershedLayers, member } from './woodland-spine-fixture.mjs';

const f = spineCoop();
reviewWatershedLayers(f);
const { input } = spineAnalysisInput(f.s, f.project, { now: NOW });
const started = Date.now();
const result = runSpineAnalysis('loops', input);
const took = Date.now() - started;
const runner = { run: async (k, i) => runSpineAnalysis(k, i) };
const steward = f.s.members.find((m) => m.role === 'steward' || m.steward)?.userId ?? f.s.members[0].userId;

await test('LO1 one proposal per run, inside the worker’s deadline', () => {
  assert.ok(SPINE_ANALYSES.includes('loops'));
  assert.deepEqual(loopsOptions(), { maxLinks: 1, maxTrials: 2, coveredOnly: false });
  assert.deepEqual([LOOP_LINKS, LOOP_TRIALS], [1, 2]);
  assert.equal(result.status, 'ok');
  assert.ok(result.proposals.length <= 1);
  assert.ok(result.trials <= LOOP_TRIALS);
  // The analysis worker stops a job at 25 s; this fixture is a whole fictional watershed.
  assert.ok(took < 20000, `took ${took} ms`);
});

await test('LO2 the proposal is the engine’s, verified, and adding it does what was promised', () => {
  assert.deepEqual(result, placeLoops({ ...input, treatments: [] }, loopsOptions()));
  assert.equal(result.proposals.length, 1);
  const p = result.proposals[0];
  assert.ok(p.robustPairsGained > 0 || p.separationsRemoved > 0);
  assert.equal(p.feature.properties.kind, 'planned');
  assert.equal(p.feature.properties.proposed, true);
  assert.deepEqual(p.needsConsent, p.crosses.filter((c) => c.consent !== 'covered').map((c) => c.parcel));
  const ends = loopEnds(p.feature);
  assert.deepEqual(ends.from, p.feature.geometry.coordinates[0].map((v) => Number(v.toFixed(6))));
  assert.equal(loopEnds({}), null);
  const net = spineNetwork({ ...input, treatments: [], connectors: [...(input.connectors ?? []), p.feature] });
  assert.equal(net.singlePointsOfFailure.length, result.after.singlePointsOfFailure);
  assert.equal(net.summary.robustPairs, result.after.robustPairs);
  assert.ok(result.after.singlePointsOfFailure <= result.before.singlePointsOfFailure);
  assert.match(result.limitations.join(' '), /straight line/);
  assert.doesNotMatch(JSON.stringify(result), /committed|guarantee/i);
  // Treatment units never enter.
  const withUnits = { ...input, treatments: [{ type: 'Feature', geometry: input.parcels[0].geometry, properties: { dfm_id: 'u1', intensity: 'clearcut' } }] };
  assert.deepEqual(runSpineAnalysis('loops', withUnits).proposals, result.proposals);
});

await test('LO3 stewards only, no plan; a member is refused before the engine runs and never sees a proposal', async () => {
  clearAnalysisCache();
  const calls = [];
  const counting = { run: async (k, i) => { calls.push(k); return runner.run(k, i); } };
  await assert.rejects(
    woodlandAnalysis(f.s, member.id, { projectId: f.project, kind: 'loops' }, { enabled: true, runner: counting, now: NOW }),
    (e) => e.status === 403 && /Only stewards/.test(e.message),
  );
  assert.deepEqual(calls, []);
  await assert.rejects(
    woodlandAnalysis(f.s, steward, { projectId: f.project, kind: 'loops', planId: 'p' }, { enabled: true, runner: counting, now: NOW }),
    /no treatment plan applies/,
  );
  assert.deepEqual(calls, []);
  const seen = await woodlandAnalysis(f.s, steward, { projectId: f.project, kind: 'loops' }, { enabled: true, runner: counting, now: NOW });
  assert.equal(seen.viewer, 'steward');
  assert.equal(seen.result.proposals.length, 1);
  assert.deepEqual(calls, ['loops']);
  // The second lock: whatever reached a non-steward would carry no proposal.
  const reduced = spineResultForViewer('loops', result, { steward: false, ownParcelIds: [], parcelIds: input.parcels.map((p) => p.properties.dfm_id) });
  assert.deepEqual([reduced.proposals, reduced.unresolved, reduced.loopsForStewards], [[], [], true]);
});
