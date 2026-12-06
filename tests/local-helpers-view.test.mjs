// The "Make it last" screen (lib/local-helpers-view.mjs):
//  MS1 always carries the notice; helpers are ordered by kind, then name, and by nothing else;
//  MS2 members see reviewed helpers; a waiting suggestion is shown apart and a steward may review only another member's;
//  MS3 "I asked" offers only the land the viewer recorded;
//  MS4 a contact link is built only from the listing's public details and carries nothing else;
//  MS5 an empty directory names the kinds a co-op usually needs first, never a business;
//  MS6 the crew is five seats; only a reviewed helper fills one, and progress counts real records;
//  MS7 the next step names a kind, never a business; a seat with several helpers shows how many.
import test from 'node:test';
import assert from 'node:assert/strict';
import { newWorkspace, applyCommand, memberView } from '../lib/network.mjs';
import { HELPER_KINDS, HELPER_NOTICE } from '../lib/local-helpers.mjs';
import { FIRST_KINDS, contactLinks, helpersScreen } from '../lib/local-helpers-view.mjs';

function coop() {
  let s = newWorkspace({ name: 'Test conservation co-op', region: 'Test region', summary: 'Synthetic test only', displayName: 'Founding steward' }, { id: 'owner' }, 1, 'coop');
  let n = 1;
  const run = (op, payload = {}, actor = 'owner') => { s = applyCommand(s, { id: actor }, { op, payload }, 100 + n, `id-${n++}`); return s.audit.at(-1).id; };
  run('update_coop', { name: s.name, region: s.region, summary: s.summary, visibility: 'public' });
  for (const who of ['second', 'member']) run('member_status', { id: run('request_membership', { name: who }, who), status: 'active' });
  run('member_role', { id: s.members.find((m) => m.userId === 'second').id, role: 'steward' });
  const listing = (name, kind, extra = {}) => ({ name, kind, about: `${name} about`, serves: 'Test county', sourceUrl: `https://${name.toLowerCase().replace(/[^a-z]/g, '')}.example.org/about`, ...extra });
  const list = (name, kind, extra, by = 'owner') => { const id = run('suggest_helper', listing(name, kind, extra), by); run('review_helper', { id, decision: 'approve' }, by === 'second' ? 'owner' : 'second'); return id; };
  const screen = (who) => { const v = memberView(s, who); return helpersScreen(v.state, { steward: v.role === 'steward' }); };
  return { get s() { return s; }, set s(v) { s = v; }, run, listing, list, screen };
}

await test('MS1 the notice is always there and helpers are ordered by kind, then name', () => {
  const f = coop();
  assert.equal(f.screen('member').notice, HELPER_NOTICE);
  f.list('Zeta Surveying', 'surveyor');
  f.list('birch Land Trust', 'land_trust');
  f.list('Alder Land Trust', 'land_trust');
  f.list('Maple Forestry', 'forester');
  const screen = f.screen('member');
  assert.equal(screen.notice, HELPER_NOTICE);
  assert.deepEqual(screen.groups.map((g) => g.kind), ['land_trust', 'forester', 'surveyor']);
  assert.deepEqual(screen.groups[0].helpers.map((h) => h.name), ['Alder Land Trust', 'birch Land Trust']);
  assert.deepEqual(screen.groups.map((g) => g.kind), HELPER_KINDS.filter((k) => screen.groups.some((g) => g.kind === k)));
  for (const helper of screen.groups.flatMap((g) => g.helpers)) for (const key of ['rating', 'rank', 'featured', 'score']) assert.equal(key in helper, false);
  assert.equal(screen.empty, false);
});

await test('MS2 a waiting suggestion is apart from the directory, and a steward reviews only another member\'s', () => {
  const f = coop();
  const id = f.run('suggest_helper', f.listing('Maple Forestry', 'forester'), 'member');
  f.run('suggest_helper', f.listing('Owner Nursery', 'nursery'));
  assert.deepEqual(f.screen('member').groups, []);
  assert.deepEqual(f.screen('member').waiting.map((h) => [h.name, h.canReview]), [['Maple Forestry', false]], 'a member sees only their own waiting suggestion');
  assert.deepEqual(f.screen('owner').waiting.map((h) => [h.name, h.canReview]), [['Maple Forestry', true], ['Owner Nursery', false]]);
  assert.deepEqual(f.screen('second').waiting.map((h) => [h.name, h.canReview]), [['Maple Forestry', true], ['Owner Nursery', true]]);
  f.run('review_helper', { id, decision: 'approve' }, 'second');
  assert.deepEqual(f.screen('member').groups.map((g) => g.helpers.map((h) => h.name)), [['Maple Forestry']]);
  assert.deepEqual(f.screen('member').waiting, []);
});

