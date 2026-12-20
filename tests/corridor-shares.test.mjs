// Member-pool shares drafted from the corridor each member's land carries. Invariants EA1 to EA6 in lib/corridor-shares.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { corridorShareDraft, corridorShareBasis, rowsWithMembers, CORRIDOR_SHARE_NOTE } from '../lib/corridor-shares.mjs';
import { allocateCents } from '../lib/allocation.mjs';
import { runSpineAnalysis } from '../lib/woodland-spine-run.mjs';
import { woodlandAnalysis, clearAnalysisCache } from '../server/woodland-analysis.mjs';
import { NOW, spineCoop, reviewWatershedLayers, member } from './woodland-spine-fixture.mjs';

const read = (name) => readFileSync(new URL(name, import.meta.url), 'utf8');
const members = [
  { id: 'm-a', userId: 'u-a', name: 'Ada', status: 'active' },
  { id: 'm-b', userId: 'u-b', name: 'Bo', status: 'active' },
  { id: 'm-c', userId: 'u-c', name: 'Cy', status: 'active' },
  { id: 'm-d', userId: 'u-d', name: 'Di', status: 'pending' },
];
const parcels = [
  { id: 'p1', name: 'North lot', createdBy: 'u-a' },
  { id: 'p2', name: 'South lot', createdBy: 'u-a' },
  { id: 'p3', name: 'Mill lot', createdBy: 'u-b' },
  { id: 'p4', name: 'Hill lot', createdBy: 'u-b' },
  { id: 'p5', name: 'Guest lot', createdBy: 'u-d' },
  { id: 'p6', name: 'Gone lot', createdBy: 'u-z' },
];
// Hand-checkable: Ada 3 ha + 1 ha = 4 ha, Bo 2 ha counted (his other lot has no consent), Cy none.
const bare = [
  { parcel: 'p1', consent: 'covered', keptM2: 30_000 },
  { parcel: 'p2', consent: 'covered', keptM2: 10_000 },
  { parcel: 'p3', consent: 'covered', keptM2: 20_000 },
  { parcel: 'p4', consent: 'none', keptM2: 50_000 },
  { parcel: 'p5', consent: 'covered', keptM2: 7_000 },
  { parcel: 'p6', consent: 'covered', keptM2: 9_000 },
];
// As the server gives them to a steward: each row names the member who recorded the woodlot.
const rows = rowsWithMembers(bare, parcels, members);
const owned = (figures) => rowsWithMembers(figures.map((k, i) => ({ parcel: ['p1', 'p3', 'px'][i], consent: 'covered', keptM2: k })), [...parcels, { id: 'px', name: 'X', createdBy: 'u-c' }], members);

