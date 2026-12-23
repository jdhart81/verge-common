// Public parcel outlines kept with a landscape. Invariants CX1 to CX8 in lib/context-parcels.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  CONTEXT_LIMITS, CONTEXT_BEFORE, CONTEXT_PAGES, CONTEXT_PREFIX, contextBox, contextQuery, contextFromAnswers, answerHasMore,
  cleanContext, contextRecord, contextId, isContextId, contextForLandscape, contextWords,
} from '../lib/context-parcels.mjs';
import { PARCEL_SOURCES } from '../lib/public-parcels.mjs';
import { WOODLAND_OPS } from '../lib/woodland.mjs';
import { memberView, publicWorkspace } from '../lib/network.mjs';
import { corridorBytes } from '../lib/workspace-capacity.mjs';
import { spineAnalysisInput, spineResultForViewer, landscapeInput, SPINE_ANALYSES } from '../lib/woodland-spine.mjs';
import { runSpineAnalysis } from '../lib/woodland-spine-run.mjs';
import { woodlandAnalysis, clearAnalysisCache } from '../server/woodland-analysis.mjs';
import { NOW, spineCoop, reviewWatershedLayers, member, outsider } from './woodland-spine-fixture.mjs';
import { vermontWatershed, squareAt } from './vermont-fixture.mjs';

const VT = PARCEL_SOURCES[0];
const read = (name) => readFileSync(new URL(name, import.meta.url), 'utf8');
const coop = () => { const f = spineCoop(); reviewWatershedLayers(f); return f; };
const BOX = [-72.8, 44.19, -72.77, 44.23];
// Six public outlines on the Vermont fixture's ground: 150 m squares in a row.
const rings = (n = 6) => Array.from({ length: n }, (_, i) => squareAt([-72.796 + i * 0.003, 44.214], 150));
const payload = (f, more = {}) => ({ projectId: f.project, source: 'vermont', box: BOX, outlines: rings(), ...more });

await test('CX1 only a steward stores, replaces or removes a woodland project’s public outlines', () => {
  assert.ok(WOODLAND_OPS.includes('save_context_parcels') && WOODLAND_OPS.includes('remove_context_parcels'));
  const f = coop();
  assert.throws(() => f.run('save_context_parcels', payload(f), member), /steward/i);
  assert.throws(() => f.run('save_context_parcels', payload(f), outsider), /member|steward/i);
  f.run('save_context_parcels', payload(f));
  assert.equal(contextRecord(f.s, f.project).outlines.length, 6);
  assert.throws(() => f.run('remove_context_parcels', { projectId: f.project }, member), /steward/i);
  f.run('remove_context_parcels', { projectId: f.project });
  assert.equal(contextRecord(f.s, f.project), null);
  assert.equal(f.s.contextParcels, undefined);
  assert.throws(() => f.run('remove_context_parcels', { projectId: f.project }), /No public parcel lines are stored/);
  // Not before the project's lines are reviewed, and not on another kind of project.
  const bare = spineCoop();
  assert.throws(() => bare.run('save_context_parcels', payload(bare)), /review the project’s lines first/);
  const other = f.run('create_project', { name: 'Hedge', summary: 'Not woodland', region: 'Synthetic', kind: 'ecohedge' });
  assert.throws(() => f.run('save_context_parcels', payload(f, { projectId: other })), /woodland projects/);
});