await test('MS3 "I asked" offers only the viewer\'s own land, and a request shows only to the member who made it', () => {
  const f = coop();
  const helperId = f.list('Maple Forestry', 'forester', { email: 'office@maple.example.org' });
  const state = structuredClone(f.s);
  state.parcels = [
    { id: 'mine', name: 'Back field', createdBy: 'member', status: 'active' },
    { id: 'gone', name: 'Sold lot', createdBy: 'member', status: 'withdrawn' },
    { id: 'theirs', name: 'Owner woods', createdBy: 'owner', status: 'active' },
    { id: 'unnamed', createdBy: 'member', status: 'active' },
  ];
  f.s = state;
  assert.deepEqual(f.screen('member').myParcels, [{ id: 'mine', name: 'Back field' }, { id: 'unnamed', name: 'Unnamed land' }]);
  assert.deepEqual(f.screen('owner').myParcels, [{ id: 'theirs', name: 'Owner woods' }]);
  assert.throws(() => f.run('ask_helper', { helperId, parcelId: 'theirs', about: 'x' }, 'member'), /Only the member who recorded/);
  const requestId = f.run('ask_helper', { helperId, parcelId: 'mine', about: 'A plan for the back field' }, 'member');
  const [request] = f.screen('member').requests;
  assert.deepEqual([request.helperName, request.kindLabel, request.parcelName, request.statusLabel, request.about], ['Maple Forestry', 'Forester', 'Back field', 'Asked', 'A plan for the back field']);
  assert.deepEqual(f.screen('owner').requests, []);
  assert.deepEqual(f.screen('second').requests, []);
  f.run('update_help_request', { id: requestId, status: 'hired' }, 'member');
  assert.equal(f.screen('member').requests[0].statusLabel, 'Hired');
  f.run('remove_helper', { id: helperId });
  assert.deepEqual([f.screen('member').requests[0].helperName, f.screen('member').requests[0].contact], ['A helper no longer listed', []]);
});

await test('MS4 contact links come from the public details alone', () => {
  const helper = { website: 'https://www.maple.example.org/', email: 'office@maple.example.org', phone: '+1 (555) 010-0000', sourceUrl: 'https://maple.example.org/about', parcelId: 'p', about: 'x' };
  assert.deepEqual(contactLinks(helper), [
    { kind: 'website', label: 'maple.example.org', href: 'https://www.maple.example.org/' },
    { kind: 'email', label: 'office@maple.example.org', href: 'mailto:office@maple.example.org' },
    { kind: 'phone', label: '+1 (555) 010-0000', href: 'tel:+15550100000' },
  ]);
  assert.deepEqual(contactLinks({ website: null, email: null, phone: null }), []);
  assert.deepEqual(contactLinks(undefined), []);
  const f = coop();
  const helperId = f.list('Maple Forestry', 'forester', { email: 'office@maple.example.org', website: 'https://maple.example.org/' });
  const state = structuredClone(f.s);
  state.parcels = [{ id: 'mine', name: 'Secret back field', createdBy: 'member', status: 'active' }];
  f.s = state;
  f.run('ask_helper', { helperId, parcelId: 'mine', about: 'Private note about the back field' }, 'member');
  const screen = f.screen('member');
  const hrefs = [...screen.groups.flatMap((g) => g.helpers.flatMap((h) => h.contact)), ...screen.requests.flatMap((r) => r.contact)].map((l) => l.href);
  assert.deepEqual([...new Set(hrefs)].sort((a, b) => a.localeCompare(b)), ['https://maple.example.org/', 'mailto:office@maple.example.org']);
  for (const href of hrefs) assert.doesNotMatch(href, /Secret|Private|subject=|body=|\?/);
});

