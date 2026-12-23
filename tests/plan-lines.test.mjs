// Stream lines of every order, kept for the landscape plan alone. Invariants PL1 to PL6 in lib/plan-lines.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { landscapePlan } from '@viridis/dfm-core';
import {
  PLAN_LIMITS, PLAN_BEFORE, PLAN_STREAM_BUDGET_BYTES, cleanPlanLines, planRecord, planLineId, isPlanLine, planInputFor, planWords,
  ordersNeedingWidth, lowestWidthOrder, linesFromStreams,
} from '../lib/plan-lines.mjs';
import { STREAM_SOURCE, STREAM_BUDGET_BYTES } from '../lib/public-streams.mjs';
import { WOODLAND_OPS } from '../lib/woodland.mjs';
import { corridorBytes } from '../lib/workspace-capacity.mjs';
import { spineAnalysisInput, landscapeInput, SPINE_ANALYSES } from '../lib/woodland-spine.mjs';
import { runSpineAnalysis } from '../lib/woodland-spine-run.mjs';
import { woodlandAnalysis, clearAnalysisCache } from '../server/woodland-analysis.mjs';
import { NOW, spineCoop, reviewWatershedLayers, member, outsider } from './woodland-spine-fixture.mjs';

const read = (name) => readFileSync(new URL(name, import.meta.url), 'utf8');
const coop = () => { const f = spineCoop(); reviewWatershedLayers(f); return f; };
const options = { enabled: true, runner: { run: async (k, i) => runSpineAnalysis(k, i) }, now: NOW };
const stewardOf = (f) => f.s.members[0].userId;
const landscape = async (f, user) => { clearAnalysisCache(); return woodlandAnalysis(f.s, user, { projectId: f.project, kind: 'landscape' }, options); };

// The fixture's reviewed streams as the Survey would give them, plus two small branches the
// reviewed layers do not hold: order 1 lines running north from the first stream's midpoint
// and its three-quarter point.
const base = coop();
const { input: reviewed } = spineAnalysisInput(base.s, base.project, { now: NOW });
const first = reviewed.streams[0].geometry.coordinates;
const twig = (at) => { const [x, y] = first[Math.floor(first.length * at)]; return { order: 1, coordinates: [[x + 0.0004, y + 0.006], [x + 0.0002, y + 0.003], [x, y]] }; };
const surveyLines = [...reviewed.streams.map((f) => ({ order: f.properties.stream_order, coordinates: f.geometry.coordinates })), twig(0.5), twig(0.75)];
const reviewedWidths = reviewed.params.spineWidthByOrderM;
const BOX = [0, 0, 0.05, 0.05];
const needed = ordersNeedingWidth(surveyLines, reviewedWidths);
const payload = (f, more = {}) => ({ projectId: f.project, box: BOX, lines: surveyLines, ...(needed.length ? { widthByOrderM: Object.fromEntries(needed.map((o) => [o, 60])), widthSource: 'Fixture width for small branches' } : {}), ...more });

await test('PL1 only a steward stores, replaces or removes plan lines, and only once the layers are reviewed', () => {
  assert.ok(WOODLAND_OPS.includes('save_plan_lines') && WOODLAND_OPS.includes('remove_plan_lines'));
  const f = coop();
  assert.throws(() => f.run('save_plan_lines', payload(f), member), /steward/i);
  assert.throws(() => f.run('save_plan_lines', payload(f), outsider), /member|steward/i);
  f.run('save_plan_lines', payload(f));
  assert.equal(planRecord(f.s, f.project).lines.length, surveyLines.length);
  assert.throws(() => f.run('remove_plan_lines', { projectId: f.project }, member), /steward/i);
  f.run('remove_plan_lines', { projectId: f.project });
  assert.equal(f.s.planLines, undefined);
  assert.throws(() => f.run('remove_plan_lines', { projectId: f.project }), /No stream lines are stored/);
  const bare = spineCoop();
  assert.throws(() => bare.run('save_plan_lines', payload(bare)), /review the project’s lines first/);
});

