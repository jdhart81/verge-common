// Local helpers and help requests: invariants LH1 to LH5 (lib/local-helpers.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { applyCommand, memberView, newWorkspace, publicWorkspace } from '../lib/network.mjs';
import { HELPER_KINDS, HELPER_NOTICE, helperListing, jurisdictionNotice, publicUrl } from '../lib/local-helpers.mjs';

const trust = { name: ' Synthetic  Valley Land Trust ', kind: 'land_trust', about: 'Holds conservation easements in the valley.', serves: 'Synthetic County', website: 'https://trust.example.org', email: 'office@trust.example.org', phone: '(802) 555-0100', sourceUrl: 'https://trust.example.org/contact' };
function coop() {
  let s = newWorkspace({ name: 'Test conservation co-op', region: 'Test region', summary: 'Synthetic test only', displayName: 'Founding steward' }, { id: 'owner' }, 1, 'coop');
  let n = 1;
  const run = (op, payload = {}, actor = 'owner') => { s = applyCommand(s, { id: actor }, { op, payload }, 100 + n, `id-${n++}`); return s.audit.at(-1).id; };
  run('update_coop', { name: s.name, region: s.region, summary: s.summary, visibility: 'public' });
  const join = (id, steward = false) => { const m = run('request_membership', { name: id }, id); run('member_status', { id: m, status: 'active' }); if (steward) run('member_role', { id: m, role: 'steward' }); };
  join('second', true); join('landowner'); join('neighbour');
  return { get s() { return s; }, run, view: (id) => memberView(s, id).state };
}

await test('LH1 a helper is a public listing with the page it came from', () => {
  assert.deepEqual(helperListing(trust), { name: 'Synthetic Valley Land Trust', kind: 'land_trust', about: trust.about, serves: 'Synthetic County', website: 'https://trust.example.org/', email: trust.email, phone: trust.phone, sourceUrl: trust.sourceUrl });
  for (const bad of [{ name: '' }, { kind: 'wizard' }, { sourceUrl: '' }, { sourceUrl: 'http://trust.example.org' }, { sourceUrl: 'https://localhost/x' }, { sourceUrl: 'https://user:pw@trust.example.org' }, { email: 'not an email' }, { phone: 'call me' }, { website: 'ftp://x.org' }])
    assert.throws(() => helperListing({ ...trust, ...bad }), Error, JSON.stringify(bad));
  assert.equal(publicUrl('javascript:alert(1)'), null);
  assert.equal(helperListing({ name: 'Town clerk', kind: 'town_office', sourceUrl: 'https://town.example.gov/clerk' }).email, null);
});

await test('LH2 any member suggests; members see a helper only after another steward reviews it', () => {
  const f = coop();
  const id = f.run('suggest_helper', trust, 'landowner');
  assert.deepEqual(f.view('neighbour').helpers, []);
  assert.deepEqual(f.view('landowner').helpers.map((h) => [h.id, h.status]), [[id, 'submitted']]);
  assert.equal(f.view('owner').helpers.length, 1);
  assert.throws(() => f.run('review_helper', { id, decision: 'approve' }, 'neighbour'), /steward/);
  assert.throws(() => f.run('suggest_helper', trust, 'neighbour'), /already listed/);
  f.run('review_helper', { id, decision: 'approve' }, 'second');
  assert.deepEqual(f.view('neighbour').helpers.map((h) => [h.name, h.kindLabel, h.status]), [['Synthetic Valley Land Trust', 'Land trust', 'reviewed']]);
  const own = f.run('suggest_helper', { ...trust, kind: 'forester', sourceUrl: 'https://forester.example.org/' }, 'owner');
  assert.throws(() => f.run('review_helper', { id: own, decision: 'approve' }, 'owner'), /Another steward/);
  const rejected = f.run('suggest_helper', { ...trust, kind: 'nursery', sourceUrl: 'https://nursery.example.org/' }, 'neighbour');
  f.run('review_helper', { id: rejected, decision: 'reject' }, 'second');
  assert.deepEqual(f.view('neighbour').helpers.map((h) => h.kind), ['land_trust']);
  assert.throws(() => f.run('remove_helper', { id }, 'landowner'), /steward/);
  f.run('remove_helper', { id }, 'second');
  assert.deepEqual(f.view('neighbour').helpers, []);
  assert.throws(() => f.run('suggest_helper', { ...trust, name: 'x' }, 'stranger'));
});

await test('LH3 a listing carries no rating or author, and the notice says who hires whom', () => {
  const f = coop();
  const id = f.run('suggest_helper', trust, 'landowner');
  f.run('review_helper', { id, decision: 'approve' }, 'second');
  const [seen] = f.view('neighbour').helpers;
  assert.deepEqual(Object.keys(seen).sort(), ['about', 'createdAt', 'email', 'id', 'kind', 'kindLabel', 'name', 'phone', 'serves', 'sourceUrl', 'status', 'website']);
  assert.match(HELPER_NOTICE, /hire them yourself/);
  assert.match(HELPER_NOTICE, /does not give legal advice, does not write easements/);
  assert.equal(JSON.stringify(publicWorkspace(f.s)).includes('Synthetic Valley Land Trust'), false);       // not on the public page
});

