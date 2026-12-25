// "Draw our corridor" (lib/corridor-start.mjs, CG1 to CG9), with the real engine and domain code.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as core from '@viridis/dfm-core';
import { area } from '@turf/area';
import { intersect } from '@turf/intersect';
import { applyCommand, memberView, newWorkspace } from '../lib/network.mjs';
import { STANDARD_WIDTH, corridorWords, firstCorridor, mayStart, shortestJoins, startNotes, widthSettings, woodsToJoin } from '../lib/corridor-start.mjs';
import { CORRIDOR_PROJECT } from '../lib/shared-land.mjs';

process.env.VERGE_WOODLAND_DFM = '1';
const square = (west, south = 44.26, w = 0.006, h = 0.005) => ({ type: 'Polygon', coordinates: [[[west, south], [west + w, south], [west + w, south + h], [west, south + h], [west, south]]] });
const poly = (geometry) => ({ type: 'Feature', properties: {}, geometry });
const temperate = { temperate: true };

/** A co-op with two stewards and one member, each with woods in the shared corridor project. */
function coop(places = [-72.77, -72.763, -72.75]) {
  let n = 1;
  const it = { s: newWorkspace({ name: 'Test Woods', region: 'Test valley', summary: 'Synthetic test only', displayName: 'Nora' }, { id: 'nora' }, 1, 'coop') };
  it.run = (who, op, payload = {}) => { it.s = applyCommand(it.s, { id: who }, { op, payload }, 100 + n, `id-${n++}`); return `id-${n - 1}`; };
  it.view = (who) => memberView(it.s, who).state;
  it.run('nora', 'update_coop', { name: it.s.name, region: it.s.region, summary: it.s.summary, visibility: 'public' });
  it.run('nora', 'set_join_policy', { policy: 'open' });
  for (const [id, name] of [['ed', 'Ed'], ['ada', 'Ada']]) it.run(id, 'request_membership', { name });
  it.s.members.find((m) => m.userId === 'ed').role = 'steward';
  it.project = it.run('nora', 'create_project', { ...CORRIDOR_PROJECT, region: 'Test valley', kind: 'woodland' });
  it.woods = ['nora', 'ed', 'ada'].slice(0, places.length).map((who, i) => {
    const id = it.run(who, 'record_parcel', { projectId: it.project, name: `${who} secret name`, landReference: 'Not recorded yet', areaSquareMetres: 100000, consentReference: 'Confirmed', notes: '' });
    it.run(who, 'save_boundary', { parcelId: id, geometry: square(places[i]), consentReference: 'Confirmed', externalSearchAllowed: false });
    return id;
  });
  return it;
}

await test('CG1 only drawn woods of this project whose owner has not said no; at least two', () => {
  const it = coop();
  const view = structuredClone(it.view('nora'));
  assert.equal(woodsToJoin(view, it.project).woods.length, 3);
  view.parcels[0].boundaries = [];
  view.parcels[1].consents = [{ status: 'declined' }];
  assert.deepEqual([woodsToJoin(view, it.project).woods.length, woodsToJoin(view, it.project).undrawn, woodsToJoin(view, it.project).declined], [1, 1, 1]);
  assert.equal(woodsToJoin(view, 'another').woods.length, 0);
  assert.match(firstCorridor(view, it.project, it.woods, temperate, core).problem, /at least two/);
});

await test('CG2 the standard width only for temperate forest; otherwise a width needs its source', () => {
  assert.equal(widthSettings(temperate).params.minWidthM, 115);
  assert.match(widthSettings(temperate).params.minWidthSource, /DFM standard corridor widths, temperate forest, version 1/);
  assert.ok(widthSettings({}).problem);
  assert.match(widthSettings({ temperate: false, widthM: 60 }).problem, /who set/);
  assert.match(widthSettings({ temperate: false, source: 'x' }).problem, /width/);
  assert.deepEqual(widthSettings({ temperate: false, widthM: '60', source: ' Our forester ' }).params.minWidthSource, 'Our forester');
  assert.ok(STANDARD_WIDTH.source.length <= 300);
});

await test('CG3, CG4 hearts are nameless circles inside the woods, at most a quarter, and only candidates', () => {
  const it = coop();
  const view = it.view('nora');
  // a horseshoe: its middle is not in the woods
  view.parcels[0].boundaries.at(-1).geometry = { type: 'Polygon', coordinates: [[[-72.78, 44.26], [-72.77, 44.26], [-72.77, 44.268], [-72.773, 44.268], [-72.773, 44.262], [-72.777, 44.262], [-72.777, 44.268], [-72.78, 44.268], [-72.78, 44.26]]] };
  const made = firstCorridor(view, it.project, it.woods, temperate, core);
  assert.ok(made.ok, made.problem);
  made.layers.coreAreas.forEach((f, i) => {
    const land = poly(view.parcels[i].boundaries.at(-1).geometry);
    const inside = intersect({ type: 'FeatureCollection', features: [f, land] });
    assert.ok(Math.abs(area(inside) - area(f)) < 1, 'inside its own woods');
    assert.ok(area(f) <= area(land) * 0.2501);
    assert.equal(f.geometry.coordinates[0].length, 33);
    assert.equal(f.properties.core_class, 'old-growth-candidate');
  });
  assert.doesNotMatch(JSON.stringify([made.layers, made.params, startNotes(made)]), /secret|nora|ed secret|ada/i);
});

