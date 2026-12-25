// How a woodlot off the plan ties back in. Invariants TI1 to TI5 in lib/node-tie.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { nodeTieIn } from '@viridis/dfm-core';
import { TIE_LIMITS, TIE_NO_ROADS, tieInput, tieResult, tieForViewer } from '../lib/node-tie.mjs';
import { SPINE_ANALYSES, spineResultForViewer } from '../lib/woodland-spine.mjs';
import { runSpineAnalysis, WOODLAND_JOBS } from '../lib/woodland-spine-run.mjs';
import { vermontWatershed, VERMONT_AT } from './vermont-fixture.mjs';

const read = (name) => readFileSync(new URL(name, import.meta.url), 'utf8');
const at = (x, y) => [Math.round((VERMONT_AT[0] + x) * 1e5) / 1e5, Math.round((VERMONT_AT[1] + y) * 1e5) / 1e5];
const lot = (id, x0, y0, x1, y1, more = {}) => ({ type: 'Feature', properties: { dfm_id: id, consent: 'covered', owner: 'someone', notes: 'private', ...more }, geometry: { type: 'Polygon', coordinates: [[at(x0, y0), at(x1, y0), at(x1, y1), at(x0, y1), at(x0, y0)]] } });
const v = vermontWatershed();
// Three woodlots on the fixture's ground (offsets in degrees from its corner):
//   `on` lies across stream w2, so the plan already reaches it;
//   `near` lies about 190 m north of `on`, off every corridor;
//   `beyond` lies north of `near`, nearer to it than to any stream: a stepping stone's neighbour.
const on = lot('woodlot-on', 0.005, 0.0055, 0.007, 0.0075);
const near = lot('woodlot-near', 0.004, 0.0092, 0.0055, 0.0102);
const beyond = lot('woodlot-beyond', 0.004, 0.0108, 0.0055, 0.0116);
const input = (more = {}) => ({ ...v.layers, treatments: [], parcels: [on, near, beyond], params: v.params, ...more });
const road = { type: 'Feature', properties: { dfm_id: 'road-1', barrier: 'crossing' }, geometry: { type: 'LineString', coordinates: [at(0.001, 0.0085), at(0.009, 0.0085)] } };

await test('TI1 the nodes are the woodlots as outlines and ids, and the reading is the engine’s', () => {
  assert.ok(SPINE_ANALYSES.includes('tiein') && WOODLAND_JOBS.includes('tiein'));
  const given = tieInput(input());
  assert.deepEqual(given.nodes.map((n) => n.properties), [{ dfm_id: 'woodlot-on' }, { dfm_id: 'woodlot-near' }, { dfm_id: 'woodlot-beyond' }]);
  assert.ok(!/someone|private|covered/.test(JSON.stringify(given)), 'consent, owner and notes do not reach the engine');
  assert.equal('barriers' in given, false);
  const r = runSpineAnalysis('tiein', input());
  assert.equal(r.status, 'ok', r.reasons?.join(' '));
  const direct = nodeTieIn(given, { maxLinkM: TIE_LIMITS.maxLinkM });
  assert.deepEqual(r, tieResult(direct, input()));
  const row = (id) => r.woodlots.find((w) => w.id === id);
  // By hand: `on` is crossed by w2. `near` is off the plan, 0.0017 degrees (189 m) north of `on`
  // and farther from any stream, so it ties to `on`, which the plan already reaches. `beyond`
  // is 0.0006 degrees (67 m) north of `near`, so it ties to `near`: stepping stones.
  assert.equal(row('woodlot-on').state, 'joined');
  assert.equal(row('woodlot-on').tie, null);
  assert.equal(row('woodlot-near').state, 'tied');
  assert.deepEqual([row('woodlot-near').tie.toKind, row('woodlot-near').tie.to], ['node', 'woodlot-on']);
  assert.ok(Math.abs(row('woodlot-near').tie.lengthM - 189) <= 2, `${row('woodlot-near').tie.lengthM}`);
  assert.deepEqual([row('woodlot-beyond').state, row('woodlot-beyond').tie.toKind, row('woodlot-beyond').tie.to], ['tied', 'node', 'woodlot-near']);
  assert.ok(Math.abs(row('woodlot-beyond').tie.lengthM - 67) <= 2, `${row('woodlot-beyond').tie.lengthM}`);
  assert.deepEqual({ woodlots: r.summary.woodlots, reached: r.summary.reached, tied: r.summary.tied, out: r.summary.outOfReach }, { woodlots: 3, reached: 1, tied: 2, out: 0 });
  assert.ok(r.summary.planShareWithLinks >= r.summary.planShareBefore);
  // TI5: a link is kept as two ends, a length and nothing else of the engine's feature
  assert.equal(row('woodlot-near').tie.line.length, 2);
  assert.ok(!/"properties"|"geometry"|width_source/.test(JSON.stringify(r)));
  assert.match(r.limitations.join(' '), /The aim is that species and forest genetics can move between kept ground\. What is measured here is structure/);
});

