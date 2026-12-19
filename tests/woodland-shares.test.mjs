// What the spine asks of each woodlot (dfm-core 0.4.0 parcelShares), as the "shares" spine
// analysis. Invariants SH1 to SH3 in lib/woodland-spine.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parcelShares } from '@viridis/dfm-core';
import {
  SPINE_ANALYSES,
  RETAINED_SHARE_BAND,
  RETAINED_SHARE_BAND_SOURCE,
  sharesInput,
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

await test('SH1 the band is the method’s 20 to 30 percent, named with its source in every result', () => {
  assert.ok(SPINE_ANALYSES.includes('shares') && WOODLAND_JOBS.includes('shares'));
  assert.deepEqual([...RETAINED_SHARE_BAND], [0.2, 0.3]);
  assert.match(RETAINED_SHARE_BAND_SOURCE, /DFM_DEFINITION\.md/);
  const f = coop();
  const { input } = spineAnalysisInput(f.s, f.project, { now: NOW });
  const r = runSpineAnalysis('shares', input);
  assert.equal(r.status, 'ok');
  assert.deepEqual(r.parameters, {
    retainedShareBand: [0.2, 0.3],
    retainedShareBandSource: RETAINED_SHARE_BAND_SOURCE,
  });
  // The engine's own answer for the same input: nothing is computed here.
  assert.deepEqual(r, parcelShares(sharesInput(input)));
  // The analysis input itself is not changed.
  assert.equal(input.params.retainedShareBand, undefined);
});

await test('SH2 a share is ground kept over the woodlot’s area, with a total; no plan applies', async () => {
  const f = coop();
  const { input } = spineAnalysisInput(f.s, f.project, { now: NOW });
  const r = runSpineAnalysis('shares', input);
  assert.equal(r.parcels.length, input.parcels.length);
  for (const p of r.parcels) {
    assert.ok(p.areaM2 > 0 && p.keptM2 >= 0 && p.keptM2 <= p.areaM2);
    assert.ok(Math.abs(p.share - p.keptM2 / p.areaM2) < 1e-12);
    assert.equal(p.workingM2, p.areaM2 - p.keptM2);
    assert.ok(['below', 'within', 'above'].includes(p.band));
    assert.equal(p.band, p.share < 0.2 ? 'below' : p.share > 0.3 ? 'above' : 'within');
  }
  assert.ok(r.total.share > 0 && r.total.share < 1);
  assert.ok(r.total.keptM2 <= r.parcels.reduce((t, p) => t + p.keptM2, 0) + r.parcels.length);
  // The spine follows the streams: the ask is not even across woodlots.
  const shares = r.parcels.map((p) => p.share);
  assert.ok(Math.max(...shares) - Math.min(...shares) > 0.05);
  assert.match(r.limitations.join(' '), /ground, not value/);
  // Treatment units never enter: a plan's units give the same shares, and a plan is refused.
  const withUnits = { ...input, treatments: [{ type: 'Feature', geometry: input.parcels[0].geometry, properties: { dfm_id: 'u1', intensity: 'clearcut' } }] };
  assert.deepEqual(runSpineAnalysis('shares', withUnits).parcels, r.parcels);
  clearAnalysisCache();
  await assert.rejects(
    woodlandAnalysis(f.s, f.s.members[0].userId, { projectId: f.project, kind: 'shares', planId: 'p' }, { enabled: true, runner: { run: async (k, i) => runSpineAnalysis(k, i) }, now: NOW }),
    /no treatment plan applies/,
  );
});

await test('SH3 a member sees the co-op total and their own woodlots; a steward sees every woodlot', async () => {
  const f = coop();
  const { input } = spineAnalysisInput(f.s, f.project, { now: NOW });
  const r = runSpineAnalysis('shares', input);
  const ids = input.parcels.map((p) => p.properties.dfm_id);
  assert.equal(spineResultForViewer('shares', r, { steward: true }), r);
  const seen = spineResultForViewer('shares', r, { steward: false, ownParcelIds: [ids[0]], parcelIds: ids });
  assert.deepEqual(seen.parcels.map((p) => p.parcel), [ids[0]]);
  assert.equal(seen.parcelsForStewards, true);
  assert.deepEqual(seen.total, r.total);
  // Nothing about another woodlot is left anywhere in what the member receives.
  const text = JSON.stringify(seen);
  for (const other of ids.slice(1)) assert.ok(!text.includes(`"${other}"`), other);
  const none = spineResultForViewer('shares', r, { steward: false, ownParcelIds: [], parcelIds: ids });
  assert.deepEqual(none.parcels, []);
  // Through the server, a member who recorded no woodlot gets the total alone.
  clearAnalysisCache();
  const answer = await woodlandAnalysis(f.s, member.id, { projectId: f.project, kind: 'shares' }, { enabled: true, runner: { run: async (k, i) => runSpineAnalysis(k, i) }, now: NOW });
  assert.equal(answer.viewer, 'member');
  assert.equal(answer.result.total.share, r.total.share);
  assert.ok(answer.result.parcels.every((p) => (f.s.parcels ?? []).find((x) => x.id === p.parcel)?.createdBy === member.id));
});