await test('LH4 LH5 only the landowner asks about their land, and only they see the request', () => {
  const f = coop();
  const helperId = f.run('suggest_helper', trust, 'owner');
  const projectId = f.run('create_project', { name: 'Hedges', summary: 'Synthetic', region: 'Synthetic region', kind: 'ecohedge' });
  const parcelId = f.run('record_parcel', { projectId, name: 'North field', landReference: 'Synthetic lot', areaSquareMetres: 30000, consentReference: 'Owner consent on file' }, 'landowner');
  assert.throws(() => f.run('ask_helper', { helperId, parcelId }, 'landowner'), /not listed yet/);
  f.run('review_helper', { id: helperId, decision: 'approve' }, 'second');
  assert.throws(() => f.run('ask_helper', { helperId, parcelId }, 'neighbour'), /Only the member who recorded this land/);
  assert.throws(() => f.run('ask_helper', { helperId, parcelId }, 'owner'), /Only the member who recorded this land/);     // not even a steward
  const id = f.run('ask_helper', { helperId, parcelId, about: 'An easement on the hedge strip' }, 'landowner');
  const general = f.run('ask_helper', { helperId }, 'neighbour');                                          // a question with no parcel
  assert.deepEqual(f.view('landowner').helpRequests.map((r) => [r.id, r.parcelId, r.status]), [[id, parcelId, 'asked']]);
  assert.deepEqual(f.view('neighbour').helpRequests.map((r) => r.id), [general]);
  assert.deepEqual(f.view('owner').helpRequests, []);                                                      // stewards do not see who asked whom
  assert.throws(() => f.run('update_help_request', { id, status: 'hired' }, 'owner'), /Only the member who asked/);
  assert.throws(() => f.run('update_help_request', { id, status: 'married' }, 'landowner'));
  f.run('update_help_request', { id, status: 'hired' }, 'landowner');
  assert.equal(f.view('landowner').helpRequests[0].status, 'hired');
  const stored = f.s.helpRequests.find((r) => r.id === id);
  assert.deepEqual(Object.keys(stored).sort(), ['about', 'createdAt', 'createdBy', 'helperId', 'id', 'parcelId', 'status', 'updatedAt']);   // LH5: a note, no plan or boundary
  f.run('remove_help_request', { id }, 'landowner');
  assert.deepEqual(f.view('landowner').helpRequests, []);
});

import { eraseWorkspaceState } from '../self-hosted/erasure.mjs';

await test('erasing a member removes their requests and unreviewed suggestions; a reviewed listing stays without their name', () => {
  const f = coop();
  const reviewed = f.run('suggest_helper', trust, 'landowner');
  f.run('review_helper', { id: reviewed, decision: 'approve' }, 'second');
  const pending = f.run('suggest_helper', { ...trust, kind: 'forester', sourceUrl: 'https://forester.example.org/' }, 'landowner');
  const theirs = f.run('ask_helper', { helperId: reviewed }, 'landowner');
  const others = f.run('ask_helper', { helperId: reviewed }, 'neighbour');
  const erased = eraseWorkspaceState(f.s, 'landowner', 2000).state;
  assert.deepEqual(erased.helpers.map((h) => [h.id, h.createdBy]), [[reviewed, null]]);
  assert.ok(!erased.helpers.some((h) => h.id === pending));
  assert.deepEqual(erased.helpRequests.map((r) => r.id), [others]);
  assert.ok(!erased.helpRequests.some((r) => r.id === theirs));
  assert.equal(JSON.stringify([erased.helpers, erased.helpRequests]).includes('landowner'), false);
  const reviewerGone = eraseWorkspaceState(f.s, 'second', 2000).state;
  assert.equal(reviewerGone.helpers.find((h) => h.id === reviewed).reviewedBy, null);
});

await test('LH6 a plan names its place and says its rules were not checked, never that it is lawful', () => {
  const place = { country: 'US', state: { name: 'Teststate', geoid: '99' }, county: { name: 'Test County', geoid: '99001' }, locality: { name: 'Testville town', geoid: '9900112345' } };
  const notice = jurisdictionNotice(place);
  assert.deepEqual([notice.place, notice.town, notice.county, notice.state], ['Testville town, Test County, Teststate', 'Testville town', 'Test County', 'Teststate']);
  assert.match(notice.lines[1], /has not checked this plan/);
  assert.match(notice.lines[2], /local helpers/);
  assert.equal(/\b(is|are)\s+(legal|lawful|compliant|permitted|approved)\b/i.test(notice.lines.join(' ')), false);
  assert.equal(jurisdictionNotice({ ...place, locality: null }).place, 'Test County, Teststate');
  for (const missing of [null, {}, { state: place.state }, { county: place.county }]) assert.equal(jurisdictionNotice(missing), null);
  assert.ok(HELPER_KINDS.includes('carbon_program') && HELPER_KINDS.includes('verifier'));
  assert.equal(helperListing({ name: 'Synthetic forest carbon program', kind: 'carbon_program', sourceUrl: 'https://program.example.org/' }).kind, 'carbon_program');
  assert.match(HELPER_NOTICE, /does not issue carbon credits/);
});
