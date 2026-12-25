// How much of the kept ground works as one piece. Invariants CN1 to CN6 in lib/connected-area.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { connectedArea } from '@viridis/dfm-core';
import { CONNECTED_LIMITS, connectedInput, connectedReading, gapM, pieces } from '../lib/connected-area.mjs';
import { SPINE_ANALYSES, spineResultForViewer } from '../lib/woodland-spine.mjs';
import { runSpineAnalysis, WOODLAND_JOBS } from '../lib/woodland-spine-run.mjs';
import { vermontWatershed } from './vermont-fixture.mjs';

const read = (name) => readFileSync(new URL(name, import.meta.url), 'utf8');
// Squares on the equator, in metres from the origin, so areas and gaps can be worked by hand:
// one degree is 111,194.93 m both ways there (the sphere turf measures on).
const M = 111194.93;
const sq = (id, x, y, side) => ({ type: 'Feature', properties: { dfm_id: id }, geometry: { type: 'Polygon', coordinates: [[[x / M, y / M], [(x + side) / M, y / M], [(x + side) / M, (y + side) / M], [x / M, (y + side) / M], [x / M, y / M]]] } });
const strip = (id, x0, x1, y, w) => ({ type: 'Feature', properties: { dfm_id: id }, geometry: { type: 'Polygon', coordinates: [[[x0 / M, y / M], [x1 / M, y / M], [x1 / M, (y + w) / M], [x0 / M, (y + w) / M], [x0 / M, y / M]]] } });
const near = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol, `${a} is not ${b} within ${tol}`);

await test('CN2 ground that touches or overlaps is one piece, and no hectare is counted twice', () => {
  // two 200 m squares overlapping by half: 4 ha + 4 ha - 2 ha = 6 ha in one piece
  const ps = pieces([sq('a', 0, 0, 200), sq('b', 100, 0, 200)]);
  assert.equal(ps.length, 1); near(ps[0].areaHa, 6, 0.01);
  // two apart stay two, larger first whatever the order given
  const two = pieces([sq('small', 1000, 0, 100), sq('big', 0, 0, 300)]);
  assert.deepEqual(two.map((p) => Math.round(p.areaHa)), [9, 1]);
  assert.deepEqual(pieces([sq('big', 0, 0, 300), sq('small', 1000, 0, 100)]).map((p) => Math.round(p.areaHa)), [9, 1]);
  assert.deepEqual(pieces([]), []);
  // lines and points are not ground
  assert.deepEqual(pieces([{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [[0, 0], [0.01, 0]] } }]), []);
});

await test('CN3 pieces apart are linked by the gap between them, out to the reach', () => {
  // a 300 m square and a 400 m square, 500 m apart edge to edge
  const a = sq('a', 0, 0, 300), b = sq('b', 800, 0, 400);
  const g = connectedInput([a, b]);
  assert.equal(g.input.patches.length, 2); assert.equal(g.beyond, 0);
  near(g.input.links[0].distanceM, 500, 0.5);
  near(gapM(pieces([a])[0].outer, pieces([b])[0].outer), 500, 0.5);
  // 16 ha and 9 ha, p = exp(-2 x 500 / 1000) = exp(-1): sqrt(256 + 81 + 2 x 16 x 9 x 0.3679) = 21.05
  const r = connectedArea(g.input);
  near(r.summary.ecaHa, Math.sqrt(256 + 81 + 288 * Math.exp(-1)), 0.05);
  // past the reach the pair is left unlinked and counted
  const far = connectedInput([a, sq('c', 300 + CONNECTED_LIMITS.reachM + 50, 0, 400)]);
  assert.equal(far.input.links.length, 0); assert.equal(far.beyond, 1);
  near(connectedArea(far.input).summary.ecaHa, Math.sqrt(81 + 256), 0.05);
});

