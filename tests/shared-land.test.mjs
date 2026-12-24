// Land and the co-op around it (lib/shared-land.mjs, SL1 to SL7), through the real domain code.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { applyCommand, memberView, newWorkspace, publicWorkspace } from '../lib/network.mjs';
import { isWorkspaceSafetyCommand } from '../lib/workspace-capacity.mjs';
import { CORRIDOR_PROJECT, FIELDS_PROJECT, drawnRing, landOutsideCorridor, sharedProject } from '../lib/shared-land.mjs';
import { shapePicture } from '../lib/woods-picture.mjs';
import { practiceDesign } from '../lib/woodland-editor.mjs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const square = (west, south = 30, size = 0.003) => ({ type: 'Polygon', coordinates: [[[west, south], [west + size, south], [west + size, south + size], [west, south + size], [west, south]]] });

/** A public co-op with Nora (steward), Ed and Ada, and helpers to act as each. */
function coop() {
  let n = 1;
  const it = { s: newWorkspace({ name: 'Test Woods', region: 'Test valley', summary: 'Synthetic test only', displayName: 'Nora' }, { id: 'nora' }, 1, 'coop') };
  it.run = (who, op, payload = {}) => { it.s = applyCommand(it.s, { id: who }, { op, payload }, 100 + n, `id-${n++}`); return `id-${n - 1}`; };
  it.view = (who) => memberView(it.s, who).state;
  it.run('nora', 'update_coop', { name: it.s.name, region: it.s.region, summary: it.s.summary, visibility: 'public' });
  it.run('nora', 'set_join_policy', { policy: 'open' });
  it.run('ed', 'request_membership', { name: 'Ed' });
  it.run('ada', 'request_membership', { name: 'Ada' });
  // land the way the short start used to add it: a project of its own, named after the land
  it.oldLand = (who, name, geometry) => {
    const project = it.run(who, 'create_project', { name, summary: `Care for ${name}.`, region: 'Not set yet', kind: 'landscape' });
    const parcel = it.run(who, 'record_parcel', { projectId: project, name, landReference: 'Not recorded yet', areaSquareMetres: 100000, consentReference: 'Confirmed', notes: '' });
    it.run(who, 'save_boundary', { parcelId: parcel, geometry, consentReference: 'Confirmed', externalSearchAllowed: false });
    return { project, parcel };
  };
  return it;
}

await test('SL1 SL2 woods recorded the old way join one shared corridor, and their name leaves the member list', () => {
  const c = coop();
  const nora = c.oldLand('nora', 'Secret Hollow', square(-40));
  const ed = c.oldLand('ed', 'Ed Ridge', square(-39.997));
  assert.match(JSON.stringify(c.view('ada')), /Secret Hollow/, 'the leak this fixes');
  c.run('nora', 'add_woods_to_corridor', { parcelId: nora.parcel });
  const shared = sharedProject(c.s.projects);
  assert.deepEqual([shared.kind, shared.name, shared.region], ['woodland', CORRIDOR_PROJECT.name, 'Test valley']);
  c.run('ed', 'add_woods_to_corridor', { parcelId: ed.parcel });
  assert.equal(c.s.projects.filter((p) => p.kind === 'woodland').length, 1, 'one corridor, not one each');
  assert.ok(c.s.parcels.every((p) => p.projectId === shared.id));
  assert.doesNotMatch(JSON.stringify(c.view('ada')), /Secret Hollow|Ed Ridge/, 'nothing named after the land is left for other members');
  // they count toward the corridor at once, as drawn and not as reviewed or joined
  const progress = c.view('ada').corridorProgress[shared.id];
  assert.deepEqual([progress.recorded, progress.woodlots, progress.joined, progress.rows.length], [2, 0, 0, 0]);
  assert.equal(sharedProject([{ id: 'x', kind: 'woodland', status: 'cancelled' }]), undefined);
  assert.equal(sharedProject([{ id: 'f', kind: 'landscape', name: FIELDS_PROJECT.name, status: 'proposed' }], 'open').id, 'f');
});