await test('EA1/EA2/EA3 hectares kept on consented woodlots, summed to the member who recorded them', () => {
  const d = corridorShareDraft(rows, parcels, members);
  assert.equal(d.status, 'ok');
  assert.equal(d.totalHa, 6);
  assert.deepEqual(d.members, [
    { id: 'm-a', name: 'Ada', keptHa: 4, woodlots: 2, shareBps: 6667 },
    { id: 'm-b', name: 'Bo', keptHa: 2, woodlots: 1, shareBps: 3333 },
    { id: 'm-c', name: 'Cy', keptHa: 0, woodlots: 0, shareBps: 0 },
  ]);
  // No consent: listed with its hectares, counted as nothing.
  assert.deepEqual(d.uncommitted, [{ parcel: 'p4', name: 'Hill lot', keptHa: 5 }]);
  // Recorded by someone who is not an active member: listed apart, in no one's share.
  assert.deepEqual(d.unowned, [{ parcel: 'p5', name: 'Guest lot', keptHa: 0.7 }, { parcel: 'p6', name: 'Gone lot', keptHa: 0.9 }]);
  // The recording member is named by member id, never an account id; a pending or departed recorder gives null.
  assert.deepEqual(rows.map((r) => r.member), ['m-a', 'm-a', 'm-b', 'm-b', null, null]);
  assert.ok(!JSON.stringify(rows).includes('u-a'));
  // Only kept ground and consent are read: any other field of a row changes nothing.
  const noisy = rows.map((r) => ({ ...r, areaM2: 1e9, spineM2: 5, workingM2: 1e8, share: 0.9, band: 'above', changes: ['x'], planHa: 99 }));
  assert.deepEqual(corridorShareDraft(noisy, parcels, members), d);
  // The module reads nothing about the plan or an owner's position on it.
  const source = read('../lib/corridor-shares.mjs').split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
  assert.ok(!/nodeChanges|planHa|landscape\(|changes\b(?!\.)/.test(source.replace(/landscape plan/g, '')));
});

await test('EA4 whole basis points that total exactly 10,000; every active member has a row', () => {
  const d = corridorShareDraft(rows, parcels, members);
  assert.equal(d.members.reduce((a, m) => a + m.shareBps, 0), 10000);
  assert.deepEqual(d.members.map((m) => m.id), ['m-a', 'm-b', 'm-c']);
  // The charter's own arithmetic accepts it as it stands.
  assert.doesNotThrow(() => allocateCents(123_457, d.members, 1500, 1000));
  // Three equal members: 3334, 3333, 3333, the odd point to the lower id.
  const equal = corridorShareDraft(owned([1000, 1000, 1000]), parcels, members);
  assert.deepEqual(equal.members.map((m) => m.shareBps), [3334, 3333, 3333]);
  // Awkward figures still total exactly.
  for (const figures of [[1, 1, 1], [7, 11, 13], [999_999, 1, 1], [123_456, 654_321, 77]]) {
    const r = corridorShareDraft(owned(figures), parcels, members);
    assert.equal(r.members.reduce((a, m) => a + m.shareBps, 0), 10000, figures.join());
    assert.ok(r.members.every((m) => Number.isInteger(m.shareBps) && m.shareBps >= 0));
  }
  // Nothing to draft from: no draft, and the reason is said.
  const none = corridorShareDraft(rows.map((r) => ({ ...r, consent: 'none' })), parcels, members);
  assert.equal(none.status, 'none');
  assert.match(none.reason, /nothing to draft shares from/);
  assert.equal(none.members.length, 3);
  assert.ok(none.members.every((m) => m.shareBps === 0));
  assert.equal(corridorShareDraft(rows, parcels, []).status, 'none');
  assert.equal(corridorShareDraft(null, null, members).status, 'none');
  // A broken figure counts as nothing, never as a share.
  const broken = corridorShareDraft(rowsWithMembers([{ parcel: 'p1', consent: 'covered', keptM2: NaN }, { parcel: 'p3', consent: 'covered', keptM2: -5 }, { parcel: 'p2', consent: 'covered', keptM2: 100 }], parcels, members), parcels, members);
  assert.deepEqual(broken.members.map((m) => m.shareBps), [10000, 0, 0]);
});

await test('EA5 it is a draft: it fills the form, a steward may change it, and only a vote adopts', () => {
  assert.match(CORRIDOR_SHARE_NOTE, /change any figure before you open the vote/);
  assert.match(CORRIDOR_SHARE_NOTE, /Nothing is adopted until the members vote/);
  assert.match(CORRIDOR_SHARE_NOTE, /moves no money and certifies no credit/);
  const screen = read('../components/corridor-share-draft.tsx');
  assert.ok(!/mutate\(|propose_charter/.test(screen), 'the draft screen sends no command');
  assert.equal(screen.match(/fetch\(/g).length, 1);
  assert.match(screen, /kind: 'shares'/);
  // The only command stays the existing proposal, sent by the form the steward submits.
  const app = read('../components/network-app.tsx');
  assert.equal(app.match(/mutate\('propose_charter'/g).length, 1);
});

await test('EA6 the basis travels with the proposal', () => {
  const d = corridorShareDraft(rows, parcels, members);
  const text = corridorShareBasis(d, { projectName: 'Mill Brook woods', layersVersionId: 'abcdef1234567890', day: '2026-12-20' });
  assert.match(text, /in "Mill Brook woods": hectares of reviewed retained corridor and core area on woodlots with a current reviewed consent \(reviewed layers abcdef12, worked out 2026-12-20\)/);
  assert.match(text, /Ada: 4\.00 ha on 2 woodlots, 66\.67%\./);
  assert.match(text, /Bo: 2\.00 ha on 1 woodlot, 33\.33%\./);
  assert.match(text, /Cy: 0\.00 ha on 0 woodlots, 0\.00%\./);
  assert.match(text, /Total counted: 6\.00 ha\./);
  assert.match(text, /Not counted, no current reviewed consent: 1 woodlot\./);
  assert.match(text, /Not counted, recorded by someone who is not an active member: 2 woodlots\./);
  assert.match(text, /stays protected whatever position that member takes on the landscape plan, and the share does not change with that position/);
  assert.ok(text.length < 4000);
});

await test('on the watershed fixture: the engine’s kept ground becomes shares, and an owner’s position on the plan changes none', async () => {
  const f = spineCoop({ consents: true });
  reviewWatershedLayers(f);
  const options = { enabled: true, runner: { run: async (k, i) => runSpineAnalysis(k, i) }, now: NOW };
  const steward = f.s.members[0].userId;
  clearAnalysisCache();
  const shares = await woodlandAnalysis(f.s, steward, { projectId: f.project, kind: 'shares' }, options);
  const d = corridorShareDraft(shares.result.parcels, f.s.parcels, f.s.members);
  assert.equal(d.status, 'ok');
  assert.equal(d.members.reduce((a, m) => a + m.shareBps, 0), 10000);
  const covered = shares.result.parcels.filter((r) => r.consent === 'covered');
  assert.equal(d.uncommitted.length, shares.result.parcels.length - covered.length);
  assert.ok(Math.abs(d.totalHa - covered.reduce((a, r) => a + r.keptM2, 0) / 10000) < 0.01);
  // The member leaves a branch off their own woodlot: the shares analysis, and so the draft, are unchanged.
  clearAnalysisCache();
  const plan = await woodlandAnalysis(f.s, member.id, { projectId: f.project, kind: 'landscape' }, options);
  const row = plan.result.parcels.find((p) => p.branches.length);
  f.run('set_node_change', { parcelId: row.id, branch: row.branches[0], off: true }, member);
  clearAnalysisCache();
  const after = await woodlandAnalysis(f.s, steward, { projectId: f.project, kind: 'shares' }, options);
  assert.deepEqual(corridorShareDraft(after.result.parcels, f.s.parcels, f.s.members), d);
  // The steward's rows name members by member id; no account id is in them.
  const ids = new Set(f.s.members.map((m) => m.id));
  assert.ok(shares.result.parcels.every((r) => r.member === null || ids.has(r.member)));
  const accounts = new Set(f.s.members.map((m) => m.userId));
  assert.ok(shares.result.parcels.every((r) => !accounts.has(r.member)));
  // A member who is not a steward gets only their own rows, without the recorder, so cannot draft.
  clearAnalysisCache();
  const asMember = await woodlandAnalysis(f.s, member.id, { projectId: f.project, kind: 'shares' }, options);
  assert.ok(asMember.result.parcels.length < shares.result.parcels.length);
  assert.ok(asMember.result.parcels.every((r) => !('member' in r)));
});
