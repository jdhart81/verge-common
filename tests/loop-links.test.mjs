// Second ways round the stream network. Invariants LL1 to LL4 in lib/loop-links.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loopDesign } from '@viridis/dfm-core';
import { BACKUP_LIMITS, BACKUP_NO_ROADS, backupDesign, backupInput, backupResult } from '../lib/loop-links.mjs';
import { SPINE_ANALYSES, spineResultForViewer } from '../lib/woodland-spine.mjs';
import { runSpineAnalysis, WOODLAND_JOBS } from '../lib/woodland-spine-run.mjs';
import { vermontWatershed, VERMONT_AT } from './vermont-fixture.mjs';

const read = (name) => readFileSync(new URL(name, import.meta.url), 'utf8');
const at = (x, y) => [Math.round((VERMONT_AT[0] + x) * 1e5) / 1e5, Math.round((VERMONT_AT[1] + y) * 1e5) / 1e5];
const v = vermontWatershed();
const input = (more = {}) => ({ ...v.layers, treatments: [], parcels: [], params: v.params, ...more });

await test('LL1, LL3 the reading is the engine’s, kept as ends, lengths and counts', () => {
  assert.ok(SPINE_ANALYSES.includes('backups') && WOODLAND_JOBS.includes('backups'));
  const r = runSpineAnalysis('backups', input());
  assert.equal(r.status, 'ok', r.reasons?.join(' '));
  // the fixture's plan is at 27%, over the middle of the band: the middle adds nothing, so the
  // reading is the engine's at the top of the band
  const middle = loopDesign(backupInput(input()), { targetShare: BACKUP_LIMITS.targetShare });
  assert.equal(middle.chosen.length, 0);
  assert.ok(middle.before.share >= BACKUP_LIMITS.targetShare);
  const direct = loopDesign(backupInput(input()), { targetShare: BACKUP_LIMITS.topShare });
  assert.deepEqual(r, backupResult(direct, input()));
  assert.deepEqual(backupResult(backupDesign(loopDesign, input()), input()), r);
  assert.equal(r.summary.links, 4);
  assert.equal(r.summary.singleWayBefore, 14);
  assert.equal(r.summary.singleWayAfter, 3);
  assert.ok(r.summary.shareAfter <= BACKUP_LIMITS.topShare);
  // a plan under the middle is asked once, for the middle
  let asks = [];
  backupDesign((g, o) => { asks.push(o.targetShare); return { status: 'ok', chosen: [], before: { share: 0.18 } }; }, input());
  assert.deepEqual(asks, [0.25]);
  asks = [];
  backupDesign((g, o) => { asks.push(o.targetShare); return { status: 'ok', chosen: [], before: { share: 0.26 } }; }, input());
  assert.deepEqual(asks, [0.25, 0.3]);
  assert.equal(r.summary.singleWayBefore, direct.before.bridges);
  assert.equal(r.summary.singleWayAfter, direct.after.bridges);
  assert.ok(r.summary.singleWayAfter <= r.summary.singleWayBefore);
  assert.ok(r.summary.exposureHaAfter <= r.summary.exposureHaBefore);
  assert.equal(r.links.length, Math.min(direct.links.length, BACKUP_LIMITS.links));
  for (const l of r.links) {
    assert.deepEqual(Object.keys(l), ['line', 'lengthM', 'purpose', 'linesGivenASecondWay']);
    assert.equal(l.line.length, 2);
  }
  assert.ok(!/"properties"|"geometry"|width_source/.test(JSON.stringify(r)));
  assert.match(r.limitations.join(' '), /straight line on the map/);
  assert.equal(backupResult({ status: 'incomplete', reasons: ['x'] }).status, 'incomplete');
});

await test('LL2 with stored roads each link says what it crosses; without them the result says roads were not read', () => {
  const plain = runSpineAnalysis('backups', input());
  assert.equal(plain.roadsRead, false);
  assert.ok(plain.warnings.includes(BACKUP_NO_ROADS));
  // a road right across the fixture, east to west, marked a state highway
  const road = { type: 'Feature', properties: { dfm_id: 'road-1', barrier: 'crossing' }, geometry: { type: 'LineString', coordinates: [at(-0.002, 0.011), at(0.03, 0.011)] } };
  const r = runSpineAnalysis('backups', input({ roads: { barriers: [road], highways: ['road-1'] } }));
  assert.equal(r.status, 'ok', r.reasons?.join(' '));
  assert.equal(r.roadsRead, true);
  assert.ok(!r.warnings.includes(BACKUP_NO_ROADS));
  for (const l of r.links) { assert.equal(typeof l.roads, 'number'); assert.equal(l.highway, l.roads > 0); }
  assert.equal(r.links.filter((l) => l.roads > 0).length, r.summary.linksCrossingARoad);
});

await test('LL4 every member sees the same, it takes no treatment plan, and the server gives it lines and roads only', () => {
  const r = runSpineAnalysis('backups', input());
  assert.deepEqual(spineResultForViewer('backups', r, { steward: false, ownParcelIds: [], parcelIds: ['woodlot-1'] }), r);
  const server = read('../server/woodland-analysis.mjs');
  assert.match(server, /if \(data\.planId != null && kind === 'backups'\)/);
  assert.match(server, /if \(kind === 'tiein' \|\| kind === 'backups'\) \{/);
  assert.match(read('../mcp/server.mjs'), /'tiein', 'backups', 'connected'\]/);
});
