import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { applyCommand, memberView, newWorkspace, publicWorkspace } from '../lib/network.mjs';
import { MARK_LIMITS, knownTogether } from '../lib/living-valley.mjs';
import { shownParts } from '../lib/open-part.mjs';
import { isWorkspaceSafetyCommand } from '../lib/workspace-capacity.mjs';
import { exampleLand, exampleValley } from './helpers/example-valley.mjs';

const NOW = 1_800_000_000_000, ana = { id: 'ana' }, plan = exampleValley();
const run = (s, user, op, payload, context) => applyCommand(s, user, { op, payload }, NOW, randomUUID(), context);
function coop() {
  let s = newWorkspace({ name: 'Example Woods', region: 'A valley', summary: 'Neighbors', displayName: 'Ana' }, ana, NOW, randomUUID());
  s = run(s, ana, 'update_coop', { name: 'Example Woods', region: 'A valley', summary: 'Neighbors', visibility: 'public' });
  return run(s, ana, 'create_project', { name: 'Corridor', summary: 'Woods', region: 'A valley', kind: 'woodland', visibility: 'members' });
}
function owner(s, id) {
  const user = { id };
  if (id !== 'ana') { s = run(s, user, 'request_membership', { name: id }); if (s.members.at(-1).status !== 'active') s = run(s, ana, 'member_status', { id: s.members.at(-1).id, status: 'active' }); }
  s = run(s, user, 'record_parcel', { name: `${id} woods`, projectId: s.projects[0].id, landReference: 'Self', areaSquareMetres: 100000, consentReference: 'Self' });
  const land = s.parcels.at(-1).id;
  s = run(s, user, 'save_boundary', { parcelId: land, geometry: { type: 'Polygon', coordinates: [[...exampleLand, exampleLand[0]]] }, consentReference: 'Self', externalSearchAllowed: false });
  s = run(s, user, 'set_open_part', { parcelId: land }, { openPart: { outline: s.parcels.at(-1).boundaries.at(-1).id, plan: plan.slug, version: plan.version, picks: [0], areaM2: 9000, ofM2: 60000 } });
  return { s, land, user };
}
const middle = [0, 1].map((k) => exampleLand.reduce((t, p) => t + p[k], 0) / exampleLand.length);

await test('LV1 a steward starts it, and the place never leaves the record', () => {
  let { s } = owner(coop(), 'ben');
  assert.throws(() => run(s, { id: 'ben' }, 'start_living_valley', { place: [-72.6, 44.5] }), /steward/i);
  assert.throws(() => run(s, ana, 'start_living_valley', { place: [-112, 46] }), /Vermont/);
  s = run(s, ana, 'start_living_valley', { place: [-72.59412, 44.51777], town: 'Elmore' });
  assert.deepEqual(s.livingValley, { place: [-72.59, 44.52], at: NOW, town: 'Elmore' });
  for (const view of [memberView(s, 'ben').state, memberView(s, 'ana').state, publicWorkspace(s)]) assert.doesNotMatch(JSON.stringify(view), /44\.52|Elmore/);
  assert.equal(run(s, ana, 'start_living_valley', { clear: true }).livingValley, undefined);
});
await test('OP7 showing a part is a yes of its own, can be taken back, and shows nothing below three', () => {
  let made = owner(coop(), 'ben'), s = made.s;
  const ben = made;
  assert.equal(s.openParts[0].shown, undefined, 'never assumed');
  assert.throws(() => run(s, ana, 'show_open_part', { parcelId: ben.land, show: true }), /Only the member/);
  assert.throws(() => run(s, ben.user, 'show_open_part', { parcelId: ben.land }), /yes or no/);
  s = run(s, ben.user, 'show_open_part', { parcelId: ben.land, show: true });
  for (const id of ['cy', 'dee']) { made = owner(s, id); s = made.s; assert.deepEqual(shownParts(s, plan), { neighbors: 0, parts: [] }); s = run(s, made.user, 'show_open_part', { parcelId: made.land, show: true }); }
  assert.equal(shownParts(s, plan).neighbors, 3);
  const off = { op: 'show_open_part', payload: { parcelId: ben.land, show: false } };
  assert.equal(isWorkspaceSafetyCommand(s, ben.user, off), true, 'taking it back works in a full co-op');
  assert.equal(shownParts(run(s, ben.user, off.op, off.payload), plan).neighbors, 0);
  const again = run(s, ben.user, 'set_open_part', { parcelId: ben.land }, { openPart: { outline: s.parcels.find((p) => p.id === ben.land).boundaries.at(-1).id, plan: plan.slug, version: plan.version, picks: [1], areaM2: 1, ofM2: 2 } });
  assert.equal(shownParts(again, plan).neighbors, 3, 'a changed part keeps its owner’s yes');
});
await test('LV2 to LV4 marks: only on your own land, seen as the land is, told only as counts, gone with the land', () => {
  let made = owner(coop(), 'ben'), s = made.s;
  const ben = made;
  const mark = (user, land, kind = 'oldtrees', place = middle) => run(s, user, 'set_valley_mark', { parcelId: land, kind, place });
  assert.throws(() => mark(ana, ben.land), /only land you recorded/);
  assert.throws(() => mark(ben.user, ben.land, 'owner'), /Choose what/);
  assert.throws(() => mark(ben.user, ben.land, 'toString'), /Choose what/);
  assert.throws(() => mark(ben.user, ben.land, 'wet', [0, 0]), /inside your own land/);
  s = mark(ben.user, ben.land);
  made = owner(s, 'cy'); s = made.s;
  assert.equal(memberView(s, 'cy').state.valleyMarks, undefined);
  assert.equal(memberView(s, 'ana').state.valleyMarks.length, 1);
  assert.equal(memberView(s, 'ben').state.valleyMarks.length, 1);
  assert.doesNotMatch(JSON.stringify(publicWorkspace(s)), /oldtrees/);
  assert.throws(() => run(s, made.user, 'set_valley_mark', { remove: s.valleyMarks[0].id }), /not yours/);
  s = run(s, ben.user, 'show_open_part', { parcelId: ben.land, show: true });
  assert.deepEqual(knownTogether(s, plan), []);
  s = run(s, made.user, 'show_open_part', { parcelId: made.land, show: true });
  made = owner(s, 'dee'); s = run(made.s, made.user, 'show_open_part', { parcelId: made.land, show: true });
  assert.deepEqual(knownTogether(s, plan), [{ kind: 'oldtrees', count: 1 }]);
  const gone = run(s, ben.user, 'withdraw_parcel', { parcelId: ben.land, reason: 'Sold' });
  assert.equal(gone.valleyMarks, undefined);
  s = structuredClone(s); s.valleyMarks = Array.from({ length: MARK_LIMITS.perLand }, (_, i) => ({ ...s.valleyMarks[0], id: String(i) }));
  assert.throws(() => mark(ben.user, ben.land), /can have/);
});
await test('LV5 only a steward opens the town page, and closing it always works', () => {
  const made = owner(coop(), 'ben'), { user } = made;
  let { s } = made;
  assert.throws(() => run(s, user, 'open_town_page', { open: true }), /steward/i);
  s = run(s, ana, 'open_town_page', { open: true });
  assert.deepEqual(s.townPage, { at: NOW });
  assert.equal(isWorkspaceSafetyCommand(s, ana, { op: 'open_town_page', payload: { open: false } }), true);
  assert.equal(run(s, ana, 'open_town_page', { open: false }).townPage, undefined);
});
