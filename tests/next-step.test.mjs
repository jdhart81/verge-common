// One next step (lib/next-step.mjs):
//  NS1 one step or none, from the records, in a fixed order: a first place, land, its outline, a first plan, neighbor, crew;
//  NS2 a step never names a business or a place, and names a person only when they have just joined (NS6);
//  NS6 the members already there are told when a neighbor joins; NS7 kept woods off the corridor are offered to it;
//  NS3 an archived co-op has no next step;
//  NS4 a step only opens a tab;
//  NS5 a step never opens a screen the member cannot finish.
import test from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { INVITE_STEP, JUST_JOINED_MS, inviteOpened, justJoined, markGreeted, markInviteOpened, newNeighbor, nextStep, wasGreeted } from '../lib/next-step.mjs';
import { FIRST_KINDS } from '../lib/local-helpers-view.mjs';

const member = (i) => ({ id: `m${i}`, status: 'active', name: `PRIVATE PERSON ${i}` });
const ring = [[0, 0], [0, 1], [1, 1], [0, 0]];
const bare = { id: 'p', name: 'PRIVATE FIELD', mine: true, status: 'submitted' };
const land = { ...bare, boundaries: [{ id: 'b', status: 'submitted', geometry: { type: 'Polygon', coordinates: [ring] } }] };
const helper = (kind, i) => ({ id: `h${i}`, name: `PRIVATE BUSINESS ${i}`, kind, status: 'reviewed', sourceUrl: 'https://private.example.org/' });
const full = () => ({ visibility: 'private', region: 'PRIVATE VALLEY', members: [member(1), member(2)], parcels: [land], projects: [{ id: 'j', name: 'PRIVATE PROJECT' }], fieldDesigns: [{ id: 'd', parcelId: 'p', label: 'PRIVATE PLAN' }], helpers: FIRST_KINDS.map(helper), helpRequests: [] });

await test('NS1 the steps come in order: place, land, outline, plan, neighbor, crew, then none', () => {
  const view = { visibility: 'private', members: [member(1)], parcels: [], projects: [], helpers: [] };
  assert.deepEqual([nextStep(view).id, nextStep(view).tab], ['project', 'projects']);
  view.projects = [{ id: 'j' }];
  assert.deepEqual([nextStep(view).id, nextStep(view).tab], ['land', 'parcels']);
  view.parcels = [{ ...land, mine: false }, { ...land, status: 'withdrawn' }];
  assert.equal(nextStep(view).id, 'land', 'someone else\'s land and withdrawn land do not count');
  view.parcels = [bare];
  assert.deepEqual([nextStep(view).id, nextStep(view).tab], ['outline', 'monitoring']);
  view.parcels = [{ ...bare, boundaries: [{ id: 'b', status: 'rejected', geometry: { type: 'Polygon', coordinates: [ring] } }] }];
  assert.equal(nextStep(view).id, 'outline', 'a rejected outline is not an outline');
  view.parcels = [land];
  assert.deepEqual([nextStep(view).id, nextStep(view).tab], ['plan', 'design']);
  view.fieldDesigns = [{ id: 'd', parcelId: 'someone-elses' }];
  assert.equal(nextStep(view).id, 'plan', 'a plan kept for other land is not this member\'s plan');
  view.fieldDesigns = [{ id: 'd', parcelId: 'p' }];
  assert.deepEqual([nextStep(view).id, nextStep(view).tab], ['neighbor', 'members']);
  view.members = [member(1), { id: 'x', status: 'pending' }];
  assert.equal(nextStep(view).id, 'neighbor', 'a pending request is not yet a neighbor');
  view.members = [member(1), member(2)];
  assert.deepEqual([nextStep(view).id, nextStep(view).tab, nextStep(view).title], ['crew-fill', 'helpers', 'Find a land trust']);
  const done = full();
  assert.equal(nextStep(done).id, 'crew-ask');
  done.helpRequests = done.helpers.map((h, i) => ({ id: `r${i}`, helperId: h.id, status: 'asked', updatedAt: i }));
  assert.equal(nextStep(done), null);
});