await test('PL2 what is stored for a line is its order and its coordinates, rebuilt from numbers', () => {
  const f = coop();
  const dirty = surveyLines.map((l, i) => (i === 0 ? { ...l, name: 'Private Brook', owner: 'A PERSON', coordinates: l.coordinates.map(([x, y]) => [x, y, 99, 'x']) } : l));
  f.run('save_plan_lines', { ...payload(f), lines: dirty, createdBy: 'someone', extra: { anything: true } });
  const record = planRecord(f.s, f.project);
  assert.deepEqual(Object.keys(record).sort(), [...(needed.length ? ['widthByOrderM', 'widthSource'] : []), 'box', 'fetchedAt', 'id', 'lines', 'projectId', 'source'].sort());
  assert.equal(record.source, STREAM_SOURCE.credit);
  assert.equal(record.fetchedAt, NOW);
  for (const line of record.lines) {
    assert.deepEqual(Object.keys(line).sort(), ['coordinates', 'order']);
    assert.ok(line.coordinates.every((p) => p.length === 2 && p.every((v) => v === Math.round(v * 1e5) / 1e5)));
  }
  assert.ok(!/Private Brook|A PERSON|someone|anything/.test(JSON.stringify(record)));
  // The Survey's features become order and coordinates; anything else on them is left behind.
  assert.deepEqual(linesFromStreams([{ type: 'Feature', properties: { dfm_id: 'usgs-stream-1', stream_order: 2, source: 'x', gnis_name: 'Brook' }, geometry: { type: 'LineString', coordinates: [[0, 0], [0.001, 0]] } }, { geometry: { type: 'Point', coordinates: [0, 0] } }]), [{ order: 2, coordinates: [[0, 0], [0.001, 0]] }]);
  // The screen asks the Survey only from a press, with the larger budget, and stores only from a second press.
  const screen = read('../components/woodland-plan-lines.tsx');
  assert.equal(screen.match(/fetch\(/g).length, 1);
  assert.match(screen, /onClick=\{\(\) => void fetchLines\(\)\}/);
  assert.match(screen, /onClick=\{\(\) => void store\(\)\}/);
  assert.equal(screen.match(/mutate\('save_plan_lines'/g).length, 1);
  assert.ok(!/useEffect/.test(screen));
  assert.ok(PLAN_STREAM_BUDGET_BYTES > STREAM_BUDGET_BYTES);
  assert.match(PLAN_BEFORE, /the Survey will see your internet address and that box/);
  assert.match(PLAN_BEFORE, /for the plan alone: no check, harvest plan or other analysis uses them/);
});

await test('PL3 limits: lines, points and bytes; a set that will not fit is refused whole', () => {
  const f = coop();
  const p = payload(f);
  const line = (n, k = 0) => ({ order: 3, coordinates: Array.from({ length: n }, (_, i) => [0.001 + i * 1e-5 + k * 1e-3, 0.002 + k * 1e-4]) });
  assert.throws(() => cleanPlanLines({ ...p, lines: [] }, reviewedWidths, NOW), /No stream lines were sent/);
  assert.throws(() => cleanPlanLines({ ...p, box: [1, 2] }, reviewedWidths, NOW), /box that was asked about is required/);
  assert.throws(() => cleanPlanLines({ ...p, lines: Array.from({ length: PLAN_LIMITS.lines + 1 }, (_, k) => line(2, k)) }, reviewedWidths, NOW), /more than 600 stream lines/);
  assert.throws(() => cleanPlanLines({ ...p, lines: [line(PLAN_LIMITS.points + 1)] }, reviewedWidths, NOW), /more than 400 points/);
  assert.throws(() => cleanPlanLines({ ...p, lines: [{ order: 3, coordinates: [[0, 0]] }] }, reviewedWidths, NOW), /line 1 is not a usable line/);
  assert.throws(() => cleanPlanLines({ ...p, lines: [{ order: 3, coordinates: [[0, 0], [0, 'x']] }] }, reviewedWidths, NOW), /not a usable line/);
  assert.throws(() => cleanPlanLines({ ...p, lines: [{ order: 2.5, coordinates: [[0, 0], [0.001, 0]] }] }, reviewedWidths, NOW), /no whole stream order/);
  assert.throws(() => cleanPlanLines({ ...p, lines: Array.from({ length: PLAN_LIMITS.lines }, (_, k) => line(PLAN_LIMITS.points, k)) }, reviewedWidths, NOW), /too large to store \(over 200 KB\)/);
  // One record a project, replaced on a new save, counted against the corridor budget.
  const before = corridorBytes(f.s);
  f.run('save_plan_lines', p);
  const firstId = planRecord(f.s, f.project).id;
  assert.ok(corridorBytes(f.s) > before);
  f.run('save_plan_lines', { ...p, lines: surveyLines.slice(0, 3), widthByOrderM: undefined, widthSource: undefined }, undefined, NOW + 1000);
  assert.equal(f.s.planLines.length, 1);
  assert.equal(planRecord(f.s, f.project).lines.length, 3);
  assert.notEqual(planRecord(f.s, f.project).id, firstId);
  assert.match(read('../server/workspaces.ts'), /'save_plan_lines', 'save_forest_layers'\]/);
  assert.match(read('../components/woodland-plan-lines.tsx'), /if \(leftOut\.small > 0 \|\| lines\.length > PLAN_LIMITS\.lines\)/);
});

await test('PL4 widths are never guessed: an order the reviewed widths do not reach needs a stated width and its source', () => {
  assert.equal(lowestWidthOrder({ 3: 180, 4: 180, 5: 220 }), 3);
  assert.equal(lowestWidthOrder({}), null);
  assert.equal(lowestWidthOrder(undefined), null);
  const lines = [{ order: 1 }, { order: 2 }, { order: 2 }, { order: 3 }, { order: 5 }];
  assert.deepEqual(ordersNeedingWidth(lines, { 3: 180 }), [1, 2]);
  assert.deepEqual(ordersNeedingWidth(lines, { 1: 80 }), []);
  assert.deepEqual(ordersNeedingWidth(lines, {}), [1, 2, 3, 5]);
  const two = [{ order: 1, coordinates: [[0, 0], [0.001, 0]] }, { order: 3, coordinates: [[0.001, 0], [0.002, 0]] }];
  const p = { box: BOX, lines: two };
  assert.throws(() => cleanPlanLines(p, { 3: 180 }, NOW), /do not reach stream order 1\. State a corridor width for order 1 streams in the plan, from 10 to 2,000 m/);
  assert.throws(() => cleanPlanLines({ ...p, widthByOrderM: { 1: 5 } }, { 3: 180 }, NOW), /from 10 to 2,000 m/);
  assert.throws(() => cleanPlanLines({ ...p, widthByOrderM: { 1: 60 } }, { 3: 180 }, NOW), /Say where the stated widths come from/);
  assert.throws(() => cleanPlanLines({ ...p, widthByOrderM: { 1: 60 }, widthSource: 'x'.repeat(201) }, { 3: 180 }, NOW), /200 characters/);
  const stored = cleanPlanLines({ ...p, widthByOrderM: { 1: 60.4, 3: 999, 7: 1 }, widthSource: ' County riparian guidance ' }, { 3: 180 }, NOW);
  assert.deepEqual(stored.widthByOrderM, { 1: 60 }, 'only the orders that need one, rounded to a metre; a reviewed order is never overridden');
  assert.equal(stored.widthSource, 'County riparian guidance');
  // Where the reviewed widths reach every order, nothing is stated or stored.
  const none = cleanPlanLines({ ...p, widthByOrderM: { 1: 60 }, widthSource: 'ignored' }, { 1: 80, 3: 180 }, NOW);
  assert.equal(none.widthByOrderM, undefined);
  assert.equal(none.widthSource, undefined);
  // In the plan the reviewed width wins wherever both exist.
  const merged = planInputFor({ ...stored, lines: two, source: STREAM_SOURCE.credit }, { streams: [], params: { spineWidthByOrderM: { 3: 180 }, minWidthM: 100 } });
  assert.deepEqual(merged.params.spineWidthByOrderM, { 1: 60, 3: 180 });
  assert.equal(merged.params.minWidthM, 100);
});

await test('PL5 plan lines feed the landscape plan and nothing else', async () => {
  const f = coop();
  const before = JSON.stringify(spineAnalysisInput(f.s, f.project, { now: NOW }));
  const layers = JSON.stringify(f.s.woodlandLayers);
  f.run('save_plan_lines', payload(f));
  assert.equal(JSON.stringify(f.s.woodlandLayers), layers);
  assert.equal(JSON.stringify(spineAnalysisInput(f.s, f.project, { now: NOW })), before);
  // Another analysis gives the same answer with plan lines stored as without.
  for (const kind of ['shares', 'network']) {
    clearAnalysisCache();
    const a = await woodlandAnalysis(f.s, stewardOf(f), { projectId: f.project, kind }, options);
    f.run('remove_plan_lines', { projectId: f.project });
    clearAnalysisCache();
    const b = await woodlandAnalysis(f.s, stewardOf(f), { projectId: f.project, kind }, options);
    assert.deepEqual(a.result, b.result, kind);
    f.run('save_plan_lines', payload(f));
  }
  const server = read('../server/woodland-analysis.mjs');
  // three times: for the landscape plan, and for the readings of forest-block joins and of how woodlots tie in, which are read on the same lines
  assert.equal(server.match(/planRecord\(/g).length, 3);
  assert.ok(server.indexOf("if (kind === 'joins') {") < server.lastIndexOf('planRecord(state'));
  assert.ok(server.indexOf("if (kind === 'landscape') {") < server.indexOf('planRecord(state'));
  for (const file of ['../lib/woodland-input.mjs', '../lib/woodland-no-cut.mjs', '../lib/woodland-progress.mjs', '../lib/woodland-recreation.mjs', '../lib/corridor-shares.mjs'])
    assert.ok(!/planLines|plan-lines/.test(read(file)), file);
  assert.ok(SPINE_ANALYSES.includes('landscape'));
});

await test('PL6 with plan lines the landscape plan is drawn on them, says so, and an owner’s change may name one', async () => {
  const f = coop();
  // As on real ground: the reviewed stream lines came from the Survey, so the plan lines replace them.
  for (const version of f.s.woodlandLayers) for (const stream of version.layers.streams ?? []) stream.properties.source = STREAM_SOURCE.credit;
  const without = await landscape(f, stewardOf(f));
  assert.equal(without.result.planLines, undefined);
  f.run('save_plan_lines', payload(f));
  const record = planRecord(f.s, f.project);
  const withLines = await landscape(f, stewardOf(f));
  assert.equal(withLines.result.status, 'ok', withLines.result.reasons?.join(' '));
  assert.deepEqual(withLines.result.planLines, { stored: surveyLines.length, fetchedAt: NOW });
  // Two more branches than the reviewed lines, and more corridor.
  assert.equal(withLines.result.summary.branches, without.result.summary.branches + 2);
  assert.ok(withLines.result.summary.planHa > without.result.summary.planHa);
  // The engine's own answer for those lines and widths.
  const { input } = spineAnalysisInput(f.s, f.project, { now: NOW });
  const plan = planInputFor(record, input);
  const direct = landscapePlan(landscapeInput({ ...input, plan }));
  assert.deepEqual(withLines.result.summary, direct.summary);
  assert.ok(plan.streams.slice(0, surveyLines.length).every((s, i) => s.properties.dfm_id === planLineId(i)));
  assert.equal(plan.streams.length, surveyLines.length);
  // A reviewed stream line the Survey did not supply (drawn by hand, read from elevation) stays in the plan.
  const drawn = { ...input, streams: [...input.streams, { type: 'Feature', properties: { dfm_id: 'hand-drawn', stream_order: 3, source: 'Drawn by a steward' }, geometry: { type: 'LineString', coordinates: [[0.01, 0.01], [0.012, 0.01]] } }] };
  assert.deepEqual(planInputFor(record, drawn).streams.slice(surveyLines.length).map((s) => s.properties.dfm_id), ['hand-drawn']);
  // Ids: a plan line is named by its place in the stored list.
  assert.equal(planLineId(0), 'plan-stream-1');
  assert.ok(isPlanLine(record, 'plan-stream-1') && isPlanLine(record, `plan-stream-${surveyLines.length}`));
  for (const bad of ['plan-stream-0', `plan-stream-${surveyLines.length + 1}`, 'plan-stream-01', 'plan-stream-1.0', 'usgs-stream-1', '', null]) assert.ok(!isPlanLine(record, bad), String(bad));
  assert.ok(!isPlanLine(null, 'plan-stream-1'));
  // The member leaves a plan line off their own woodlot.
  const mine = await landscape(f, member.id);
  const row = mine.result.parcels.find((p) => p.branches.some((b) => b.startsWith('plan-stream-')));
  assert.ok(row, 'a plan line crosses one of the member’s woodlots');
  const branch = row.branches.find((b) => b.startsWith('plan-stream-'));
  f.run('set_node_change', { parcelId: row.id, branch, off: true }, member);
  const changed = await landscape(f, member.id);
  assert.deepEqual(changed.result.changes, { applied: 1, setAside: [] });
  assert.ok(changed.result.summary.removedHa > 0);
  assert.throws(() => f.run('set_node_change', { parcelId: row.id, branch: 'plan-stream-9999', off: true }, member), /not a line of this project’s reviewed layers or of its plan/);
  // When the plan lines are removed, the change is set aside and the plan still runs.
  f.run('remove_plan_lines', { projectId: f.project });
  const after = await landscape(f, member.id);
  assert.equal(after.result.status, 'ok');
  assert.deepEqual(after.result.changes, { applied: 0, setAside: [{ parcel: row.id, branch }] });
  assert.deepEqual(after.result.summary, without.result.summary);
  // The words.
  assert.match(planWords(null), /drawn on the reviewed lines/);
  assert.match(planWords(record), new RegExp(`^${surveyLines.length} stream lines are stored for the plan \\(`));
  assert.match(planWords(record), /The corridor checks still run on the reviewed layers/);
  assert.ok(planWords(record).includes(STREAM_SOURCE.credit));
});