await test('CN1, CN4 the reading is the engine’s: cores alone, then with the corridors', () => {
  // Two 300 m cores (9 ha each) 600 m apart, and a 60 m wide retained corridor between them (3.6 ha).
  const cores = [sq('north', 0, 0, 300), sq('south', 900, 0, 300)], corridor = strip('spine', 300, 900, 120, 60);
  const r = connectedReading(connectedArea, { coreAreas: cores, retained: [corridor] });
  assert.equal(r.status, 'ok'); assert.equal(r.engine, 'dfm-connected-0.1.0');
  const a = r.summary.coresAlone, b = r.summary.withCorridors;
  // alone: sqrt(81 + 81 + 2 x 81 x exp(-1.2)) = 14.52 ha of 18
  assert.equal(a.pieces, 2); near(a.areaHa, 18, 0.02); near(a.connectedHa, Math.sqrt(162 + 162 * Math.exp(-1.2)), 0.05);
  // joined: one piece of 9 + 9 + 3.6 = 21.6 ha, all of it connected
  assert.equal(b.pieces, 1); near(b.areaHa, 21.6, 0.03); near(b.connectedHa, 21.6, 0.03); assert.equal(b.connectedShare, 1);
  // the corridor adds a fifth to the area and half again to what works as one piece
  near(r.summary.change.areaRatio, 1.2, 0.005); near(r.summary.change.connectedRatio, 21.6 / Math.sqrt(162 + 162 * Math.exp(-1.2)), 0.01);
  assert.ok(r.summary.change.connectedRatio > r.summary.change.areaRatio);
  // and it is exactly what the engine gives for the same pieces
  assert.equal(b.connectedHa, connectedArea(connectedInput([...cores, corridor]).input).summary.ecaHa);
  assert.match(r.limitations.join(' '), /does not show that any plant or animal moves/);
  assert.match(r.limitations.join(' '), /nothing here shows that it is protected in law/);
});

await test('what cannot be read is said, and corridors with no core are read on their own', () => {
  assert.match(connectedReading(connectedArea, { coreAreas: [], retained: [] }).reasons[0], /No core area or retained corridor/);
  const r = connectedReading(connectedArea, { retained: [strip('s', 0, 500, 0, 60)] });
  assert.equal(r.status, 'ok'); assert.equal(r.summary.coresAlone, null); assert.equal(r.summary.change, undefined);
  assert.match(r.warnings[0], /read on their own/);
  // an engine that refuses is passed on, not papered over
  assert.equal(connectedReading(() => ({ status: 'incomplete', reasons: ['no'] }), { coreAreas: [sq('a', 0, 0, 100)] }).status, 'incomplete');
});

await test('CN2, CN5 it runs as a spine analysis on the reviewed layers and names no woodlot', () => {
  assert.ok(SPINE_ANALYSES.includes('connected') && WOODLAND_JOBS.includes('connected'));
  const v = vermontWatershed();
  const input = { ...v.layers, treatments: [], parcels: v.parcels, params: v.params };
  const r = runSpineAnalysis('connected', input);
  assert.equal(r.status, 'ok', r.reasons?.join(' '));
  assert.deepEqual(r, connectedReading(connectedArea, input));
  const s = r.summary;
  assert.ok(s.withCorridors.areaHa > s.coresAlone.areaHa);
  assert.ok(s.withCorridors.connectedHa >= s.coresAlone.connectedHa, 'adding corridors never lowers it');
  assert.ok(s.withCorridors.connectedHa <= s.withCorridors.areaHa + 0.01);
  // the woodlots are not in it: the same answer with none, and no id of one anywhere in the result
  assert.deepEqual(runSpineAnalysis('connected', { ...input, parcels: [] }), r);
  const text = JSON.stringify(r);
  for (const p of v.parcels) assert.ok(!text.includes(p.properties.dfm_id));
  // a member who is not a steward sees the same
  assert.deepEqual(spineResultForViewer('connected', r, { steward: false, ownParcelIds: [] }), r);
  // the server reads it without a treatment plan, and the agent tool offers it
  assert.match(read('../server/woodland-analysis.mjs'), /Connected area is read from the reviewed layers; no treatment plan applies\./);
  assert.match(read('../mcp/server.mjs'), /'tiein', 'backups', 'connected'\]/);
});
