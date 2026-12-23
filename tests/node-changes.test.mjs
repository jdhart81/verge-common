// An owner's changes to their own node of the landscape plan. Invariants ND1 to ND6 in lib/node-changes.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { landscapePlan } from '@viridis/dfm-core';
import { NODE_LIMITS, nodeChanges, changesForPlan, splitChanges } from '../lib/node-changes.mjs';
import { WOODLAND_OPS } from '../lib/woodland.mjs';
import { corridorBytes } from '../lib/workspace-capacity.mjs';
import { spineAnalysisInput, landscapeInput } from '../lib/woodland-spine.mjs';
import { runSpineAnalysis } from '../lib/woodland-spine-run.mjs';
import { woodlandAnalysis, clearAnalysisCache } from '../server/woodland-analysis.mjs';
import { NOW, spineCoop, reviewWatershedLayers, member, reviewer, outsider } from './woodland-spine-fixture.mjs';

const read = (name) => readFileSync(new URL(name, import.meta.url), 'utf8');
const coop = () => { const f = spineCoop(); reviewWatershedLayers(f); return f; };
const options = { enabled: true, runner: { run: async (k, i) => runSpineAnalysis(k, i) }, now: NOW };
const plan = async (f, user) => { clearAnalysisCache(); return woodlandAnalysis(f.s, user.id ?? user, { projectId: f.project, kind: 'landscape' }, options); };
const stewardId = (f) => f.s.members[0].userId;

// What the plan asks of the member's woodlot 4 before anyone changes anything.
const base = coop();
const before = await plan(base, stewardId(base));
const row4 = before.result.parcels.find((p) => p.id === 'woodlot-4');
const BRANCH = row4.branches[0];

await test('the fixture: the member’s woodlot 4 carries branches of the plan', () => {
  assert.equal(before.result.status, 'ok');
  assert.ok(row4.branches.length >= 1 && row4.planHa > 0);
  assert.deepEqual(row4.changes, []);
  assert.equal(before.result.changes, undefined);
  assert.equal(before.result.summary.removedHa, 0);
  assert.ok(WOODLAND_OPS.includes('set_node_change'));
});

await test('ND1 only the member who recorded a woodlot changes the plan on it; a steward cannot do it for them', () => {
  const f = coop();
  assert.throws(() => f.run('set_node_change', { parcelId: 'woodlot-4', branch: BRANCH, off: true }), /Only the member who recorded a woodlot can change the plan on it/);
  assert.throws(() => f.run('set_node_change', { parcelId: 'woodlot-4', branch: BRANCH, off: true }, reviewer), /Only the member who recorded/);
  assert.throws(() => f.run('set_node_change', { parcelId: 'woodlot-4', branch: BRANCH, off: true }, outsider), /member|recorded/i);
  assert.equal(f.s.nodeChanges, undefined);
  f.run('set_node_change', { parcelId: 'woodlot-4', branch: BRANCH, off: true }, member);
  assert.equal(nodeChanges(f.s, f.project).length, 1);
  // Nor can a steward put it back for them.
  assert.throws(() => f.run('set_node_change', { parcelId: 'woodlot-4', branch: BRANCH, off: false }), /Only the member who recorded/);
  assert.equal(nodeChanges(f.s, f.project).length, 1);
  // A steward decides about the woodlots the steward recorded.
  const row1 = before.result.parcels.find((p) => p.id === 'woodlot-1');
  if (row1.branches.length) f.run('set_node_change', { parcelId: 'woodlot-1', branch: row1.branches[0], off: true });
});

await test('ND2 a change names a reviewed woodlot and a line of the reviewed layers; back on removes the record', () => {
  const f = coop();
  const set = (payload, who = member) => f.run('set_node_change', payload, who);
  assert.throws(() => set({ parcelId: 'nowhere', branch: BRANCH, off: true }), /Woodlot not found/);
  assert.throws(() => set({ parcelId: 'woodlot-4', branch: 'not-a-line', off: true }), /not a line of this project’s reviewed layers/);
  assert.throws(() => set({ parcelId: 'woodlot-4', branch: BRANCH }), /Say whether the branch is off or on/);
  assert.throws(() => set({ parcelId: 'woodlot-4', branch: BRANCH, off: false }), /not switched off on this woodlot/);
  set({ parcelId: 'woodlot-4', branch: BRANCH, off: true });
  assert.throws(() => set({ parcelId: 'woodlot-4', branch: BRANCH, off: true }), /already switched off/);
  set({ parcelId: 'woodlot-4', branch: BRANCH, off: false });
  assert.equal(f.s.nodeChanges, undefined);
  // Not before the layers are reviewed.
  const bare = spineCoop();
  assert.throws(() => bare.run('set_node_change', { parcelId: 'woodlot-4', branch: BRANCH, off: true }, member), /review the woodland layers first/);
  // The limit.
  f.s.nodeChanges = Array.from({ length: NODE_LIMITS.perProject }, (_, i) => ({ id: `x${i}`, projectId: f.project, parcelId: 'woodlot-5', branch: `b${i}`, at: NOW }));
  assert.throws(() => set({ parcelId: 'woodlot-4', branch: BRANCH, off: true }), /reached 200 owners’ changes/);
});