await test('SL3 only the owner moves land, and moving it is not consent', () => {
  const c = coop();
  const ed = c.oldLand('ed', 'Ed Ridge', square(-40));
  for (const who of ['nora', 'ada']) assert.throws(() => c.run(who, 'add_woods_to_corridor', { parcelId: ed.parcel }), /Only the member who recorded this land/);
  const before = structuredClone(c.s.parcels[0]);
  c.run('ed', 'add_woods_to_corridor', { parcelId: ed.parcel });
  const after = c.s.parcels[0];
  assert.deepEqual({ ...after, projectId: before.projectId }, before, 'nothing but the project changes');
  assert.equal(after.consents, undefined);
  assert.throws(() => c.run('ed', 'add_woods_to_corridor', { parcelId: ed.parcel }), /already part of the corridor/);
  c.run('ed', 'withdraw_parcel', { parcelId: ed.parcel, reason: 'test' });
  assert.throws(() => c.run('ed', 'add_woods_to_corridor', { parcelId: ed.parcel }), /withdrawn/);
  assert.throws(() => c.run('ed', 'add_woods_to_corridor', { parcelId: 'nope' }), /not found/i);
});

await test('SL4 a project in use stays, and a record that ties the land to it stops the move', () => {
  const c = coop();
  const ed = c.oldLand('ed', 'Ed Ridge', square(-40));
  c.run('ed', 'post_update', { projectId: ed.project, text: 'Hello', visibility: 'members' });
  c.run('ed', 'add_woods_to_corridor', { parcelId: ed.parcel });
  assert.ok(c.s.projects.some((p) => p.id === ed.project), 'a project with a post in it is kept');
  assert.equal(c.s.updates.length, 1);
  const own = coop();
  const land = own.oldLand('ed', 'Ed Ridge', square(-40));
  own.s.agreements.push({ id: 'a1', projectId: land.project, parcelIds: [land.parcel], status: 'submitted', createdBy: 'nora' });
  assert.throws(() => own.run('ed', 'add_woods_to_corridor', { parcelId: land.parcel }), /cannot be moved/);
  assert.equal(own.s.parcels[0].projectId, land.project);
  // a project a person described themselves is never removed
  const mine = coop();
  const project = mine.run('ed', 'create_project', { name: 'Ridge care', summary: 'Our plan for the ridge.', region: 'Ridge', kind: 'landscape' });
  const parcel = mine.run('ed', 'record_parcel', { projectId: project, name: 'Ridge', landReference: 'x', areaSquareMetres: 100000, consentReference: 'x', notes: '' });
  mine.run('ed', 'add_woods_to_corridor', { parcelId: parcel });
  assert.ok(mine.s.projects.some((p) => p.id === project));
});

await test('SL5 an outline is shown only by its owner’s own choice, and can always be taken back', () => {
  const c = coop();
  const nora = c.oldLand('nora', 'Secret Hollow', square(-40));
  const ed = c.oldLand('ed', 'Ed Ridge', square(-39.997));
  assert.deepEqual(c.view('ada').sharedLand, { total: 2, hidden: 2, others: [] }, 'hidden until chosen');
  for (const who of ['nora', 'ada']) assert.throws(() => c.run(who, 'share_land_outline', { parcelId: ed.parcel, shared: true }), /Only the member who recorded this land/, 'not even a steward');
  assert.throws(() => c.run('ed', 'share_land_outline', { parcelId: ed.parcel, shared: 'yes' }), /Choose whether/);
  c.run('nora', 'share_land_outline', { parcelId: nora.parcel, shared: true });
  assert.equal(c.view('ed').sharedLand.others.length, 1);
  c.run('nora', 'share_land_outline', { parcelId: nora.parcel, shared: false });
  assert.deepEqual([c.view('ed').sharedLand.others, c.view('ed').sharedLand.hidden], [[], 1]);
  assert.equal('outlineShared' in c.s.parcels[0], false);
  assert.equal(isWorkspaceSafetyCommand(c.s, { id: 'ed' }, { op: 'share_land_outline', payload: { shared: false } }), true, 'also while the co-op is paused');
  assert.equal(isWorkspaceSafetyCommand(c.s, { id: 'ed' }, { op: 'share_land_outline', payload: { shared: true } }), false);
});

