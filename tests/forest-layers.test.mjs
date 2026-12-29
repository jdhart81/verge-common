// Forest blocks and roads, and the joins analysis. Invariants FL1 to FL7 and JN1 to JN4 in lib/forest-layers.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { coreJoins } from '@viridis/dfm-core';
import {
  FOREST_SOURCES, FOREST_LIMITS, FOREST_BEFORE, FOREST_NOT_OLD, JOIN_LIMITS, BLOCK_PREFIX,
  forestSource, forestQuery, forestFromAnswers, cleanForestLayers, forestRecord, forestInputFor, forestWords, joinsResult,
} from '../lib/forest-layers.mjs';
import { WOODLAND_OPS } from '../lib/woodland.mjs';
import { corridorBytes } from '../lib/workspace-capacity.mjs';
import { SPINE_ANALYSES, spineResultForViewer } from '../lib/woodland-spine.mjs';
import { runSpineAnalysis, WOODLAND_JOBS } from '../lib/woodland-spine-run.mjs';
import { woodlandAnalysis, clearAnalysisCache } from '../server/woodland-analysis.mjs';
import { DATA_HOSTS } from '../self-hosted/page-policy.mjs';
import { NOW, spineCoop, reviewWatershedLayers, member } from './woodland-spine-fixture.mjs';
import { vermontWatershed, VERMONT_AT } from './vermont-fixture.mjs';

const read = (name) => readFileSync(new URL(name, import.meta.url), 'utf8');
const at = (x, y) => [Math.round((VERMONT_AT[0] + x) * 1e5) / 1e5, Math.round((VERMONT_AT[1] + y) * 1e5) / 1e5];
const rect = (x0, y0, x1, y1) => [at(x0, y0), at(x1, y0), at(x1, y1), at(x0, y1), at(x0, y0)];
const BOX = [-72.8, 44.2, -72.77, 44.23];
// Four blocks around the fixture's streams (offsets in degrees from the fixture's corner):
//   A west of a road along x = 0.0095, B east of it; stream w1 runs from A into B.
//   C south of a road along y = 0.0125; stream w2 runs through it and into no other block
//   (C stops at x = 0.010, clear of the main stem's corridor at x = 0.013).
//   D in the far south-east, which no stream reaches and nothing is near.
// A runs west past the box and must be cut at its edge (FL3).
const A = rect(-0.005, 0.013, 0.009, 0.022), B = rect(0.01, 0.013, 0.017, 0.0225), C = rect(0.002, 0.004, 0.01, 0.012), D = rect(0.0215, 0.0005, 0.0245, 0.003);
const blocks = [{ rings: [A] }, { rings: [B] }, { rings: [C] }, { rings: [D] }];
const roads = [
  { line: [at(0.0095, 0.0122), at(0.0095, 0.0235)], highway: true },
  { line: [at(-0.001, 0.0125), at(0.02, 0.0125)], highway: false },
];
const payload = (more = {}) => ({ box: BOX, blocks, roads, ...more });
const v = vermontWatershed();
const analysisInput = () => ({ ...v.layers, treatments: [], parcels: [], params: v.params });

