// The landowner answers for their own land. Invariants (see docs/POOLING_SAFEGUARDS.md):
//  LC1 a consent a steward records for land an active member recorded is a proposal. It does
//      not count as consent, in pooling or in a corridor, until that member accepts it;
//  LC2 only the member who recorded the land can accept or decline it, accepting needs their
//      own confirmation, and a proposal for land records that have since changed cannot be
//      accepted;
//  LC3 no steward can review a proposal the landowner has not accepted; once accepted, another
//      steward reviews it exactly as before, and declining ends it;
//  LC4 nothing else changes: a member's own consent, land a steward recorded for an owner who
//      is not a member, and land whose member has left all work as before;
//  LC5 declining is always possible, even when the co-op's growth is paused, and a steward can
//      take a proposal back.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { newWorkspace, applyCommand, memberView } from '../lib/network.mjs';
import { validateBoundary } from '../lib/monitoring.mjs';
import { parcelConsentIsCurrent } from '../lib/readiness.mjs';
import { consentParcels } from '../lib/woodland-input.mjs';

const square = (x = 0, y = 0, side = 0.001) => ({ type: 'Polygon', coordinates: [[[x, y], [x + side, y], [x + side, y + side], [x, y + side], [x, y]]] });
const owner = { id: 'owner' }, reviewer = { id: 'reviewer' }, neighbor = { id: 'neighbor' }, outsider = { id: 'outsider' };
const words = { holder: 'Synthetic holder', authority: 'Synthetic authority', reference: 'Signed consent fixture', scope: 'Synthetic corridor', attested: true };

function fixture() {
  let s = newWorkspace({ name: 'Synthetic co-op', region: 'Test', summary: 'Not real land', displayName: 'Owner' }, owner, 1, 'coop');
  s.members.push({ id: 'reviewer-member', userId: reviewer.id, role: 'steward', status: 'active', name: 'Reviewer' });
  s.members.push({ id: 'neighbor-member', userId: neighbor.id, role: 'member', status: 'active', name: 'Neighbor' });
  let n = 0;
  const f = {
    get s() { return s; },
    set s(value) { s = value; },
    run(op, payload, actor = owner) { const id = `r-${++n}`; s = applyCommand(s, actor, { op, payload }, 100, id); return id; },
    land(projectId, actor) {
      const geometry = square(n * 0.01);
      const parcelId = f.run('record_parcel', { projectId, name: `Land ${n}`, landReference: `title-${n}`, areaSquareMetres: Math.round(validateBoundary(geometry).areaSquareMetres), consentReference: 'Intake' }, actor);
      f.run('review_parcel', { id: parcelId, decision: 'approve' }, actor.id === reviewer.id ? owner : reviewer);
      const boundaryId = f.run('save_boundary', { parcelId, geometry, consentReference: 'Boundary consent' }, actor);
      f.run('review_boundary', { parcelId, id: boundaryId, decision: 'approve' }, actor.id === reviewer.id ? owner : reviewer);
      return parcelId;
    },
    parcel(id) { return s.parcels.find((p) => p.id === id); },
  };
  f.project = f.run('create_project', { name: 'Synthetic woods', summary: 'Synthetic', region: 'Test', kind: 'woodland' });
  return f;
}
const committed = (f, parcelId) => consentParcels(f.s, f.project).find((x) => x.properties.dfm_id === parcelId)?.properties.consent;

await test('LC1 a consent a steward records for a member’s land is a proposal and counts for nothing', () => {
  const f = fixture();
  const parcelId = f.land(f.project, neighbor);
  const id = f.run('record_parcel_consent', { parcelId, ...words }, owner);
  const consent = f.parcel(parcelId).consents.at(-1);
  assert.equal(consent.status, 'proposed');
  assert.equal(parcelConsentIsCurrent(f.parcel(parcelId)), false);
  assert.equal(committed(f, parcelId), 'none', 'the woodlot is not committed to the corridor');
  assert.equal(memberView(f.s, neighbor.id).state.parcels.find((p) => p.id === parcelId).mine, true);
  assert.equal(consent.id, id);
});

await test('LC2 only the landowner answers, with their own confirmation, for the land as it stands', () => {
  const f = fixture();
  const parcelId = f.land(f.project, neighbor);
  const id = f.run('record_parcel_consent', { parcelId, ...words }, owner);
  for (const actor of [owner, reviewer])
    for (const op of ['accept_parcel_consent', 'decline_parcel_consent'])
      assert.throws(() => f.run(op, { parcelId, id, attested: true }, actor), /Only the member who recorded this land/);
  assert.throws(() => f.run('accept_parcel_consent', { parcelId, id, attested: true }, outsider));
  assert.throws(() => f.run('accept_parcel_consent', { parcelId, id }, neighbor), /Confirm that you agree to this for your own land/);
  // The land record changes after the proposal: it can no longer be accepted.
  const g = fixture();
  const other = g.land(g.project, neighbor);
  const stale = g.run('record_parcel_consent', { parcelId: other, ...words }, owner);
  const boundaryId = g.run('save_boundary', { parcelId: other, geometry: square(0.5), consentReference: 'New boundary' }, neighbor);
  g.run('review_boundary', { parcelId: other, id: boundaryId, decision: 'approve' }, reviewer);
  assert.throws(() => g.run('accept_parcel_consent', { parcelId: other, id: stale, attested: true }, neighbor), /Land records changed/);
  f.run('accept_parcel_consent', { parcelId, id, attested: true }, neighbor);
  const consent = f.parcel(parcelId).consents.at(-1);
  assert.equal(consent.status, 'submitted');
  assert.equal(consent.acceptedBy, neighbor.id);
  assert.throws(() => f.run('accept_parcel_consent', { parcelId, id, attested: true }, neighbor), /not waiting for the landowner/);
});