await test('NS5 no step opens a screen the member cannot finish', () => {
  // land is recorded under a place: with no place the land step is not offered, to anyone
  for (const parcels of [[], [{ ...land, mine: false }]]) assert.equal(nextStep({ visibility: 'private', members: [member(1)], parcels, projects: [], helpers: [] }).id, 'project');
  // a plan needs an outline: the plan step never comes before one
  assert.notEqual(nextStep({ visibility: 'private', members: [member(1)], parcels: [bare], projects: [{ id: 'j' }], helpers: [] }).id, 'plan');
  // the parcels screen says so too, and a steward is not offered a review of their own record
  const app = readFileSync(new URL('../components/network-app.tsx', import.meta.url), 'utf8');
  assert.match(app, /!state\.projects\.length && \(\s*<div className="notice" data-needs-place>/);
  assert.match(app, /steward && !p\.mine && p\.status === 'submitted'/);
});

await test('NS2 no step names a person, a business or a place', () => {
  const views = [full(), { ...full(), helpers: [] }, { ...full(), projects: [] }, { ...full(), members: [member(1)] }, { ...full(), parcels: [] }];
  for (const view of views) {
    const step = nextStep(view);
    assert.deepEqual(Object.keys(step).sort(), ['button', 'detail', 'id', 'tab', 'title']);
    assert.doesNotMatch(JSON.stringify(step), /PRIVATE|example\.org/);
  }
});

await test('NS3 NS4 an archived co-op has no step, and reading a step changes nothing', () => {
  assert.equal(nextStep({ ...full(), helpers: [], visibility: 'archived' }), null);
  assert.equal(nextStep(undefined), null);
  const view = { ...full(), helpers: [] };
  const before = JSON.stringify(view);
  nextStep(view, { steward: true });
  assert.equal(JSON.stringify(view), before);
});

await test('WJ1 right after joining a public co-op, the next step is to invite the neighbors next to your land', () => {
  const now = Date.parse('2026-12-11T12:00:00Z');
  const me = { id: 'm1', status: 'active', isYou: true, joinedAt: now - 60_000, approvedAt: now - 60_000, name: 'PRIVATE PERSON' };
  const view = { visibility: 'public', region: 'PRIVATE VALLEY', members: [me, member(2), { id: 'x', status: 'pending' }], parcels: [{ id: 'p1', mine: true, status: 'recorded', boundaries: [] }], projects: [{ id: 'j', name: 'PRIVATE PROJECT' }], helpers: [] };
  // a new member with no land of their own adds it first (NL5, VG2)
  assert.notEqual(nextStep({ ...view, parcels: [] }, { now })?.id, 'invite');
  assert.notEqual(nextStep({ ...view, parcels: [{ id: 'p2', mine: false, status: 'recorded' }] }, { now })?.id, 'invite');
  assert.notEqual(nextStep({ ...view, parcels: [{ id: 'p1', mine: true, status: 'withdrawn' }] }, { now })?.id, 'invite');
  const step = nextStep(view, { now });
  assert.deepEqual(step, { ...INVITE_STEP });
  assert.equal(step.title, 'Invite the neighbors next to your land');
  assert.equal(step.tab, 'members', 'it opens the Bring in a neighbor card');
  assert.doesNotMatch(JSON.stringify(step), /PRIVATE/, 'NS2');
  // NS1 order: a steward's waiting request comes first; land comes after the invite step
  assert.equal(nextStep(view, { now, steward: true }).id, 'request');
  // only right after joining, only in a public co-op, and not once opened here
  assert.notEqual(nextStep(view, { now: now + JUST_JOINED_MS })?.id, 'invite');
  assert.notEqual(nextStep({ ...view, visibility: 'private' }, { now })?.id, 'invite');
  // GS5: a founder who started a public co-op with their own land is the first to invite
  assert.equal(nextStep(view, { now, isOwner: true })?.id, 'invite');
  assert.notEqual(nextStep(view, { now, inviteOpened: true })?.id, 'invite');
  assert.notEqual(nextStep({ ...view, members: [{ ...me, status: 'pending' }] }, { now })?.id, 'invite');
  assert.equal(nextStep({ ...view, visibility: 'archived' }, { now }), null);
  assert.equal(justJoined({ ...view, members: [{ ...me, approvedAt: undefined, joinedAt: now - 1000 }] }, { now }), true, 'an open join uses joinedAt');
  // NS4: following it records nothing in the co-op; this browser only remembers it showed the card
  const store = new Map();
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  assert.equal(inviteOpened(storage, 'c1'), false);
  markInviteOpened(storage, 'c1');
  assert.equal(inviteOpened(storage, 'c1'), true);
  assert.equal(inviteOpened(storage, 'c2'), false);
  const broken = { getItem: () => { throw new Error('no storage'); }, setItem: () => { throw new Error('no storage'); } };
  assert.equal(inviteOpened(broken, 'c1'), false);
  assert.doesNotThrow(() => markInviteOpened(broken, 'c1'));
  const card = readFileSync(new URL('../components/invite-neighbor.tsx', import.meta.url), 'utf8');
  assert.match(card, /markInviteOpened\(localStore\(\), coopId\)/);
});

await test('NS6 when a neighbor joins, the members already there are told, once each', () => {
  const now = Date.parse('2026-12-24T12:00:00Z');
  const me = { id: 'm1', status: 'active', isYou: true, joinedAt: now - 9_000_000, name: 'Nora' };
  const ed = { id: 'm2', status: 'active', isYou: false, joinedAt: now - 60_000, name: 'Ed' };
  const view = { ...full(), members: [me, ed] };
  const step = nextStep(view, { now });
  assert.deepEqual([step.id, step.tab, step.memberId, step.title], ['welcome', 'community', 'm2', 'Ed joined your co-op']);
  // the newcomer is not told about members who were there first, nor about themselves
  assert.equal(newNeighbor({ members: [{ ...me, isYou: false }, { ...ed, isYou: true }] }, { now }), null);
  // not pending, not blocked, not after three days, not once greeted in this browser
  assert.equal(newNeighbor({ members: [me, { ...ed, status: 'pending' }] }, { now }), null);
  assert.equal(newNeighbor({ ...view, blocks: [{ memberId: 'm2' }] }, { now }), null);
  assert.equal(newNeighbor(view, { now: now + JUST_JOINED_MS }), null);
  const m = new Map(), store = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
  markGreeted(store, 'c1', 'm2');
  assert.equal(nextStep(view, { now, greeted: wasGreeted(store, 'c1') })?.id === 'welcome', false);
  assert.equal(wasGreeted(store, 'c2')('m2'), false);
  assert.equal(wasGreeted({ getItem() { throw new Error('no storage'); } }, 'c1')('m2'), false);
  assert.doesNotThrow(() => markGreeted(null, 'c1', 'm2'));
  // a waiting request still comes first, and an archived co-op has no step
  assert.equal(nextStep({ ...view, members: [me, ed, { id: 'x', status: 'pending' }] }, { now, steward: true }).id, 'request');
  assert.equal(nextStep({ ...view, visibility: 'archived' }, { now }), null);
});

await test('NS7 kept woods outside the corridor are offered to it, only where the tools are on', () => {
  const view = { ...full(), projects: [{ id: 'j', kind: 'landscape' }], parcels: [{ ...land, projectId: 'j', boundaries: [{ id: 'b', status: 'submitted', geometry: { type: 'Polygon', coordinates: [[[0, 0], [0, 1], [1, 1], [0, 0]]] } }] }], fieldDesigns: [{ id: 'd', parcelId: 'p', kind: 'woods-corridor' }] };
  assert.deepEqual([nextStep(view, { woodland: true }).id, nextStep(view, { woodland: true }).tab], ['woods', 'woodland']);
  assert.notEqual(nextStep(view)?.id, 'woods');
  assert.notEqual(nextStep({ ...view, projects: [{ id: 'j', kind: 'woodland' }] }, { woodland: true })?.id, 'woods');
  assert.notEqual(nextStep({ ...view, fieldDesigns: [{ id: 'd', parcelId: 'p', kind: 'hedge' }] }, { woodland: true })?.id, 'woods');
});
