// The plan for the whole landscape (dfm-core 0.4.4 landscapePlan), as the "landscape" spine
// analysis. Invariants LA1 to LA5 in lib/woodland-spine.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { landscapePlan, deriveSpine } from '@viridis/dfm-core';
import {
  SPINE_ANALYSES,
  landscapeInput,
  landscapeResult,
  spineAnalysisInput,
  spineResultForViewer,
} from '../lib/woodland-spine.mjs';
import { runSpineAnalysis, WOODLAND_JOBS } from '../lib/woodland-spine-run.mjs';
import { woodlandAnalysis, clearAnalysisCache } from '../server/woodland-analysis.mjs';
import { NOW, spineCoop, reviewWatershedLayers, member } from './woodland-spine-fixture.mjs';

const coop = () => {
  const f = spineCoop();
  reviewWatershedLayers(f);
  return f;
};
const f0 = coop();
const { input } = spineAnalysisInput(f0.s, f0.project, { now: NOW });
const result = runSpineAnalysis('landscape', input);

await test('LA1 the plan is the engine’s, drafted from the reviewed lines; no treatment plan applies', async () => {
  assert.ok(SPINE_ANALYSES.includes('landscape') && WOODLAND_JOBS.includes('landscape'));
  assert.equal(result.status, 'ok', result.reasons?.join(' '));
  assert.equal(result.engine, 'dfm-landscape-0.1.0');
  // The engine's own answer for the same input: nothing is computed here.
  const direct = landscapePlan(landscapeInput(input));
  assert.deepEqual(result, landscapeResult(direct));
  assert.deepEqual(result.summary, direct.summary);
  // One branch per reviewed line, each with the corridor deriveSpine drafts for it.
  const lines = [...input.streams, ...(input.connectors ?? [])];
  assert.equal(result.summary.branches, lines.length);
  assert.equal(direct.features.length, deriveSpine({ streams: input.streams, connectors: input.connectors, params: input.params }).features.length);
  // With no owner's change everything in the plan is joined.
  assert.equal(result.summary.joinedHa, result.summary.planHa);
  assert.equal(result.summary.cutOffHa, 0);
  assert.equal(result.summary.removedHa, 0);
  assert.ok(result.branches.every((b) => b.state === 'joined'));
  // Treatment units never enter, and a plan is refused.
  const withUnits = { ...input, treatments: [{ type: 'Feature', geometry: input.parcels[0].geometry, properties: { dfm_id: 'u1', intensity: 'clearcut' } }] };
  assert.deepEqual(runSpineAnalysis('landscape', withUnits), result);
  clearAnalysisCache();
  await assert.rejects(
    woodlandAnalysis(f0.s, f0.s.members[0].userId, { projectId: f0.project, kind: 'landscape', planId: 'p' }, { enabled: true, runner: { run: async (k, i) => runSpineAnalysis(k, i) }, now: NOW }),
    /no treatment plan applies/,
  );
});

await test('LA2 the share is a landscape number, measured where the result says', () => {
  const s = result.summary;
  assert.deepEqual(s.band, [0.2, 0.3]);
  assert.ok(s.landscapeHa > 0 && s.planHa > 0 && s.planHa < s.landscapeHa);
  assert.equal(s.planShare, Math.round((s.planHa / s.landscapeHa) * 1e4) / 1e4);
  assert.equal(s.inBand, s.joinedShare < 0.2 ? 'below' : s.joinedShare > 0.3 ? 'above' : 'inside');
  // No outline is recorded for a project yet, and the result says what was used instead.
  assert.match(result.warnings.join(' '), /measured inside the rectangle around the lines/);
  // One woodlot may carry far more than the landscape's share: the rows differ.
  const shares = result.parcels.map((p) => p.shareOfParcel);
  assert.ok(Math.max(...shares) - Math.min(...shares) > 0.05);
  for (const p of result.parcels) {
    assert.ok(p.areaHa > 0 && p.planHa >= 0 && p.planHa <= p.areaHa + 0.001);
    assert.ok(p.shareOfPlan >= 0 && p.shareOfPlan <= 1);
  }
});

await test('LA3 a woodlot reaches the engine as an outline and an id, and nothing about an owner comes back', () => {
  const sent = landscapeInput(input);
  assert.equal(sent.parcels.length, input.parcels.length);
  assert.ok(input.parcels.some((p) => 'consent' in p.properties), 'the analysis input does carry consent');
  for (const p of sent.parcels) assert.deepEqual(Object.keys(p.properties), ['dfm_id']);
  assert.deepEqual(Object.keys(sent).sort(), ['connectors', 'params', 'parcels', 'streams', 'water']);
  assert.equal(sent.treatments, undefined);
  const text = JSON.stringify(result);
  assert.ok(!/consent|owner/i.test(text.replace(/"limitations":\[[^\]]*\]/, '').replace(/"warnings":\[[^\]]*\]/, '')), 'no consent or owner field in the numbers');
  for (const p of result.parcels) assert.deepEqual(Object.keys(p).sort(), ['areaHa', 'branches', 'changes', 'corridorHa', 'cuts', 'id', 'planHa', 'shareOfParcel', 'shareOfPlan']);
});

await test('LA4 a member sees the landscape’s numbers and their own woodlots; a steward sees every woodlot', async () => {
  const ids = input.parcels.map((p) => p.properties.dfm_id);
  assert.equal(spineResultForViewer('landscape', result, { steward: true }), result);
  const own = [ids[0]];
  const seen = spineResultForViewer('landscape', result, { steward: false, ownParcelIds: own, parcelIds: ids });
  assert.deepEqual(seen.summary, result.summary);
  assert.deepEqual(seen.parcels.map((p) => p.id), own);
  assert.equal(seen.parcelsForStewards, true);
  const none = spineResultForViewer('landscape', result, { steward: false, ownParcelIds: [], parcelIds: ids });
  assert.deepEqual(none.parcels, []);
  // Through the server: a member gets the summary and only the woodlots they recorded.
  const f = coop();
  clearAnalysisCache();
  const shown = await woodlandAnalysis(f.s, member.id, { projectId: f.project, kind: 'landscape' }, { enabled: true, runner: { run: async (k, i) => runSpineAnalysis(k, i) }, now: NOW });
  assert.equal(shown.viewer, 'member');
  assert.equal(shown.result.status, 'ok');
  assert.deepEqual(shown.result.summary, result.summary);
  assert.ok(shown.result.parcels.every((p) => (f.s.parcels ?? []).find((x) => x.id === p.id)?.createdBy === member.id));
  assert.ok(shown.result.parcels.length < result.parcels.length);
  // Nothing about another member's woodlot is left in what the member receives.
  const theirs = new Set(shown.result.parcels.map((p) => p.id)), text = JSON.stringify(shown.result);
  for (const other of ids.filter((i) => !theirs.has(i))) assert.ok(!text.includes(`"${other}"`), other);
});

await test('LA5 the corridor outlines are not kept with the result', () => {
  assert.equal(result.features, undefined);
  assert.ok(result.corridorPieces >= result.summary.branches);
  assert.ok(JSON.stringify(result).length < 20_000, `${JSON.stringify(result).length} bytes`);
  assert.equal(landscapeResult(null), null);
  assert.deepEqual(landscapeResult({ status: 'incomplete', reasons: ['x'] }), { status: 'incomplete', reasons: ['x'], corridorPieces: 0 });
});