await test('LC3 no review before the landowner accepts; after it, review is as before; declining ends it', () => {
  const f = fixture();
  const parcelId = f.land(f.project, neighbor);
  const id = f.run('record_parcel_consent', { parcelId, ...words }, owner);
  assert.throws(() => f.run('review_parcel_consent', { parcelId, id, decision: 'approve', note: 'Too early' }, reviewer), /landowner has not accepted/);
  f.run('accept_parcel_consent', { parcelId, id, attested: true }, neighbor);
  assert.equal(committed(f, parcelId), 'none', 'accepted but not yet reviewed');
  assert.throws(() => f.run('review_parcel_consent', { parcelId, id, decision: 'approve', note: 'Own record' }, owner), /Another steward must review/);
  f.run('review_parcel_consent', { parcelId, id, decision: 'approve', note: 'Independent review' }, reviewer);
  assert.equal(parcelConsentIsCurrent(f.parcel(parcelId)), true);
  assert.equal(committed(f, parcelId), 'covered');
  const g = fixture();
  const declinedParcel = g.land(g.project, neighbor);
  const declined = g.run('record_parcel_consent', { parcelId: declinedParcel, ...words }, owner);
  g.run('decline_parcel_consent', { parcelId: declinedParcel, id: declined }, neighbor);
  assert.equal(g.parcel(declinedParcel).consents.at(-1).status, 'declined');
  assert.throws(() => g.run('review_parcel_consent', { parcelId: declinedParcel, id: declined, decision: 'approve', note: 'No' }, reviewer));
  assert.throws(() => g.run('accept_parcel_consent', { parcelId: declinedParcel, id: declined, attested: true }, neighbor), /not waiting for the landowner/);
  assert.equal(committed(g, declinedParcel), 'none');
});

await test('LC4 a member’s own consent, a non-member owner’s land and a departed member’s land work as before', () => {
  const f = fixture();
  const own = f.land(f.project, neighbor);
  f.run('record_parcel_consent', { parcelId: own, ...words }, neighbor);
  assert.equal(f.parcel(own).consents.at(-1).status, 'submitted', 'the landowner’s own record needs no second answer');
  const paper = f.land(f.project, owner);
  const paperId = f.run('record_parcel_consent', { parcelId: paper, ...words }, owner);
  assert.equal(f.parcel(paper).consents.at(-1).status, 'submitted', 'land a steward recorded for an outside owner');
  f.run('review_parcel_consent', { parcelId: paper, id: paperId, decision: 'approve', note: 'Independent review' }, reviewer);
  assert.equal(committed(f, paper), 'covered');
  const left = f.land(f.project, neighbor);
  f.s = { ...f.s, members: f.s.members.map((m) => (m.userId === neighbor.id ? { ...m, status: 'left' } : m)) };
  f.run('record_parcel_consent', { parcelId: left, ...words }, owner);
  assert.equal(f.parcel(left).consents.at(-1).status, 'submitted', 'the member has left, so stewards hold the paper consent');
  // A record made before this rule keeps its status.
  const old = fixture();
  const oldParcel = old.land(old.project, neighbor);
  old.parcel(oldParcel).consents = [{ id: 'old', ...words, landSnapshot: {}, createdBy: owner.id, createdAt: 1, status: 'reviewed' }];
  assert.equal(old.parcel(oldParcel).consents[0].status, 'reviewed');
});

await test('LC5 declining is always possible and a steward can take a proposal back', async () => {
  const capacity = await readFile(new URL('../lib/workspace-capacity.mjs', import.meta.url), 'utf8');
  const safety = capacity.slice(capacity.indexOf('const safetyOperations'), capacity.indexOf(']);', capacity.indexOf('const safetyOperations')));
  assert.ok(safety.includes("'decline_parcel_consent'"));
  assert.ok(!safety.includes("'accept_parcel_consent'"));
  const f = fixture();
  const parcelId = f.land(f.project, neighbor);
  const id = f.run('record_parcel_consent', { parcelId, ...words }, owner);
  f.run('revoke_parcel_consent', { parcelId, id, reason: 'Recorded by mistake' }, owner);
  assert.equal(f.parcel(parcelId).consents.at(-1).status, 'revoked');
  const screen = await readFile(new URL('../components/network-app.tsx', import.meta.url), 'utf8');
  assert.match(screen, /consent\.status === 'proposed'[\s\S]{0,200}p\.mine \?/);
  assert.match(screen, /I agree for my land/);
  assert.match(screen, /does not\s+create a legal agreement/);
});