await test('FL2, FL7 the sources are public maps of forest and roads, asked for by box, in Vermont only', () => {
  const s = FOREST_SOURCES[0];
  assert.equal(forestSource(BOX), s);
  assert.equal(forestSource([0, 0, 0.03, 0.03]), null);
  assert.equal(forestSource([-73.6, 44.2, -73.4, 44.3]), null, 'a box that runs outside the place is outside');
  const q = new URL(forestQuery(s.blocks, BOX, 1000)), r = new URL(forestQuery(s.roads, BOX));
  assert.equal(q.searchParams.get('geometry'), BOX.join(','));
  assert.equal(q.searchParams.get('outFields'), 'OBJECTID');
  assert.equal(q.searchParams.get('resultOffset'), '1000');
  assert.equal(r.searchParams.get('outFields'), 'OBJECTID,AOTCLASS');
  // nothing about a person, a co-op or a woodlot is in a request
  for (const u of [q, r]) assert.deepEqual([...u.searchParams.keys()].sort(), ['f', 'geometry', 'geometryPrecision', 'geometryType', 'inSR', 'orderByFields', 'outFields', 'outSR', 'resultOffset', 'resultRecordCount', 'returnGeometry', 'spatialRel', 'where']);
  assert.ok(q.href.startsWith(s.blocks.host) && r.href.startsWith(s.roads.host));
  // SP4: the screens' hosts are on the page policy's list
  assert.ok(DATA_HOSTS.includes(s.blocks.host) && DATA_HOSTS.includes(s.roads.host));
  assert.match(FOREST_BEFORE, /Nothing is asked for until you press the button/);
  // what the answers become: rings, and lines with a highway flag from the road class
  const got = forestFromAnswers(s,
    [{ features: [{ properties: { OBJECTID: 7, cons_pct: 12 }, geometry: { type: 'MultiPolygon', coordinates: [[A], [B]] } }] }],
    [{ features: [{ properties: { OBJECTID: 1, AOTCLASS: 30 }, geometry: { type: 'LineString', coordinates: roads[0].line } }, { properties: { OBJECTID: 2, AOTCLASS: 3 }, geometry: { type: 'LineString', coordinates: roads[1].line } }] }]);
  assert.deepEqual(got, { blocks: [{ rings: [A] }, { rings: [B] }], roads: [{ line: roads[0].line, highway: true }, { line: roads[1].line, highway: false }] });
});

await test('FL2 to FL4 the server rebuilds the record from numbers, keeps blocks inside the box, and refuses what will not fit', () => {
  const record = cleanForestLayers(payload({ blocks: [...blocks, { rings: [A], owner: 'someone', note: 'x' }] }), NOW);
  assert.deepEqual(Object.keys(record), ['source', 'credits', 'box', 'fetchedAt', 'blocks', 'roads']);
  assert.equal(record.blocks.length, 5);
  for (const b of record.blocks) assert.deepEqual(Object.keys(b), ['rings']);
  assert.deepEqual(record.roads.map((r) => Object.keys(r)), [['line', 'highway'], ['line']]);
  // FL3: A ran west past the box and is cut at its edge; nothing lies outside.
  const xs = record.blocks.flatMap((b) => b.rings.flat().map((p) => p[0]));
  assert.equal(Math.min(...xs), BOX[0]);
  assert.ok(record.blocks.flatMap((b) => b.rings.flat()).every((p) => p[0] >= BOX[0] && p[0] <= BOX[2] && p[1] >= BOX[1] && p[1] <= BOX[3]));
  // a block wholly outside the box is dropped, not stored
  assert.equal(cleanForestLayers(payload({ blocks: [...blocks, { rings: [rect(0.05, 0.05, 0.06, 0.06)] }] }), NOW).blocks.length, 4);
  assert.throws(() => cleanForestLayers(payload({ blocks: [{ rings: [rect(0.05, 0.05, 0.06, 0.06)] }] }), NOW), /No forest block lies inside the box/);
  assert.throws(() => cleanForestLayers(payload({ box: [0, 0, 0.03, 0.03] }), NOW), /Vermont only/);
  assert.throws(() => cleanForestLayers(payload({ box: [-72.8, 44.2, -72.4, 44.23] }), NOW), /too large/);
  assert.throws(() => cleanForestLayers(payload({ blocks: [] }), NOW), /No forest blocks were sent/);
  assert.throws(() => cleanForestLayers(payload({ blocks: [{ rings: [[at(0, 0), at(0.001, 0), at(0.001, 0.001), ['x', 1], at(0, 0)]] }] }), NOW), /not usable/);
  assert.throws(() => cleanForestLayers(payload({ roads: Array.from({ length: FOREST_LIMITS.roads + 1 }, () => roads[0]) }), NOW), /more than 4,000 roads/);
  const long = { line: Array.from({ length: FOREST_LIMITS.points + 1 }, (_, i) => at(0.001 + i * 1e-6 * (i % 2 ? 1 : 2), 0.001 + i * 2e-7)) };
  assert.throws(() => cleanForestLayers(payload({ roads: [long] }), NOW), /more than 60,000 points/);
  assert.match(forestWords(record), /5 forest blocks and 2 road lines \(1 of them state highway\) are stored .* A habitat block is forest of any age\. This does not show where old growth is\./);
  assert.match(forestWords(null), /No forest blocks or roads are stored/);
});

