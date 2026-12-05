// Business profiles (lib/helper-profile.mjs):
//  HS1 a profile carries the public facts every listing needs and the places it serves;
//  HS2 paying buys no position and no endorsement;
//  HS3 a profile reaches a co-op's members only through the co-op's own review;
//  HS4 only a paid-up profile is offered; a co-op's reviewed listing is untouched when one lapses;
//  HS5 a business learns nothing about members;
//  HS6 the fee is one flat configured amount for every kind of helper, never a share of a job.
import test from 'node:test';
import assert from 'node:assert/strict';
import { newWorkspace, applyCommand, memberView } from '../lib/network.mjs';
import { HELPER_KINDS } from '../lib/local-helpers.mjs';
import * as profiles from '../lib/helper-profile.mjs';
import { BUSINESS_LABEL, OFFER_NOTICE, helperFeeConfig, helperProfile, offersForPlace, profileCurrent, suggestionFromOffer } from '../lib/helper-profile.mjs';

const NOW = Date.parse('2027-05-10T00:00:00Z');
const DAY = 86_400_000;
const PLACE = { country: 'US', state: 'Testland', county: 'Example County' };
const entry = (overrides = {}) => ({
  name: 'Fictional Forestry', kind: 'forester', about: 'Forest plans and inventories', serves: 'Example and Sample counties',
  website: 'https://forestry.example.org/', email: 'office@forestry.example.org', phone: '+1 555 010 0000',
  sourceUrl: 'https://forestry.example.org/about', places: [{ country: 'us', state: 'Testland', counties: ['Example County', 'Sample County'] }], ...overrides,
});
const stored = (id, overrides = {}, paidThrough = NOW + 20 * DAY) => ({ id, ...helperProfile(entry(overrides)), paidThrough });

await test('HS1 a profile needs the public facts of any listing and at least one place', () => {
  const profile = helperProfile(entry());
  assert.deepEqual(Object.keys(profile).sort(), ['about', 'email', 'kind', 'name', 'phone', 'places', 'serves', 'sourceUrl', 'website']);
  assert.deepEqual(profile.places, [{ country: 'US', state: 'Testland', counties: ['Example County', 'Sample County'] }]);
  assert.throws(() => helperProfile(entry({ sourceUrl: '' })), /public web page/);
  assert.throws(() => helperProfile(entry({ name: ' ' })), /Name the organisation/);
  assert.throws(() => helperProfile(entry({ kind: 'broker' })), /what kind/);
  for (const bad of [undefined, [], 'Testland']) assert.throws(() => helperProfile(entry({ places: bad })), /at least one state/);
  assert.throws(() => helperProfile(entry({ places: [{ country: 'USA1', state: '' }] })), /state or province/);
  assert.throws(() => helperProfile(entry({ places: [{ country: '', state: 'Testland' }] })), /country code/);
  assert.throws(() => helperProfile(entry({ places: [{ country: 'US', state: 'Testland', counties: [''] }] })), /Name each county/);
  assert.throws(() => helperProfile(entry({ places: Array.from({ length: 21 }, () => ({ country: 'US', state: 'Testland' })) })), /up to 20/);
});

await test('HS2 offers are ordered by name alone and say who listed them; nothing can rank or rate', () => {
  const list = [
    stored('p3', { name: 'zeta Surveying', kind: 'surveyor' }, NOW + 900 * DAY),          // paid furthest ahead: still last
    stored('p1', { name: 'Alder Land Trust', kind: 'land_trust' }, NOW + DAY),
    stored('p2', { name: 'Birch Nursery', kind: 'nursery' }),
  ];
  const offers = offersForPlace(list, PLACE, NOW);
  assert.deepEqual(offers.map((offer) => offer.name), ['Alder Land Trust', 'Birch Nursery', 'zeta Surveying']);
  assert.deepEqual(offersForPlace([...list].reverse(), PLACE, NOW), offers, 'stored order does not matter');
  for (const offer of offers) {
    assert.equal(offer.label, BUSINESS_LABEL);
    assert.deepEqual(Object.keys(offer).sort(), ['about', 'email', 'id', 'kind', 'kindLabel', 'label', 'name', 'phone', 'serves', 'sourceUrl', 'website']);
  }
  const smuggled = { ...list[0], rating: 5, rank: 1, featured: true, badge: 'Top helper', paidThrough: NOW + DAY };
  const shown = offersForPlace([smuggled], PLACE, NOW)[0];
  for (const key of ['rating', 'rank', 'featured', 'badge', 'paidThrough']) assert.equal(key in shown, false, key);
  assert.match(OFFER_NOTICE, /buys no position/);
  assert.match(OFFER_NOTICE, /not an endorsement/);
});