await test('TI2 with stored roads a link says what it crosses, and without them the result says roads were not read', () => {
  const plain = runSpineAnalysis('tiein', input());
  assert.equal(plain.roadsRead, false);
  assert.ok(plain.warnings.includes(TIE_NO_ROADS));
  assert.equal('roads' in plain.woodlots.find((w) => w.id === 'woodlot-near').tie, false);
  // A road between `near` and `on` to its south, marked a state highway.
  const r = runSpineAnalysis('tiein', input({ roads: { barriers: [road], highways: ['road-1'] } }));
  assert.equal(r.status, 'ok', r.reasons?.join(' '));
  assert.equal(r.roadsRead, true);
  assert.ok(!r.warnings.includes(TIE_NO_ROADS));
  const tie = r.woodlots.find((w) => w.id === 'woodlot-near').tie;
  assert.equal(typeof tie.roads, 'number');
  assert.equal(tie.highway, tie.roads > 0);
  assert.equal(typeof r.summary.linksCrossingARoad, 'number');
  // every link that crosses the road is counted, and none is hidden
  const links = r.woodlots.flatMap((w) => [w.tie, w.secondWay]).filter((l) => l && l.line);
  assert.equal(links.filter((l) => l.roads > 0).length, r.summary.linksCrossingARoad);
});

await test('TI3 a member sees the totals and their own woodlots; another member’s woodlot is not named', () => {
  const r = runSpineAnalysis('tiein', input());
  assert.deepEqual(spineResultForViewer('tiein', r, { steward: true, ownParcelIds: [] }), r);
  const mine = spineResultForViewer('tiein', r, { steward: false, ownParcelIds: ['woodlot-beyond'], parcelIds: ['woodlot-on', 'woodlot-near', 'woodlot-beyond'] });
  assert.deepEqual(mine.summary, r.summary);
  assert.deepEqual(mine.woodlots.map((w) => w.id), ['woodlot-beyond']);
  assert.equal(mine.woodlots[0].tie.to, 'another woodlot');
  assert.equal(mine.woodlotsForStewards, true);
  assert.ok(!/woodlot-near|woodlot-on/.test(JSON.stringify(mine)), 'no other woodlot’s id is anywhere in a member’s result');
  // a member whose own woodlots are both ends sees the name
  const both = tieForViewer(r, { steward: false, ownParcelIds: ['woodlot-beyond', 'woodlot-near'] });
  assert.equal(both.woodlots.find((w) => w.id === 'woodlot-beyond').tie.to, 'woodlot-near');
  // a member with no woodlot sees the totals and no row
  assert.deepEqual(tieForViewer(r, { steward: false, ownParcelIds: [] }).woodlots, []);
});

await test('TI4 it changes nothing, takes no treatment plan, and the server gives it roads only', () => {
  assert.equal(tieResult({ status: 'incomplete', reasons: ['x'] }).status, 'incomplete');
  assert.equal(runSpineAnalysis('tiein', input({ parcels: [] })).status, 'incomplete', 'with no woodlot there is nothing to tie');
  const server = read('../server/woodland-analysis.mjs');
  assert.match(server, /if \(data\.planId != null && kind === 'tiein'\)/);
  const block = server.slice(server.indexOf("if (kind === 'tiein' || kind === 'backups') {"), server.indexOf('const key = await inputKey'));
  assert.match(block, /const \{ barriers, highways \} = forestInputFor\(forest\);/);
  assert.ok(!/cores|landscape/.test(block), 'the blocks are not given to the tie-in');
  assert.match(read('../mcp/server.mjs'), /'joins', 'tiein', 'backups', 'connected'\]/);
});