await test('ND3 a change alters no reviewed layer, corridor check or treatment plan', () => {
  const f = coop();
  const layers = JSON.stringify(f.s.woodlandLayers), plans = JSON.stringify(f.s.treatmentPlans ?? []), parcels = JSON.stringify(f.s.parcels);
  const input = JSON.stringify(spineAnalysisInput(f.s, f.project, { now: NOW }));
  f.run('set_node_change', { parcelId: 'woodlot-4', branch: BRANCH, off: true }, member);
  assert.equal(JSON.stringify(f.s.woodlandLayers), layers);
  assert.equal(JSON.stringify(f.s.treatmentPlans ?? []), plans);
  assert.equal(JSON.stringify(f.s.parcels), parcels);
  // Every other analysis gets the same input as before.
  assert.equal(JSON.stringify(spineAnalysisInput(f.s, f.project, { now: NOW })), input);
  // Only the landscape job reads the changes, and the checks' own inputs never do.
  const server = read('../server/woodland-analysis.mjs');
  assert.equal(server.match(/changesForPlan\(/g).length, 1);
  assert.ok(server.indexOf("if (kind === 'landscape') {") < server.indexOf('changesForPlan(') && server.indexOf('changesForPlan(') > 0);
  for (const file of ['../lib/woodland-input.mjs', '../lib/woodland-no-cut.mjs', '../lib/woodland-progress.mjs', '../lib/woodland-recreation.mjs'])
    assert.ok(!/nodeChanges|node-changes/.test(read(file)), file);
  assert.match(read('../components/woodland-spine-panel.tsx'), /It does not change the reviewed corridor\s+layers or any harvest check/);
});

await test('ND4 the plan applies the changes that still apply; a stale one is set aside and never fails the plan', async () => {
  const f = coop();
  f.run('set_node_change', { parcelId: 'woodlot-4', branch: BRANCH, off: true }, member);
  const after = await plan(f, stewardId(f));
  assert.equal(after.result.status, 'ok', after.result.reasons?.join(' '));
  assert.deepEqual(after.result.changes, { applied: 1, setAside: [] });
  // The engine's own answer for the same change.
  const { input } = spineAnalysisInput(f.s, f.project, { now: NOW });
  const direct = landscapePlan(landscapeInput(input), { changes: [{ parcel: 'woodlot-4', branch: BRANCH }] });
  assert.deepEqual(after.result.summary, direct.summary);
  assert.deepEqual(after.result.parcels, direct.parcels);
  // A change whose branch does not cross the woodlot (the layers moved on) is set aside.
  const elsewhere = before.result.branches.map((b) => b.id).find((id) => !row4.branches.includes(id));
  f.s.nodeChanges.push({ id: 'stale', projectId: f.project, parcelId: 'woodlot-4', branch: elsewhere, at: NOW });
  f.s.nodeChanges.push({ id: 'gone', projectId: f.project, parcelId: 'woodlot-4', branch: 'a-line-since-removed', at: NOW });
  f.s.nodeChanges.push({ id: 'lost', projectId: f.project, parcelId: 'a-woodlot-since-removed', branch: BRANCH, at: NOW });
  const mixed = await plan(f, stewardId(f));
  assert.equal(mixed.result.status, 'ok', mixed.result.reasons?.join(' '));
  assert.equal(mixed.result.changes.applied, 1);
  assert.deepEqual(mixed.result.changes.setAside, [{ parcel: 'woodlot-4', branch: elsewhere }, { parcel: 'woodlot-4', branch: 'a-line-since-removed' }]);
  assert.deepEqual(mixed.result.summary, after.result.summary);
  // A change on a woodlot the project no longer has never reaches the engine.
  assert.deepEqual(changesForPlan(f.s, f.project, ['woodlot-4']).map((c) => c.branch), [BRANCH, elsewhere, 'a-line-since-removed']);
  assert.deepEqual(splitChanges([{ parcel: 'a', branch: 'x' }, { parcel: 'a', branch: 'y' }, { parcel: 'b', branch: 'x' }], new Map([['a', new Set(['x'])]])), { applied: [{ parcel: 'a', branch: 'x' }], setAside: [{ parcel: 'a', branch: 'y' }, { parcel: 'b', branch: 'x' }] });
});

await test('ND5 the cost is the engine’s: removed on the woodlot, cut off upstream, the joined share after; totals for all, rows as LA4', async () => {
  const f = coop();
  f.run('set_node_change', { parcelId: 'woodlot-4', branch: BRANCH, off: true }, member);
  const st = await plan(f, stewardId(f));
  const s = st.result.summary, b = before.result.summary;
  assert.equal(s.planHa, b.planHa);
  assert.equal(s.planShare, b.planShare);
  assert.ok(s.removedHa > 0);
  assert.ok(s.joinedHa < b.joinedHa && s.joinedShare < b.joinedShare);
  // Everything in the plan is joined, cut off or removed.
  assert.ok(Math.abs(s.joinedHa + s.cutOffHa + s.removedHa - s.planHa) < 0.01, JSON.stringify(s));
  const mine = st.result.parcels.find((p) => p.id === 'woodlot-4');
  assert.deepEqual(mine.changes, [BRANCH]);
  assert.equal(mine.planHa, row4.planHa);
  assert.ok(mine.corridorHa < mine.planHa);
  assert.ok(Math.abs(mine.planHa - mine.corridorHa - s.removedHa) < 0.01);
  assert.equal(mine.cuts.ha, s.cutOffHa);
  assert.equal(st.result.branches.filter((x) => x.state === 'cut-off').length, mine.cuts.branches);
  // Another woodlot's account of the plan is unchanged by this owner's change.
  for (const p of st.result.parcels.filter((x) => x.id !== 'woodlot-4')) assert.equal(p.planHa, before.result.parcels.find((x) => x.id === p.id).planHa);
  assert.deepEqual(st.ownParcelIds.sort(), ['woodlot-1', 'woodlot-2', 'woodlot-3', 'woodlot-6', 'woodlot-7', 'woodlot-8', 'woodlot-9']);
  // The member sees the same totals, their own rows, and their own ids.
  const me = await plan(f, member);
  assert.deepEqual(me.result.summary, st.result.summary);
  assert.deepEqual(me.result.changes, { applied: 1, setAside: [] });
  assert.deepEqual(me.result.parcels.map((p) => p.id), ['woodlot-4', 'woodlot-5']);
  assert.deepEqual(me.ownParcelIds.sort(), ['woodlot-4', 'woodlot-5']);
  // A stale change on a steward's woodlot is not named to the member.
  f.s.nodeChanges.push({ id: 'stale', projectId: f.project, parcelId: 'woodlot-1', branch: 'a-line-since-removed', at: NOW });
  assert.deepEqual((await plan(f, member)).result.changes.setAside, []);
  assert.equal((await plan(f, stewardId(f))).result.changes.setAside.length, 1);
  // Put back: the plan is whole again.
  f.s.nodeChanges.pop();
  f.run('set_node_change', { parcelId: 'woodlot-4', branch: BRANCH, off: false }, member);
  const again = await plan(f, stewardId(f));
  assert.deepEqual(again.result.summary, before.result.summary);
  assert.equal(again.result.changes, undefined);
});

await test('ND6 the record holds the woodlot, the branch and the time; no member’s id is stored again', () => {
  const f = coop();
  const bytes = corridorBytes(f.s);
  f.run('set_node_change', { parcelId: 'woodlot-4', branch: BRANCH, off: true }, member);
  const record = f.s.nodeChanges[0];
  assert.deepEqual(Object.keys(record).sort(), ['at', 'branch', 'id', 'parcelId', 'projectId']);
  assert.ok(!JSON.stringify(record).includes(member.id));
  assert.ok(corridorBytes(f.s) > bytes, 'counted against the corridor budget');
});

await test('ND4 every branch on every woodlot can be left off: the plan is still worked out (engine 0.4.15)', () => {
  // Engine 0.4.6 to 0.4.14 failed the whole plan when a change cut nothing off upstream, such
  // as a headwater branch. Which branch a member meets first is not fixed, so every one is tried.
  const f = spineCoop();
  reviewWatershedLayers(f);
  const { input } = spineAnalysisInput(f.s, f.project, { now: NOW });
  const plain = runSpineAnalysis('landscape', input);
  assert.equal(plain.status, 'ok', plain.reasons?.join(' '));
  let tried = 0, cutNothing = 0;
  for (const row of plain.parcels) for (const branch of row.branches) {
    const r = runSpineAnalysis('landscape', { ...input, nodeChanges: [{ parcel: row.id, branch }] });
    assert.equal(r.status, 'ok', `${row.id} ${branch}: ${r.reasons?.join(' ')}`);
    assert.ok(r.summary.removedHa >= 0 && r.summary.joinedHa <= plain.summary.planHa);
    tried++;
    if (r.summary.cutOffHa === 0) cutNothing++;
  }
  assert.ok(tried >= 8, `${tried} changes tried`);
  assert.ok(cutNothing >= 1, 'at least one change cuts nothing off, the case that used to fail');
});