await test('CX2 what is stored for a parcel is a ring of numbers and nothing else', () => {
  const f = coop();
  const dirty = rings().map((ring, i) => (i === 0 ? ring.map(([x, y]) => [x, y, 310, 'A PERSON']) : ring));
  f.run('save_context_parcels', { ...payload(f), outlines: dirty, owner: 'A PERSON', OWNER1: 'A PERSON', properties: { SPAN: '123-456' }, features: [{ properties: { E911ADDR: '1 ROAD' } }], createdBy: 'someone' });
  const record = contextRecord(f.s, f.project);
  assert.deepEqual(Object.keys(record).sort(), ['box', 'credit', 'fetchedAt', 'id', 'outlines', 'projectId', 'source']);
  assert.equal(record.source, 'vermont');
  assert.equal(record.credit, VT.credit);
  assert.deepEqual(record.box, BOX);
  assert.equal(record.fetchedAt, NOW);
  for (const ring of record.outlines) {
    assert.ok(Array.isArray(ring) && ring.length === 4);
    for (const p of ring) assert.ok(p.length === 2 && p.every((v) => typeof v === 'number' && Number.isFinite(v)));
  }
  const text = JSON.stringify(record);
  assert.ok(!/A PERSON|123-456|1 ROAD|someone|owner|SPAN|310/.test(text));
  // No member's id is stored with it.
  assert.ok(!text.includes('"owner"') && !Object.values(record).includes('owner'));
  // The request asks for outlines and the service's row number, and the answer's properties are dropped.
  const url = new URL(contextQuery(VT, BOX, 500));
  assert.equal(url.searchParams.get('outFields'), 'OBJECTID');
  assert.equal(url.searchParams.get('orderByFields'), 'OBJECTID');
  assert.equal(url.searchParams.get('resultOffset'), '500');
  assert.equal(url.searchParams.get('geometry'), BOX.join(','));
  const { outlines, skipped } = contextFromAnswers([{ features: [
    { properties: { OBJECTID: 9, OWNER1: 'A PERSON' }, geometry: { type: 'Polygon', coordinates: [rings()[0], squareAt([-72.796, 44.214], 20)] } },
    { properties: { OBJECTID: 10 }, geometry: { type: 'MultiPolygon', coordinates: [[rings()[1]], [rings()[2]]] } },
    { properties: {}, geometry: { type: 'Polygon', coordinates: [[[-72.79, 44.21], [-72.79, 44.21], [-72.79, 44.21]]] } },
    { geometry: null },
  ] }]);
  assert.equal(outlines.length, 3);
  assert.equal(skipped, 1);
  assert.ok(!/A PERSON|OBJECTID/.test(JSON.stringify(outlines)));
  assert.equal(answerHasMore({ properties: { exceededTransferLimit: true } }), true);
  assert.equal(answerHasMore({ features: [] }), false);
});