await test('FL1, FL4 only a steward stores or removes them, once the lines are reviewed; one record a project, in the corridor budget', () => {
  assert.ok(WOODLAND_OPS.includes('save_forest_layers') && WOODLAND_OPS.includes('remove_forest_layers'));
  const bare = spineCoop();
  assert.throws(() => bare.run('save_forest_layers', { projectId: bare.project, ...payload() }), /review the project’s lines first/);
  const f = spineCoop(); reviewWatershedLayers(f);
  assert.throws(() => f.run('save_forest_layers', { projectId: f.project, ...payload() }, member), /steward/i);
  const before = corridorBytes(f.s);
  f.run('save_forest_layers', { projectId: f.project, ...payload() });
  f.run('save_forest_layers', { projectId: f.project, ...payload() });
  assert.equal(f.s.forestLayers.length, 1);
  assert.equal(forestRecord(f.s, f.project).blocks.length, 4);
  assert.ok(corridorBytes(f.s) > before);
  assert.throws(() => f.run('remove_forest_layers', { projectId: f.project }, member), /steward/i);
  f.run('remove_forest_layers', { projectId: f.project });
  assert.equal(f.s.forestLayers, undefined);
  assert.throws(() => f.run('remove_forest_layers', { projectId: f.project }), /No forest blocks or roads are stored/);
  assert.match(read('../server/workspaces.ts'), /GEOMETRY_OPS = \['save_woodland_layers', 'save_context_parcels', 'save_plan_lines', 'save_forest_layers'\]/);
  assert.match(read('../lib/workspace-capacity.mjs'), /'planLines', 'forestLayers', 'keptGround', 'reserveReadings', 'openParts', 'valleyMarks'\]/);
});

const record = cleanForestLayers(payload(), NOW);
const forest = forestInputFor(record);
const result = runSpineAnalysis('joins', { ...analysisInput(), forest });