await test('CG5 one link fewer than hearts, the shortest, and none over land that said no', () => {
  const h = (x, r = 1) => ({ centre: [x, 0], r });
  assert.deepEqual(shortestJoins([h(0), h(0.03), h(0.01)]).map((p) => p.toSorted((x, y) => x - y).join()), ['0,2', '1,2']);
  const it = coop([-72.78, -72.766, -72.75]);
  const view = it.view('nora');
  const [a, no, b] = view.parcels;
  no.consents = [{ status: 'declined' }];
  no.boundaries.at(-1).status = 'reviewed';
  const made = firstCorridor(view, it.project, [a.id, b.id], temperate, core);
  assert.ok(made.ok, made.problem);
  assert.equal(made.facts.links, 1);
  assert.equal(made.facts.detours, 1);
  const land = poly(no.boundaries.at(-1).geometry);
  for (const f of made.layers.retained) assert.equal(intersect({ type: 'FeatureCollection', features: [f, land] }), null);
  assert.ok(corridorWords(made).lines.some((l) => /said no/.test(l)));
});

await test('CG6 the engine checks it, and the words measure other people’s land', () => {
  const it = coop();
  const made = firstCorridor(it.view('nora'), it.project, it.woods, temperate, core);
  const words = corridorWords(made);
  assert.equal(made.check.status, 'pass');
  assert.equal(words.joined, true);
  assert.equal(made.check.linkedAfter.length, 3);
  // gaps between the squares: 0.001 and 0.007 degrees of longitude
  const expected = 0.008 * Math.cos((44.2625 * Math.PI) / 180) * 111320;
  assert.ok(Math.abs(made.facts.outsideM - expected) < 15, `${made.facts.outsideM} against ${expected}`);
  assert.ok(words.lines.some((l) => /Nobody there has been asked/.test(l)));
  // touching woods: nothing outside
  const close = coop([-72.77, -72.764]);
  const side = firstCorridor(close.view('nora'), close.project, close.woods, temperate, core);
  assert.ok(side.facts.outsideM < 10);
  assert.ok(corridorWords(side).lines.some((l) => /stays on these woods/.test(l)));
});

await test('CG7 it never replaces a map made another way', () => {
  const own = { layers: { coreAreas: [{ properties: { dfm_id: 'start-core-1' } }] } }, other = { layers: { coreAreas: [{ properties: { dfm_id: 'ridge' } }] } };
  assert.equal(mayStart([]), true);
  assert.equal(mayStart([{ status: 'submitted', ...own }]), false);
  assert.equal(mayStart([{ status: 'reviewed', ...own }]), true);
  assert.equal(mayStart([{ status: 'reviewed', ...other }]), false);
  assert.equal(mayStart([{ status: 'reviewed', ...other }, { status: 'rejected', ...own }]), false);
  assert.equal(mayStart([{ status: 'rejected', ...other }]), false);
});

await test('CG9 it is saved, waits for another steward, and shows a member no outline', () => {
  const it = coop();
  const made = firstCorridor(it.view('nora'), it.project, it.woods, temperate, core);
  const id = it.run('nora', 'save_woodland_layers', { projectId: it.project, layers: made.layers, params: made.params, notes: startNotes(made) });
  assert.throws(() => it.run('ada', 'save_woodland_layers', { projectId: it.project, layers: made.layers, params: made.params }));
  assert.throws(() => it.run('nora', 'review_woodland_layers', { id, decision: 'approve', note: 'mine' }));
  it.run('ed', 'review_woodland_layers', { id, decision: 'approve', note: 'Walked.' });
  const seen = JSON.stringify(it.view('ada').woodlandLayers);
  assert.match(seen, /reviewed/);
  assert.doesNotMatch(seen, /secret/);
  for (const corner of [-72.77, -72.763]) assert.ok(!seen.includes(`[${corner},44.26]`));
  assert.equal(it.view('nora').corridorProgress[it.project].reached.map, true);
  assert.equal(it.view('nora').corridorProgress[it.project].joined, 0, 'nobody is committed');
});

await test('CG8 the screen asks about roads and water before sending', () => {
  const screen = readFileSync(new URL('../components/corridor-guide.tsx', import.meta.url), 'utf8');
  assert.match(screen, /crossed !== 'no'/);
});