await test('SL6 SL7 others receive the outline and whether it is woods, and nothing else', () => {
  const c = coop();
  const nora = c.oldLand('nora', 'Secret Hollow', square(-40));
  c.oldLand('ed', 'Ed Ridge', square(-39.997));
  c.run('nora', 'add_woods_to_corridor', { parcelId: nora.parcel });
  c.run('nora', 'share_land_outline', { parcelId: nora.parcel, shared: true });
  const seen = c.view('ada').sharedLand;
  assert.deepEqual(seen.others, [{ ring: square(-40).coordinates[0], woods: true }]);
  assert.deepEqual([seen.total, seen.hidden], [2, 1]);
  assert.doesNotMatch(JSON.stringify(c.view('ada')), /Secret Hollow/);
  assert.deepEqual(c.view('ada').parcels, []);
  assert.match(read('components/coop-land-map.tsx'), /people may work out whose it is/, 'the history names who chose, so the screen does not promise otherwise');
  assert.deepEqual(c.view('nora').sharedLand.others, [], 'a steward has the records already');
  assert.doesNotMatch(JSON.stringify(publicWorkspace(c.s)), /-40|sharedLand|outline/i, 'the public page shows none of it');
  c.run('ada', 'block_member', { id: c.s.members.find((m) => m.userId === 'nora').id });
  assert.deepEqual([c.view('ada').sharedLand.others, c.view('ada').sharedLand.hidden], [[], 2], 'blocked: a count only');
});

await test('a post belongs to the whole co-op unless a project is chosen', () => {
  const c = coop();
  c.run('ed', 'post_update', { text: 'Saturday walk?', visibility: 'members' });
  assert.equal(c.s.updates[0].projectId, '');
  assert.throws(() => c.run('ed', 'post_update', { projectId: 'nope', text: 'x', visibility: 'members' }), /not found/i);
  assert.throws(() => c.run('ed', 'post_update', { text: 'x', visibility: 'public' }), /steward/i, 'only a steward posts publicly');
  c.run('nora', 'post_update', { text: 'Open walk Saturday', visibility: 'public' });
  assert.deepEqual(publicWorkspace(c.s).updates.map((u) => [u.text, u.projectId]), [['Open walk Saturday', '']], 'the member-only post stays inside');
});

await test('the screens use the server’s rules, and the corridor action is off with the woodland tools', () => {
  assert.match(read('app/api/workspaces/route.ts'), /data\.op === 'add_woods_to_corridor' \|\|/);
  assert.match(read('components/woodland-panel.tsx'), /'add_woods_to_corridor'/);
  assert.equal(drawnRing({ boundaries: [{ status: 'rejected', geometry: square(0) }] }), null);
  const view = { projects: [{ id: 'j', kind: 'landscape' }, { id: 'w', kind: 'woodland' }], parcels: [{ id: 'a', mine: true, projectId: 'j', name: 'A', boundaries: [{ status: 'submitted', geometry: square(0) }] }, { id: 'b', mine: true, projectId: 'w', boundaries: [{ status: 'submitted', geometry: square(0) }] }, { id: 'c', mine: false, projectId: 'j', boundaries: [{ status: 'submitted', geometry: square(0) }] }] };
  assert.deepEqual(landOutsideCorridor(view), [{ id: 'a', name: 'A' }]);
});

await test('the small drawing is to scale, north up, and refuses what it cannot draw', () => {
  const made = shapePicture(square(-40).coordinates[0], square(-39.999, 30, 0.001));
  assert.match(made.land, /^M[\d. L]+Z$/);
  assert.ok(made.band);
  const [first] = made.land.slice(1).split('L').map((p) => p.split(' ').map(Number));
  assert.ok(first[1] > made.height / 2, 'the south-west corner is at the bottom');
  for (const bad of [null, [], [[0, 0], [1, 1]], [[0, 0], [0, 0], [0, 0]], [['a', 1], [1, 2], [3, 4]]]) assert.equal(shapePicture(bad), null);
});

await test('a design of the made-up valley is for practice and is not sent for review', () => {
  assert.equal(practiceDesign({ minWidthSource: 'Design Studio setting on a fictional watershed, dendriticforest.com' }), true);
  for (const real of [undefined, {}, { minWidthSource: 'County forester, 2026' }]) assert.equal(practiceDesign(real), false);
  assert.match(read('components/woodland-map-editor.tsx'), /mode === 'layers' && practiceDesign\(draft\.params\)\) \|\|/);
});