await test('CX3 limits: count, bytes, corners and the source’s own area; an answer that will not fit is refused whole', () => {
  const f = coop();
  const p = payload(f);
  assert.throws(() => cleanContext({ ...p, source: 'elsewhere' }, NOW), /public parcel map this service names/);
  assert.throws(() => cleanContext({ ...p, box: [0, 0, 0.03, 0.03] }, NOW), /outside Vermont’s parcel map/);
  assert.throws(() => cleanContext({ ...p, box: [-72.9, 44.1, -72.5, 44.2] }, NOW), /not usable/);
  assert.throws(() => cleanContext({ ...p, box: null }, NOW), /box that was asked about is required/);
  assert.throws(() => cleanContext({ ...p, outlines: [] }, NOW), /No parcel outlines were sent/);
  assert.throws(() => cleanContext({ ...p, outlines: [[[0, 0], [0.001, 0], [0.001, 0.001]]] }, NOW), /outline 1 is outside Vermont/);
  assert.throws(() => cleanContext({ ...p, outlines: [rings()[0], [[-72.79, 44.21], [-72.79, 'x']]] }, NOW), /outline 2 is not a usable shape/);
  const many = Array.from({ length: CONTEXT_LIMITS.outlines + 1 }, (_, i) => squareAt([-72.8 + (i % 60) * 0.0005, 44.2 + Math.floor(i / 60) * 0.0005], 30));
  assert.throws(() => cleanContext({ ...p, outlines: many }, NOW), /more than 2000 parcel outlines/);
  assert.doesNotThrow(() => cleanContext({ ...p, outlines: many.slice(0, CONTEXT_LIMITS.outlines) }, NOW));
  // Stored to about a metre, thinned to CONTEXT_LIMITS.corners at most.
  const circle = Array.from({ length: 900 }, (_, i) => [-72.79 + 0.004 * Math.cos((2 * Math.PI * i) / 900), 44.21 + 0.003 * Math.sin((2 * Math.PI * i) / 900)]);
  const stored = cleanContext({ ...p, outlines: [circle] }, NOW).outlines[0];
  assert.ok(stored.length <= CONTEXT_LIMITS.corners && stored.length >= 8);
  for (const [x, y] of stored) { assert.equal(x, Math.round(x * 1e5) / 1e5); assert.equal(y, Math.round(y * 1e5) / 1e5); }
  // Bytes: 2,000 detailed outlines do not fit, and nothing is stored.
  const detailed = Array.from({ length: CONTEXT_LIMITS.outlines }, (_, i) => circle.filter((_, k) => k % 9 === 0).map(([x, y]) => [x + (i % 40) * 1e-4, y + Math.floor(i / 40) * 1e-4]));
  assert.throws(() => f.run('save_context_parcels', { ...p, outlines: detailed }), /too large to store \(over 450 KB\)/);
  assert.equal(contextRecord(f.s, f.project), null);
  // The screen refuses a whole answer that will not fit; it never cuts one.
  const screen = read('../components/woodland-context-parcels.tsx');
  assert.match(screen, /if \(more \|\| outlines\.length > CONTEXT_LIMITS\.outlines\)/);
  assert.ok(!/outlines\.slice\(/.test(screen));
  assert.equal(CONTEXT_PAGES, 5);
  // The request may be larger than an ordinary command, as saving layers may.
  assert.match(read('../server/workspaces.ts'), /GEOMETRY_OPS = \['save_woodland_layers', 'save_context_parcels', 'save_plan_lines', 'save_forest_layers'\]/);
});

await test('CX4 one record per project: saving replaces it, and it counts against the corridor budget', () => {
  const f = coop();
  const before = corridorBytes(f.s);
  f.run('save_context_parcels', payload(f));
  const first = contextRecord(f.s, f.project).id;
  const withSix = corridorBytes(f.s);
  assert.ok(withSix > before);
  f.run('save_context_parcels', { ...payload(f), outlines: rings(3) }, undefined, NOW + 1000);
  assert.equal(f.s.contextParcels.length, 1);
  assert.equal(contextRecord(f.s, f.project).outlines.length, 3);
  assert.notEqual(contextRecord(f.s, f.project).id, first);
  assert.ok(corridorBytes(f.s) < withSix);
  f.run('remove_context_parcels', { projectId: f.project });
  assert.equal(corridorBytes(f.s), before);
});

// The Vermont fixture as the landscape analysis receives it.
const v = vermontWatershed();
const woodlots = v.parcels.map((p) => ({ type: 'Feature', properties: { dfm_id: p.properties.dfm_id, consent: 'none' }, geometry: p.geometry }));
const analysisInput = (parcels) => ({ ...v.layers, treatments: [], parcels, params: v.params });
const record = cleanContext({ source: 'vermont', box: BOX, outlines: rings() }, NOW);

await test('CX5 a public outline is context: only the landscape plan sees it, and reports it apart from the woodlots', async () => {
  // With no woodlot mapped, every outline is public land the plan may cross.
  const none = contextForLandscape(record, []);
  assert.equal(none.features.length, 6);
  assert.equal(none.joined, 0);
  assert.deepEqual(none.features.map((x) => x.properties.dfm_id), [1, 2, 3, 4, 5, 6].map((n) => `${CONTEXT_PREFIX}${n}`));
  for (const x of none.features) assert.deepEqual(Object.keys(x.properties), ['dfm_id']);
  const input = { ...analysisInput([]), publicParcels: none.features, publicStored: 6, publicJoined: 0 };
  const result = runSpineAnalysis('landscape', input);
  assert.equal(result.status, 'ok', result.reasons?.join(' '));
  assert.deepEqual(result.parcels, []);
  assert.equal(result.public.stored, 6);
  assert.equal(result.public.notJoined, 6);
  assert.ok(result.public.crossed >= 1 && result.public.crossed <= 6);
  assert.equal(result.public.rows.length, result.public.crossed);
  assert.ok(result.public.rows.every((r) => isContextId(r.id) && r.planHa > 0 && r.planHa <= r.areaHa + 0.001));
  assert.deepEqual(result.public.rows.map((r) => r.planHa), result.public.rows.map((r) => r.planHa).sort((a, b) => b - a));
  assert.equal(result.public.planHa, Math.round(result.public.rows.reduce((t, r) => t + r.planHa, 0) * 1000) / 1000);
  // The landscape's own numbers do not depend on which parcels are asked about.
  const plain = runSpineAnalysis('landscape', analysisInput([]));
  assert.deepEqual(result.summary, plain.summary);
  assert.equal(plain.public, undefined);
  // No other analysis reads them: the same input gives the same answer with and without.
  for (const kind of SPINE_ANALYSES.filter((k) => k !== 'landscape' && k !== 'loops' && k !== 'joins' && k !== 'tiein'))
  {
    // (the engine's checksum covers every key it is handed, so it is set aside here; the server
    // never hands another analysis these keys, as checked below)
    const { inputChecksum: _a, ...withThem } = runSpineAnalysis(kind, { ...analysisInput(woodlots), publicParcels: none.features });
    const { inputChecksum: _b, ...without } = runSpineAnalysis(kind, analysisInput(woodlots));
    assert.deepEqual(withThem, without, kind);
  }
  // Through the server, on a project that stores outlines: no consent is touched, and only
  // the landscape job's input carries them.
  const f = coop();
  const { input: fixtureInput } = spineAnalysisInput(f.s, f.project, { now: NOW });
  assert.equal(fixtureInput.publicParcels, undefined);
  assert.deepEqual(Object.keys(landscapeInput(fixtureInput)).sort(), ['connectors', 'params', 'parcels', 'streams', 'water']);
  const parcelsBefore = JSON.stringify(f.s.parcels);
  f.run('save_context_parcels', payload(f));
  assert.equal(JSON.stringify(f.s.parcels), parcelsBefore);
  assert.deepEqual(spineAnalysisInput(f.s, f.project, { now: NOW }).input, fixtureInput);
  // Only the landscape job reads the stored record.
  const server = read('../server/woodland-analysis.mjs');
  assert.equal(server.match(/contextRecord\(/g).length, 1);
  assert.ok(server.indexOf("if (kind === 'landscape') {") > 0 && server.indexOf("if (kind === 'landscape') {") < server.indexOf('contextRecord(state'));
  assert.equal(server.match(/if \(kind === 'landscape'\) \{/g).length, 1);
  for (const file of ['../lib/woodland-input.mjs', '../lib/woodland-no-cut.mjs', '../lib/woodland-progress.mjs'])
    assert.ok(!/contextParcels|context-parcels/.test(read(file)), file);
});

await test('CX6 an outline a member’s woodlot covers is that woodlot: counted as joined, never twice', () => {
  // The nine woodlots tile the fixture, so every outline on it is covered.
  const all = contextForLandscape(record, woodlots);
  assert.equal(all.joined, 6);
  assert.equal(all.features.length, 0);
  // One woodlot only: the outlines inside it are joined and the rest stay public.
  const one = woodlots.slice(0, 1);
  const some = contextForLandscape(record, one);
  assert.ok(some.joined >= 1 && some.joined < 6, String(some.joined));
  assert.equal(some.features.length + some.joined, 6);
  const result = runSpineAnalysis('landscape', { ...analysisInput(one), publicParcels: some.features, publicStored: 6, publicJoined: some.joined });
  assert.equal(result.parcels.length, 1);
  assert.equal(result.public.joined, some.joined);
  assert.equal(result.public.notJoined, 6 - some.joined);
  assert.equal(result.public.woodlotPlanHa, result.parcels[0].planHa);
  assert.ok(!result.parcels.some((p) => isContextId(p.id)));
  // A small woodlot inside a large public outline joins that outline too.
  const large = cleanContext({ source: 'vermont', box: BOX, outlines: [squareAt([-72.79, 44.21], 1500)] }, NOW);
  const small = [{ type: 'Feature', properties: { dfm_id: 'w' }, geometry: { type: 'Polygon', coordinates: [squareAt([-72.79, 44.21], 100)] } }];
  assert.equal(contextForLandscape(large, small).joined, 1);
  assert.deepEqual(contextForLandscape(null, woodlots), { features: [], joined: 0 });
  assert.equal(contextId(0), 'public:1');
  assert.ok(!isContextId('woodlot-1') && !isContextId(null));
});

await test('CX7 the fetch is the steward’s browser, from a press, with a box around the project’s lines', () => {
  assert.deepEqual(contextBox(v.layers), BOX);
  for (const b of [contextBox(v.layers)]) for (const x of b) assert.equal(x, Math.round(x * 100) / 100);
  assert.throws(() => contextBox({ streams: [] }), /Save and review the project’s lines first/);
  assert.throws(() => contextBox({ streams: [{ geometry: { type: 'LineString', coordinates: [[-73, 43], [-72, 44.5]] } }] }), /too large an area/);
  assert.match(CONTEXT_BEFORE, /Vermont Center for Geographic Information/);
  assert.match(CONTEXT_BEFORE, /internet address/);
  assert.match(CONTEXT_BEFORE, /stored with this project \(each as a shape and a number\)/);
  assert.match(CONTEXT_BEFORE, /including land whose owner has not joined/);
  assert.match(CONTEXT_BEFORE, /You can remove them at any time/);
  const screen = read('../components/woodland-context-parcels.tsx');
  assert.equal(screen.match(/fetch\(/g).length, 1);
  assert.equal(screen.match(/fetchLines\(\)/g).length, 1);
  assert.match(screen, /onClick=\{\(\) => void fetchLines\(\)\}/);
  assert.ok(!/useEffect/.test(screen), 'nothing is asked when the screen opens');
  assert.match(contextWords(null), /No public parcel lines are stored/);
  assert.match(contextWords({ ...record }), /6 public parcel outlines are stored for this project \(fetched 2026-10-04\)\. Each is a shape and a number: nothing about an owner is held/);
  assert.ok(contextWords(record).includes(VT.credit));
});

await test('CX8 never public: members of the co-op see the outlines, no public view does; rows are for stewards', async () => {
  const f = coop();
  // Outlines on the fixture's own ground, placed in the record directly: the command accepts
  // only a named source's area, and the fixture is at the equator.
  const here = (x, y) => squareAt([x, y], 150).slice(0, -1).map(([a, b]) => [Math.round(a * 1e5) / 1e5, Math.round(b * 1e5) / 1e5]);
  const { input } = spineAnalysisInput(f.s, f.project, { now: NOW });
  const along = input.streams.slice(0, 4).map((line) => here(...line.geometry.coordinates[Math.floor(line.geometry.coordinates.length / 2)]));
  const s = { ...f.s, contextParcels: [{ id: 'c', projectId: f.project, source: 'vermont', credit: VT.credit, box: [0, 0, 0.03, 0.03], fetchedAt: NOW, outlines: along }] };
  assert.equal(memberView(s, member.id).state.contextParcels[0].outlines.length, 4);
  const shown = JSON.stringify(publicWorkspace({ ...s, visibility: 'public' }));
  assert.ok(!shown.includes('contextParcels') && !shown.includes(JSON.stringify(along[0])));
  for (const file of ['../lib/invitation-map.mjs', '../mcp/server.mjs'])
    assert.ok(!/contextParcels/.test(read(file)), file);
  // The nine woodlots tile the fixture: every outline is joined, and both viewers are told so.
  clearAnalysisCache();
  const run = { enabled: true, runner: { run: async (k, i) => runSpineAnalysis(k, i) }, now: NOW };
  const steward = await woodlandAnalysis(s, f.s.members[0].userId, { projectId: f.project, kind: 'landscape' }, run);
  assert.equal(steward.result.public.stored, 4);
  assert.equal(steward.result.public.joined, 4);
  assert.equal(steward.result.parcels.length, 9);
  // With the woodlots gone from the project, the outlines are public land the plan crosses.
  const alone = { ...s, parcels: s.parcels.filter((p) => p.createdBy === member.id) };
  clearAnalysisCache();
  const st = await woodlandAnalysis(alone, f.s.members[0].userId, { projectId: f.project, kind: 'landscape' }, run);
  assert.ok(st.result.public.crossed >= 1);
  assert.equal(st.result.public.rows.length, st.result.public.crossed);
  const me = await woodlandAnalysis(alone, member.id, { projectId: f.project, kind: 'landscape' }, run);
  assert.equal(me.viewer, 'member');
  assert.equal(me.result.public.crossed, st.result.public.crossed);
  assert.equal(me.result.public.planHa, st.result.public.planHa);
  assert.deepEqual(me.result.public.rows, []);
  assert.deepEqual(spineResultForViewer('landscape', st.result, { steward: true }), st.result);
  // Other analyses on the same project are unchanged by stored outlines.
  clearAnalysisCache();
  const a = await woodlandAnalysis(s, f.s.members[0].userId, { projectId: f.project, kind: 'shares' }, run);
  const b = await woodlandAnalysis(f.s, f.s.members[0].userId, { projectId: f.project, kind: 'shares' }, run);
  assert.deepEqual(a.result, b.result);
});