await test('HS3 an offer reaches members only as a suggestion that a second steward reviews', () => {
  let s = newWorkspace({ name: 'Test conservation co-op', region: 'Test region', summary: 'Synthetic test only', displayName: 'Founding steward' }, { id: 'owner' }, 1, 'coop');
  let n = 1;
  const run = (op, payload = {}, actor = 'owner') => { s = applyCommand(s, { id: actor }, { op, payload }, 100 + n, `id-${n++}`); return s.audit.at(-1).id; };
  run('update_coop', { name: s.name, region: s.region, summary: s.summary, visibility: 'public' });
  for (const who of ['second', 'member']) run('member_status', { id: run('request_membership', { name: who }, who), status: 'active' });
  run('member_role', { id: s.members.find((m) => m.userId === 'second').id, role: 'steward' });
  const helpers = (who) => memberView(s, who).state.helpers;

  const [offer] = offersForPlace([stored('p1')], PLACE, NOW);
  assert.deepEqual(helpers('member'), [], 'an offer alone shows members nothing');
  const payload = suggestionFromOffer(offer);
  assert.equal('label' in payload, false);
  assert.equal('id' in payload, false);
  run('suggest_helper', payload);
  assert.deepEqual(helpers('member'), [], 'still nothing until it is reviewed');
  assert.throws(() => run('review_helper', { id: s.helpers[0].id, decision: 'approve' }), /Another steward/);
  run('review_helper', { id: s.helpers[0].id, decision: 'approve' }, 'second');
  assert.deepEqual(helpers('member').map((h) => h.name), ['Fictional Forestry']);

  // HS4: the profile lapses; the co-op's reviewed listing is its own record and stays.
  assert.deepEqual(offersForPlace([stored('p1', {}, NOW - 1)], PLACE, NOW), []);
  assert.deepEqual(helpers('member').map((h) => h.name), ['Fictional Forestry']);
});

await test('HS4 only a paid-up profile that serves the place is offered', () => {
  assert.equal(profileCurrent({ paidThrough: NOW }, NOW), true);
  assert.equal(profileCurrent({ paidThrough: NOW - 1 }, NOW), false);
  for (const bad of [undefined, null, 'forever', Infinity, NaN]) assert.equal(profileCurrent({ paidThrough: bad }, NOW), false, String(bad));
  const one = stored('p1');
  assert.equal(offersForPlace([one], PLACE, NOW).length, 1);
  assert.equal(offersForPlace([one], { ...PLACE, county: 'example county' }, NOW).length, 1, 'names match without regard to case');
  assert.equal(offersForPlace([one], { ...PLACE, county: 'Other County' }, NOW).length, 0);
  assert.equal(offersForPlace([one], { ...PLACE, state: 'Elsewhere' }, NOW).length, 0);
  assert.equal(offersForPlace([one], { ...PLACE, country: 'CA' }, NOW).length, 0);
  const statewide = stored('p2', { places: [{ country: 'US', state: 'Testland' }] });
  assert.equal(offersForPlace([statewide], { ...PLACE, county: 'Any County' }, NOW).length, 1, 'no counties means the whole state');
  for (const place of [null, {}, { country: 'US', state: 'Testland' }, { country: 'US', county: 'Example County' }]) assert.deepEqual(offersForPlace([one, statewide], place, NOW), []);
  assert.deepEqual(offersForPlace(undefined, PLACE, NOW), []);
});

await test('HS5 a profile and an offer hold nothing about members, and nothing here accepts a co-op', () => {
  const withExtras = { ...stored('p1'), members: ['m1'], parcelId: 'parcel', requests: [{ id: 'r1' }], workspaceId: 'w1', leads: 12 };
  const [offer] = offersForPlace([withExtras], PLACE, NOW);
  for (const key of ['members', 'parcelId', 'requests', 'workspaceId', 'leads']) assert.equal(key in offer, false, key);
  const dirty = helperProfile({ ...entry(), members: ['m1'], workspaceId: 'w1', jobValueCents: 500000 });
  for (const key of ['members', 'workspaceId', 'jobValueCents']) assert.equal(key in dirty, false, key);
  assert.deepEqual(Object.keys(profiles).sort(), ['BUSINESS_LABEL', 'OFFER_NOTICE', 'PROFILE_LIMITS', 'helperFeeConfig', 'helperProfile', 'offersForPlace', 'profileCurrent', 'suggestionFromOffer']);
});

await test('HS6 the fee is flat, the same for every kind of helper, and off until configured', () => {
  for (const env of [{}, { VERGE_HELPER_LISTING_MONTHLY_CENTS: '1900' }, { VERGE_HELPER_LISTING_CURRENCY: 'USD' },
    { VERGE_HELPER_LISTING_MONTHLY_CENTS: '0', VERGE_HELPER_LISTING_CURRENCY: 'USD' }, { VERGE_HELPER_LISTING_MONTHLY_CENTS: '5%', VERGE_HELPER_LISTING_CURRENCY: 'USD' },
    { VERGE_HELPER_LISTING_MONTHLY_CENTS: '19.5', VERGE_HELPER_LISTING_CURRENCY: 'USD' }, { VERGE_HELPER_LISTING_MONTHLY_CENTS: '1900', VERGE_HELPER_LISTING_CURRENCY: 'dollars' }])
    assert.equal(helperFeeConfig(env), null, JSON.stringify(env));
  const fee = helperFeeConfig({ VERGE_HELPER_LISTING_MONTHLY_CENTS: '1900', VERGE_HELPER_LISTING_CURRENCY: 'USD' });
  assert.deepEqual(fee, { monthlyCents: 1900, currency: 'USD' });
  assert.equal(helperFeeConfig.length <= 1, true, 'the fee takes no helper, kind or job');
  for (const kind of HELPER_KINDS) assert.equal(helperProfile(entry({ kind })).kind, kind);
});
