// Ground a member will keep. Invariants KG1 to KG5 in lib/kept-ground.mjs, TI6 in lib/node-tie.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { KEPT_LIMITS, KEPT_NOTE, cleanKeptGround, keptRecord, keptForTieIn, keptWords } from '../lib/kept-ground.mjs';
import { tieInput } from '../lib/node-tie.mjs';
import { WOODLAND_OPS } from '../lib/woodland.mjs';
import { spineAnalysisInput } from '../lib/woodland-spine.mjs';
import { runSpineAnalysis } from '../lib/woodland-spine-run.mjs';
import { memberView } from '../lib/network.mjs';
import { eraseWorkspaceState } from '../self-hosted/erasure.mjs';
import { NOW, spineCoop, reviewWatershedLayers, member, owner } from './woodland-spine-fixture.mjs';

const read = (name) => readFileSync(new URL(name, import.meta.url), 'utf8');
// Woodlot 4 (the member's) spans about 0.0178..0.0252 east and 0.0088..0.0178 north.
const patch = (x0 = 0.02, y0 = 0.012, x1 = 0.022, y1 = 0.014) => ({ type: 'Polygon', coordinates: [[[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]] });
const coop = () => { const f = spineCoop(); reviewWatershedLayers(f); return f; };

await test('KG1, KG2 only the woodlot’s own member marks kept ground, inside the woodlot, one a woodlot', () => {
  assert.ok(WOODLAND_OPS.includes('set_kept_ground'));
  const f = coop();
  assert.throws(() => f.run('set_kept_ground', { parcelId: 'woodlot-4', geometry: patch() }, owner), /Only the member who recorded a woodlot/);
  f.run('set_kept_ground', { parcelId: 'woodlot-4', geometry: patch() }, member);
  const held = keptRecord(f.s, 'woodlot-4');
  assert.deepEqual(Object.keys(held), ['id', 'parcelId', 'ring', 'areaM2', 'at']);
  // about 222 m by 221 m at the equator: 4.9 ha
  assert.ok(Math.abs(held.areaM2 - 49_300) < 1500, `${held.areaM2}`);
  assert.match(keptWords(held), /^4\.9\d ha is marked as ground you will keep/);
  // redrawn: still one record
  f.run('set_kept_ground', { parcelId: 'woodlot-4', geometry: patch(0.021, 0.012, 0.023, 0.014) }, member);
  assert.equal(f.s.keptGround.length, 1);
  // outside the woodlot, or mostly outside, is refused; so is a sliver, a hole and a crossing outline
  assert.throws(() => f.run('set_kept_ground', { parcelId: 'woodlot-4', geometry: patch(0.03, 0.012, 0.032, 0.014) }, member), /inside your woodlot’s boundary/);
  assert.throws(() => f.run('set_kept_ground', { parcelId: 'woodlot-4', geometry: patch(0.024, 0.012, 0.027, 0.014) }, member), /inside your woodlot’s boundary/);
  assert.throws(() => f.run('set_kept_ground', { parcelId: 'woodlot-4', geometry: patch(0.02, 0.012, 0.02002, 0.01202) }, member), /at least 100 square metres/);
  assert.throws(() => f.run('set_kept_ground', { parcelId: 'woodlot-4', geometry: { type: 'Polygon', coordinates: [patch().coordinates[0], patch().coordinates[0]] } }, member), /without holes/);
  assert.throws(() => f.run('set_kept_ground', { parcelId: 'woodlot-4', geometry: { type: 'Polygon', coordinates: [[[0.02, 0.012], [0.022, 0.014], [0.022, 0.012], [0.02, 0.014], [0.02, 0.012]]] } }, member), /must not cross or touch/);
  assert.throws(() => f.run('set_kept_ground', { parcelId: 'nothing', geometry: patch() }, member), /Woodlot not found/);
  // the server keeps numbers only
  const dirty = { ...patch(), owner: 'x', properties: { note: 'y' } };
  assert.deepEqual(Object.keys(cleanKeptGround(dirty, f.s.parcels.find((p) => p.id === 'woodlot-4').boundaries.at(-1).geometry)), ['ring', 'areaM2']);
  assert.equal(KEPT_LIMITS.corners, 200);
  // removed by the member, not by a steward
  assert.throws(() => f.run('set_kept_ground', { parcelId: 'woodlot-4', geometry: null }, owner), /Only the member/);
  f.run('set_kept_ground', { parcelId: 'woodlot-4', geometry: null }, member);
  assert.equal(f.s.keptGround, undefined);
  assert.throws(() => f.run('set_kept_ground', { parcelId: 'woodlot-4', geometry: null }, member), /No ground is marked/);
});

await test('KG3, KG4, TI6 it changes no analysis but the tie-in, where the patch is the node', () => {
  const f = coop();
  const before = JSON.stringify(spineAnalysisInput(f.s, f.project, { now: NOW }));
  f.run('set_kept_ground', { parcelId: 'woodlot-4', geometry: patch() }, member);
  assert.equal(JSON.stringify(spineAnalysisInput(f.s, f.project, { now: NOW })), before, 'no analysis input changes');
  assert.match(KEPT_NOTE, /protects nothing by itself and changes no corridor check, plan or share/);
  const { input } = spineAnalysisInput(f.s, f.project, { now: NOW });
  const kept = keptForTieIn(f.s, input.parcels.map((p) => p.properties.dfm_id));
  assert.deepEqual(Object.keys(kept), ['woodlot-4']);
  const given = tieInput({ ...input, kept });
  const node = given.nodes.find((n) => n.properties.dfm_id === 'woodlot-4');
  assert.deepEqual(node.geometry.coordinates[0], keptRecord(f.s, 'woodlot-4').ring);
  assert.deepEqual(tieInput(input).nodes.find((n) => n.properties.dfm_id === 'woodlot-4').geometry, input.parcels.find((p) => p.properties.dfm_id === 'woodlot-4').geometry);
  const plain = runSpineAnalysis('tiein', input), marked = runSpineAnalysis('tiein', { ...input, kept });
  assert.equal(marked.status, 'ok', marked.reasons?.join(' '));
  const row = (r) => r.woodlots.find((w) => w.id === 'woodlot-4');
  assert.equal(row(plain).node, 'woodlot');
  assert.equal(row(marked).node, 'kept ground');
  assert.ok(row(marked).areaHa < row(plain).areaHa, 'the node is the patch, smaller than the woodlot');
  assert.ok(row(marked).nearestM >= row(plain).nearestM);
  // every other woodlot's node is its whole outline, as before
  assert.ok(marked.woodlots.filter((w) => w.id !== 'woodlot-4').every((w) => w.node === 'woodlot'));
  const server = read('../server/woodland-analysis.mjs');
  assert.equal(server.match(/keptForTieIn\(/g).length, 1);
  assert.ok(server.indexOf("if (kind === 'tiein') {\n      const kept") > 0);
});

await test('KG5 kept ground goes with the woodlot: on withdrawal and on account erasure', () => {
  const f = coop();
  f.run('set_kept_ground', { parcelId: 'woodlot-4', geometry: patch() }, member);
  // seen by its member and by stewards, as the woodlot is
  assert.equal(memberView(f.s, member.id).state.keptGround.length, 1);
  assert.equal(memberView(f.s, owner.id).state.keptGround.length, 1);
  // another member, who recorded no woodlot, does not see it
  assert.equal(memberView(f.s, 'reviewer').state.keptGround?.length ?? 0, memberView(f.s, 'reviewer').state.parcels.some((p) => p.id === 'woodlot-4') ? 1 : 0);
  f.run('set_kept_ground', { parcelId: 'woodlot-4', geometry: null }, member);
  assert.equal(memberView(f.s, member.id).state.keptGround, undefined);
  f.run('set_kept_ground', { parcelId: 'woodlot-4', geometry: patch() }, member);
  f.run('withdraw_parcel', { parcelId: 'woodlot-4', reason: 'Sold' }, member);
  assert.equal(f.s.keptGround, undefined);
  assert.throws(() => f.run('set_kept_ground', { parcelId: 'woodlot-4', geometry: patch() }, member), /withdrawn/);
  const g = coop();
  g.run('set_kept_ground', { parcelId: 'woodlot-4', geometry: patch() }, member);
  g.s.nodeChanges = [{ id: 'c', projectId: g.project, parcelId: 'woodlot-4', branch: 'x', at: NOW }, { id: 'd', projectId: g.project, parcelId: 'woodlot-1', branch: 'x', at: NOW }];
  const erased = eraseWorkspaceState(g.s, member.id, NOW);
  const after = erased.state ?? erased;
  assert.equal(after.keptGround, undefined);
  assert.deepEqual((after.nodeChanges ?? []).map((c) => c.parcelId), ['woodlot-1']);
});