await test('MS5 an empty directory names kinds to look for first, and they drop off as the co-op lists them', () => {
  const f = coop();
  const empty = f.screen('member');
  assert.equal(empty.empty, true);
  assert.deepEqual(empty.firstKinds.map((k) => k.kind), FIRST_KINDS);
  for (const first of empty.firstKinds) { assert.ok(first.label); assert.ok(first.reason); assert.equal('name' in first, false); }
  f.list('Alder Land Trust', 'land_trust');
  assert.deepEqual(f.screen('member').firstKinds.map((k) => k.kind), FIRST_KINDS.filter((k) => k !== 'land_trust'));
  assert.equal(f.screen('member').kinds.length, HELPER_KINDS.length);
  assert.deepEqual(f.screen('member').statuses.map((s) => s.status), ['asked', 'in_touch', 'hired', 'closed']);
});

await test('MS6 the crew is five seats, and only a reviewed helper fills one', () => {
  const f = coop();
  let screen = f.screen('member');
  assert.deepEqual(screen.crew.map((seat) => seat.kind), FIRST_KINDS);
  assert.deepEqual([screen.seatsFilled, screen.seatsTotal], [0, 5]);
  assert.ok(screen.crew.every((seat) => !seat.filled && seat.caption === 'Open seat' && seat.badge === ''));
  const waiting = f.run('suggest_helper', f.listing('Maple Forestry', 'forester'), 'member');
  assert.equal(f.screen('member').seatsFilled, 0, 'a waiting suggestion fills no seat');
  assert.equal(f.screen('owner').seatsFilled, 0);
  f.run('review_helper', { id: waiting, decision: 'approve' }, 'second');
  f.list('Alder Land Trust', 'land_trust');
  f.list('Oak Nursery', 'nursery');
  screen = f.screen('member');
  assert.equal(screen.seatsFilled, 2, 'a nursery is on the crew but has no seat');
  assert.deepEqual(screen.crew.filter((seat) => seat.filled).map((seat) => [seat.kind, seat.badge, seat.caption]), [['land_trust', 'AL', 'Alder Land Trust'], ['forester', 'MF', 'Maple Forestry']]);
  assert.deepEqual(screen.others.map((group) => group.kind), ['nursery']);
  f.run('review_helper', { id: f.run('suggest_helper', f.listing('Rejected Trust', 'land_trust', { sourceUrl: 'https://rejected.example.org/' }), 'member'), decision: 'reject' }, 'second');
  assert.equal(f.screen('member').crew[0].count, 1, 'a rejected suggestion fills nothing');
});

await test('MS7 the next step names a kind, and a seat with several helpers shows a count, not one of them', () => {
  const f = coop();
  assert.deepEqual(f.screen('member').nextStep, { action: 'fill', kind: 'land_trust', title: 'Find a land trust', detail: 'A land trust holds and looks after an easement.', button: 'Add one' });
  f.list('Zeta Land Trust', 'land_trust');
  f.list('Alder Land Trust', 'land_trust');
  let screen = f.screen('member');
  assert.deepEqual([screen.crew[0].badge, screen.crew[0].caption], ['2', '2 listed']);
  assert.equal(screen.nextStep.kind, 'forester');
  f.list('Maple Forestry', 'forester');
  f.list('Winooski District', 'conservation_district');
  assert.deepEqual([f.screen('member').nextStep.title, f.screen('member').nextStep.detail], ['Find an attorney', 'An attorney records an easement or covenant on the deed.']);
  f.list('Birch Law', 'attorney');
  const surveyor = f.list('Cedar Surveying', 'surveyor');
  screen = f.screen('member');
  assert.equal(screen.seatsFilled, 5);
  assert.deepEqual([screen.nextStep.action, screen.nextStep.kind, screen.nextStep.title], ['ask', 'land_trust', 'Talk to a land trust about your land']);
  for (const text of [screen.nextStep.title, screen.nextStep.detail, screen.nextStep.button]) assert.doesNotMatch(text, /Zeta|Alder|Maple|Winooski|Birch|Cedar/);
  for (const kind of FIRST_KINDS) f.run('ask_helper', { helperId: f.s.helpers.find((h) => h.kind === kind).id, about: '' }, 'member');
  assert.equal(f.screen('member').nextStep, null, 'nothing left to prompt once every seat has been asked');
  assert.equal(f.screen('owner').nextStep.action, 'ask', 'another member has their own next step');
  assert.ok(surveyor);
});