await test('JN1, JN2 the joins analysis is the engine’s reading, kept as numbers and points', () => {
  assert.ok(SPINE_ANALYSES.includes('joins') && WOODLAND_JOBS.includes('joins'));
  assert.equal(result.status, 'ok', result.reasons?.join(' '));
  assert.deepEqual(forest.cores.map((c) => c.properties.dfm_id), [1, 2, 3, 4].map((n) => `${BLOCK_PREFIX}${n}`));
  assert.deepEqual(forest.highways, ['road-1']);
  // By hand: w1 runs from A into B, so the backbone joins those two. C holds w2, which enters
  // no other block. D is reached by nothing. Three groups; C lies about 111 m south of A and B
  // across the local road, so one join makes two groups. D is over 300 m from every block.
  const s = result.summary;
  assert.deepEqual({ blocks: s.blocks, reached: s.blocksReached, unreached: s.blocksUnreached, before: s.groupsBefore, after: s.groupsAfter, joins: s.joins, crossing: s.joinsCrossingARoad, highway: s.joinsOnAHighway },
    { blocks: 4, reached: 3, unreached: 1, before: 3, after: 2, joins: 1, crossing: 1, highway: 0 });
  assert.equal(result.joins.length, 1);
  assert.deepEqual(Object.keys(result.joins[0]), ['gapM', 'at', 'ends', 'roads', 'highway']);
  assert.equal(result.joins[0].ends.length, 2);
  assert.ok(Math.abs(result.joins[0].gapM - 111) <= 1, `${result.joins[0].gapM}`);
  assert.ok(Math.abs(result.joins[0].at[1] - (VERMONT_AT[1] + 0.0125)) < 1e-4, 'the join sits on the road between the blocks');
  assert.match(result.warnings.join(' '), /2 groups of cores remain apart, 1 of them a single core/);
  // Places: the stream between A and B crosses the state highway; so do the gaps beside it.
  assert.equal(s.streamPlaces, 1);
  const stream = result.places.find((p) => p.kind === 'stream');
  assert.deepEqual({ roads: stream.roads, highway: stream.highway }, { roads: 1, highway: true });
  assert.ok(s.places >= 4 && s.pairsClose === 3 && s.placesOnAHighway >= 2, JSON.stringify(s));
  assert.equal(s.placesCrossingNoRoad, 0);
  for (const p of result.places) assert.deepEqual(Object.keys(p), ['kind', 'gapM', 'at', 'roads', 'highway']);
  // JN2: no outline and no road line is in the result
  assert.ok(!/"rings"|"coordinates"|"line"/.test(JSON.stringify(result)));
  assert.ok(result.places.length <= JOIN_LIMITS.places);
  // inside and between add up to the corridor
  assert.ok(Math.abs(s.insideHa + s.betweenHa - s.corridorHa) < 0.002);
  assert.deepEqual(result.stored, { blocks: 4, roads: 2, fetchedAt: NOW, box: BOX, credits: record.credits });
  assert.ok(result.limitations.includes(FOREST_NOT_OLD));
  // JN1: the same joins the engine gives when asked directly
  const direct = coreJoins({ streams: v.layers.streams, connectors: v.layers.connectors, water: v.layers.water, params: v.params, landscape: forest.landscape, cores: forest.cores, barriers: forest.barriers }, { maxLinkM: JOIN_LIMITS.maxLinkM });
  assert.deepEqual(joinsResult(direct, null, forest).joins, result.joins);
  assert.equal(joinsResult({ status: 'incomplete', reasons: ['x'] }, null, forest).status, 'incomplete');
  assert.throws(() => runSpineAnalysis('joins', analysisInput()), /Fetch the forest blocks and roads first/);
});

await test('FL5, JN3, JN4 only the joins analysis reads the forest layers; every member sees the same; nothing is proposed into the project', async () => {
  // FL5: every other analysis gives the same answer with the layers there as without.
  // The server attaches them for `joins` alone (below); and the landscape plan, given them anyway, ignores them.
  assert.deepEqual(runSpineAnalysis('landscape', { ...analysisInput(), forest }), runSpineAnalysis('landscape', analysisInput()));
  const server = read('../server/woodland-analysis.mjs');
  // twice: for the joins, and for the tie-in reading, which is given the roads alone (TI2, tests/node-tie.test.mjs)
  assert.equal(server.match(/forestRecord\(state/g).length, 2);
  assert.ok(server.indexOf("if (kind === 'joins') {") > 0 && server.indexOf("if (kind === 'joins') {") < server.indexOf('forestRecord(state'));
  // JN3: a member's view is the steward's.
  assert.deepEqual(spineResultForViewer('joins', result, { steward: false, ownParcelIds: [], parcelIds: ['woodlot-1'] }), result);
  // through the server: refused without layers, refused with a treatment plan, and it changes nothing
  const options = { enabled: true, runner: { run: async (k, i) => runSpineAnalysis(k, i) }, now: NOW };
  const f = spineCoop(); reviewWatershedLayers(f);
  const steward = f.s.members[0].userId;
  clearAnalysisCache();
  await assert.rejects(woodlandAnalysis(f.s, steward, { projectId: f.project, kind: 'joins' }, options), /No forest blocks or roads are stored/);
  await assert.rejects(woodlandAnalysis(f.s, steward, { projectId: f.project, kind: 'joins', planId: 'p' }, options), /no treatment plan applies/);
  assert.match(read('../mcp/server.mjs'), /'loops', 'landscape', 'joins', 'tiein', 'backups', 'connected'\]/);
});
