// Old-growth care on a woodlot (lib/woodland-care.mjs, OG1-OG6). Synthetic fixtures only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { memberView } from '../lib/network.mjs';
import { WOODLAND_OPS } from '../lib/woodland.mjs';
import {
  CARE_ALWAYS,
  CARE_LIMITS,
  CARE_OPS,
  CARE_PATHS,
  CARE_QUESTIONS,
  CARE_TREE_STATUS,
  CARE_TREE_VERSION,
  CHECK_INTERVAL_YEARS,
  PROTECTION_KINDS,
  PROTECTION_TERMS,
  protectionTerm,
  careDecision,
  careLadder,
  cleanCareAnswers,
} from '../lib/woodland-care.mjs';
import { eraseWorkspaceState } from '../self-hosted/erasure.mjs';
import {
  spineCoop,
  reviewWatershedLayers,
  owner,
  reviewer,
  member,
  NOW,
} from './woodland-spine-fixture.mjs';

const healthy = {
  canopy: 'closed',
  origin: 'natural',
  invasives: 'none',
  bigwood: 'present',
  blowdown: 'none',
  access: 'clear',
  seedlings: 'present',
};
const refuses = (fn, pattern, status) =>
  assert.throws(
    fn,
    (e) =>
      pattern.test(e.message) && (status === undefined || e.status === status),
  );
const day = (time) => new Date(time).toISOString().slice(0, 10);

function coop() {
  const f = spineCoop({ planned: false });
  reviewWatershedLayers(f);
  f.parcel = (id) => f.s.parcels.find((p) => p.id === id);
  // In the fixture woodlot-4 is the member's own; the rest were recorded by the owner.
  f.mine = f.s.parcels.find((p) => p.createdBy === member.id).id;
  f.owners = f.s.parcels.find((p) => p.createdBy === owner.id).id;
  return f;
}

await test('OG1 the tree is fixed, versioned and total: every combination gives one path that keeps the crown trees', () => {
  assert.equal(CARE_TREE_VERSION, 'draft-1');
  assert.match(CARE_TREE_STATUS, /not yet reviewed by a forester/);
  const combos = CARE_QUESTIONS.reduce(
    (all, q) =>
      all.flatMap((a) =>
        q.options.map(([value]) => ({ ...a, [q.key]: value })),
      ),
    [{}],
  );
  assert.equal(combos.length, 3 * 3 * 3 * 2 * 3 * 2 * 2);
  const allowed = new Set([
    null,
    'invasive-removal',
    'restoration-planting',
    'light-thinning',
  ]);
  for (const answers of combos) {
    const d = careDecision(answers);
    assert.ok(Object.hasOwn(CARE_PATHS, d.path), JSON.stringify(answers));
    assert.equal(d.title, CARE_PATHS[d.path]);
    assert.deepEqual(
      d,
      careDecision({ ...answers }),
      'the same answers give the same decision',
    );
    assert.ok(d.reasons.length && d.actions.length);
    assert.deepEqual(d.always, [...CARE_ALWAYS]);
    for (const action of d.actions) {
      assert.ok(
        allowed.has(action.intensity),
        `${action.intensity} is never a crown-tree treatment`,
      );
      assert.ok(!/single-tree|clearcut|salvage the/i.test(action.text));
    }
    assert.equal(d.foresterAdvised, d.path !== 'leave');
    // A plantation, open ground or heavy invasives always goes to a forester first.
    if (
      answers.origin === 'plantation' ||
      answers.canopy === 'open' ||
      answers.invasives === 'heavy'
    )
      assert.equal(d.path, 'restore-first', JSON.stringify(answers));
  }
  assert.match(CARE_ALWAYS[0], /Crown trees are never cut/);
  assert.equal(careDecision(healthy).path, 'leave');
  assert.equal(
    careDecision({ ...healthy, blowdown: 'light' }).path,
    'leave',
    'fallen trees stay',
  );
  assert.equal(
    careDecision({ ...healthy, blowdown: 'heavy' }).path,
    'leave',
    'a blown-down stand is not salvaged',
  );
  assert.equal(
    careDecision({ ...healthy, invasives: 'some' }).path,
    'light-work',
  );
  assert.equal(
    careDecision({ ...healthy, access: 'blocked' }).path,
    'light-work',
  );
  assert.deepEqual(
    careDecision({ ...healthy, access: 'blocked' }).actions.map(
      (a) => a.intensity,
    ),
    ['light-thinning'],
  );
  assert.equal(
    careDecision({ ...healthy, seedlings: 'missing' }).path,
    'light-work',
  );
  refuses(
    () => cleanCareAnswers({ ...healthy, canopy: 'thick' }),
    /Choose an answer/,
  );
  refuses(() => cleanCareAnswers({ canopy: 'closed' }), /Choose an answer/);
  refuses(() => cleanCareAnswers(null), /Answer every question/);
  assert.deepEqual(
    Object.keys(cleanCareAnswers({ ...healthy, extra: 'x' })),
    CARE_QUESTIONS.map((q) => q.key),
  );
});

await test('OG2 care is agreed by the woodlot’s recorder or a steward, and new answers drop an old confirmation', () => {
  const f = coop();
  for (const op of CARE_OPS) assert.ok(WOODLAND_OPS.includes(op), op);
  refuses(
    () =>
      f.run(
        'record_woodlot_care',
        { parcelId: f.owners, answers: healthy },
        member,
      ),
    /steward/i,
  );
  refuses(
    () =>
      f.run(
        'record_woodlot_care',
        { parcelId: 'nope', answers: healthy },
        member,
      ),
    /Woodlot not found/,
    404,
  );
  refuses(
    () =>
      f.run(
        'record_woodlot_care',
        { parcelId: f.mine, answers: { ...healthy, origin: 'x' } },
        member,
      ),
    /Choose an answer/,
  );
  refuses(
    () =>
      f.run(
        'record_woodlot_care',
        {
          parcelId: f.mine,
          answers: healthy,
          note: 'n'.repeat(CARE_LIMITS.note + 1),
        },
        member,
      ),
    /longer than/,
  );
  f.run(
    'record_woodlot_care',
    {
      parcelId: f.mine,
      answers: { ...healthy, invasives: 'some' },
      note: 'Buckthorn by the brook',
    },
    member,
  );
  const care = f.parcel(f.mine).care;
  assert.equal(care.path, 'light-work');
  assert.equal(care.treeVersion, CARE_TREE_VERSION);
  assert.equal(care.recordedBy, member.id);
  assert.deepEqual(care.checks, []);
  f.run(
    'confirm_woodlot_care',
    {
      parcelId: f.mine,
      name: 'A. Forester',
      visitDate: day(NOW),
      decision: 'confirmed',
      source: 'Site visit letter',
    },
    reviewer,
  );
  f.run(
    'record_woodlot_check',
    { parcelId: f.mine, date: day(NOW), crownTreesStanding: true },
    member,
  );
  assert.equal(f.parcel(f.mine).care.forester.decision, 'confirmed');
  // A steward may re-record; the confirmation of the old answers goes, the checks stay.
  f.run('record_woodlot_care', { parcelId: f.mine, answers: healthy }, owner);
  assert.equal(f.parcel(f.mine).care.path, 'leave');
  assert.equal(f.parcel(f.mine).care.forester, undefined);
  assert.equal(f.parcel(f.mine).care.checks.length, 1);
});

await test('OG3 a forester’s confirmation is recorded by a steward who is not the woodlot’s recorder, as stated', () => {
  const f = coop();
  const confirm = (parcelId, extra = {}, actor = reviewer) =>
    f.run(
      'confirm_woodlot_care',
      {
        parcelId,
        name: 'A. Forester',
        credential: 'Licensed forester',
        visitDate: day(NOW),
        decision: 'confirmed',
        source: 'Site visit letter, on file',
        ...extra,
      },
      actor,
    );
  refuses(() => confirm(f.mine), /Agree the care for this woodlot first/, 409);
  f.run('record_woodlot_care', { parcelId: f.mine, answers: healthy }, member);
  f.run('record_woodlot_care', { parcelId: f.owners, answers: healthy }, owner);
  refuses(() => confirm(f.mine, {}, member), /steward/i);
  refuses(() => confirm(f.owners, {}, owner), /Another steward records/, 403);
  refuses(() => confirm(f.mine, { name: '' }), /forester’s name is required/);
  refuses(() => confirm(f.mine, { source: ' ' }), /source is required/);
  refuses(
    () => confirm(f.mine, { decision: 'maybe' }),
    /confirmed the care or asked for changes/,
  );
  refuses(
    () => confirm(f.mine, { visitDate: day(NOW + 2 * 86_400_000) }),
    /cannot be in the future/,
  );
  refuses(
    () => confirm(f.mine, { visitDate: '2026-02-30' }),
    /not a real date/,
  );
  refuses(() => confirm(f.mine, { visitDate: '12/01/2026' }), /YYYY-MM-DD/);
  confirm(f.mine, {
    decision: 'changes-needed',
    note: 'Thin less near the brook',
  });
  assert.equal(
    careLadder(f.parcel(f.mine), { now: NOW }).steps.confirmed,
    false,
  );
  confirm(f.mine);
  const record = f.parcel(f.mine).care.forester;
  assert.deepEqual(
    { ...record, recordedAt: 0 },
    {
      name: 'A. Forester',
      credential: 'Licensed forester',
      visitDate: day(NOW),
      decision: 'confirmed',
      source: 'Site visit letter, on file',
      note: '',
      treeVersion: CARE_TREE_VERSION,
      recordedBy: reviewer.id,
      recordedAt: 0,
    },
  );
  confirm(f.owners);
  assert.equal(f.parcel(f.owners).care.forester.recordedBy, reviewer.id);
});

await test('OG4 field checks are dated, never in the future, kept in order and capped', () => {
  const f = coop();
  const check = (extra = {}, actor = member) =>
    f.run(
      'record_woodlot_check',
      { parcelId: f.mine, date: day(NOW), crownTreesStanding: true, ...extra },
      actor,
    );
  refuses(() => check(), /Agree the care for this woodlot first/, 409);
  f.run('record_woodlot_care', { parcelId: f.mine, answers: healthy }, member);
  refuses(
    () => check({ crownTreesStanding: 'yes' }),
    /crown trees are still standing/,
  );
  refuses(
    () => check({ date: day(NOW + 86_400_000 * 3) }),
    /cannot be in the future/,
  );
  refuses(
    () =>
      f.run(
        'record_woodlot_check',
        { parcelId: f.owners, date: day(NOW), crownTreesStanding: true },
        member,
      ),
    /steward/i,
  );
  let ladder = careLadder(f.parcel(f.mine), { joined: true, now: NOW });
  assert.equal(ladder.checkDue, true, 'care with no check yet is due one');
  assert.equal(ladder.next, 'confirmed');
  check({ date: '2020-06-01', crownTreesStanding: true });
  ladder = careLadder(f.parcel(f.mine), { now: NOW });
  assert.equal(
    ladder.checkDue,
    true,
    `a check older than ${CHECK_INTERVAL_YEARS} years is due again`,
  );
  assert.equal(ladder.steps.checked, false);
  check({
    crownTreesStanding: false,
    note: 'Two crown trees down in the storm',
  });
  check({ date: '2019-05-01' }, reviewer);
  const checks = f.parcel(f.mine).care.checks;
  assert.deepEqual(
    checks.map((c) => c.date),
    ['2019-05-01', '2020-06-01', day(NOW)],
  );
  ladder = careLadder(f.parcel(f.mine), { now: NOW });
  assert.equal(ladder.lastCheck, day(NOW));
  assert.equal(ladder.crownTreesStanding, false);
  assert.equal(ladder.steps.checked, true);
  for (let i = 0; i < CARE_LIMITS.checks + 3; i++)
    check({ date: `2021-01-${String((i % 28) + 1).padStart(2, '0')}` });
  assert.equal(f.parcel(f.mine).care.checks.length, CARE_LIMITS.checks);
  assert.equal(
    f.parcel(f.mine).care.checks.at(-1).date,
    day(NOW),
    'the newest is kept',
  );
});

await test('OG5 protection is recorded with its holder and source, and can be cleared', () => {
  const f = coop();
  const set = (extra = {}, actor = member, parcelId = f.mine) =>
    f.run(
      'set_woodlot_protection',
      {
        parcelId,
        kind: 'easement',
        holder: 'Example Land Trust',
        source: 'Recorded easement, book 12 page 34',
        ...extra,
      },
      actor,
    );
  refuses(() => set({ kind: 'forever' }), /Choose what protects/);
  refuses(() => set({ holder: '' }), /Who holds it is required/);
  refuses(() => set({ source: '' }), /source is required/);
  refuses(() => set({}, member, f.owners), /steward/i);
  for (const kind of Object.keys(PROTECTION_KINDS)) {
    set({ kind });
    assert.equal(f.parcel(f.mine).protection.kind, kind);
  }
  assert.equal(careLadder(f.parcel(f.mine)).steps.protected, true);
  assert.equal(careLadder(f.parcel(f.mine)).protection, 'other');
  set({ kind: 'none' });
  assert.equal(f.parcel(f.mine).protection, undefined);
  set({ kind: 'reserve-forestland', holder: 'Vermont Current Use' }, reviewer);
  assert.equal(f.parcel(f.mine).protection.recordedBy, reviewer.id);
});

await test('OG6 care records change nothing else, follow the woodlot’s privacy and survive erasure cleanly', () => {
  const f = coop();
  const before = structuredClone(f.s);
  f.run(
    'record_woodlot_care',
    { parcelId: f.mine, answers: healthy, note: 'MEMBER NOTE' },
    member,
  );
  f.run(
    'confirm_woodlot_care',
    {
      parcelId: f.mine,
      name: 'A. Forester',
      visitDate: day(NOW),
      decision: 'confirmed',
      source: 'Letter',
      note: 'REVIEWER NOTE',
    },
    reviewer,
  );
  f.run(
    'record_woodlot_check',
    {
      parcelId: f.mine,
      date: day(NOW),
      crownTreesStanding: true,
      note: 'REVIEWER CHECK',
    },
    reviewer,
  );
  f.run(
    'set_woodlot_protection',
    {
      parcelId: f.mine,
      kind: 'land-trust',
      holder: 'Example Land Trust',
      source: 'Deed',
    },
    member,
  );
  // Only the one woodlot record changed (and the audit trail of the commands).
  const strip = (s) => ({
    ...s,
    audit: undefined,
    version: undefined,
    updatedAt: undefined,
    parcels: s.parcels.map((p) => ({
      ...p,
      care: undefined,
      protection: undefined,
    })),
  });
  assert.deepEqual(
    JSON.parse(JSON.stringify(strip(f.s))),
    JSON.parse(JSON.stringify(strip(before))),
  );
  assert.equal(f.s.parcels.filter((p) => p.care || p.protection).length, 1);
  // A full ladder.
  const ladder = careLadder(f.parcel(f.mine), { joined: true, now: NOW });
  assert.deepEqual(ladder.steps, {
    joined: true,
    agreed: true,
    confirmed: true,
    checked: true,
    protected: true,
  });
  assert.equal(ladder.next, null);
  assert.equal(careLadder({}, { joined: false }).next, 'joined');
  assert.equal(careLadder({}, { joined: true }).next, 'agreed');
  // Privacy: the recorder and stewards see it; another member sees no trace of it.
  const visible = (user) =>
    memberView(f.s, user.id).state.parcels.find((p) => p.id === f.mine);
  assert.equal(visible(member).care.path, 'leave');
  assert.equal(visible(owner).protection.kind, 'land-trust');
  const outsider = {
    id: 'user-other',
    email: 'x@example.org',
    displayName: 'Other member',
  };
  const join = f.run('request_membership', { name: 'Other member' }, outsider);
  f.run('member_status', { id: join, status: 'active' });
  const theirs = JSON.stringify(memberView(f.s, outsider.id).state);
  for (const secret of [
    'A. Forester',
    'Example Land Trust',
    'MEMBER NOTE',
    'REVIEWER NOTE',
    '"care"',
    '"protection"',
  ])
    assert.ok(
      !theirs.includes(secret),
      `another member does not see ${secret}`,
    );
  // Erasing the steward who recorded the confirmation: the record stays, their words and id go.
  const erased = eraseWorkspaceState(f.s, reviewer.id, NOW + 1).state;
  const kept = erased.parcels.find((p) => p.id === f.mine);
  assert.equal(kept.care.forester.decision, 'confirmed');
  assert.equal(kept.care.forester.note, undefined);
  assert.equal(kept.care.checks[0].note, undefined);
  assert.equal(kept.care.note, 'MEMBER NOTE', 'the owner’s own note stays');
  assert.ok(!JSON.stringify(erased).includes(reviewer.id));
  // Erasing the woodlot's owner removes the woodlot and everything recorded on it.
  const gone = eraseWorkspaceState(f.s, member.id, NOW + 1).state;
  assert.equal(
    gone.parcels.find((p) => p.id === f.mine),
    undefined,
  );
  assert.ok(!JSON.stringify(gone).includes('A. Forester'));
});

await test('OG7 how long protection lasts is recorded as stated; "protected" means recorded and not run out', () => {
  const f = coop();
  const set = (extra = {}) =>
    f.run('set_woodlot_protection', { parcelId: f.mine, kind: 'easement', holder: 'Example Land Trust', source: 'Recorded easement, book 12 page 34', ...extra }, member);
  assert.deepEqual(Object.keys(PROTECTION_TERMS), ['permanent', 'years', 'unrecorded']);
  const year = new Date(NOW).getUTCFullYear();
  // No term stated: stored and counted exactly as before, and never called "for good".
  set();
  assert.equal(f.parcel(f.mine).protection.term, undefined);
  let ladder = careLadder(f.parcel(f.mine), { now: NOW });
  assert.deepEqual([ladder.steps.protected, ladder.protectionTerm, ladder.protectionEndsYear], [true, 'unrecorded', null]);
  set({ term: 'unrecorded' });
  assert.equal(f.parcel(f.mine).protection.term, undefined);
  // For good.
  set({ term: 'permanent' });
  assert.deepEqual(f.parcel(f.mine).protection.term, { permanent: true });
  ladder = careLadder(f.parcel(f.mine), { now: NOW });
  assert.deepEqual([ladder.steps.protected, ladder.protectionTerm], [true, 'permanent']);
  // A term still running.
  set({ term: 'years', termYears: 30, startYear: year - 5 });
  assert.deepEqual(f.parcel(f.mine).protection.term, { years: 30, startYear: year - 5 });
  ladder = careLadder(f.parcel(f.mine), { now: NOW });
  assert.deepEqual([ladder.steps.protected, ladder.protectionTerm, ladder.protectionEndsYear], [true, 'running', year + 25]);
  // A term that has ended: the step is open again and the ladder's next step can be it.
  set({ term: 'years', termYears: 10, startYear: year - 10 });
  ladder = careLadder(f.parcel(f.mine), { now: NOW });
  assert.deepEqual([ladder.steps.protected, ladder.protectionTerm, ladder.protectionEndsYear], [false, 'ended', year]);
  assert.deepEqual(protectionTerm(f.parcel(f.mine).protection, year - 1), { state: 'running', endsYear: year });
  assert.deepEqual(protectionTerm(undefined, year), { state: 'none', endsYear: null });
  // Refused: a term that is not a whole number of years, a start in the future, an unknown choice.
  refuses(() => set({ term: 'years', termYears: 0, startYear: year }), /whole number of years from 1 to 1000/);
  refuses(() => set({ term: 'years', termYears: 2.5, startYear: year }), /whole number of years/);
  refuses(() => set({ term: 'years', termYears: 30, startYear: year + 1 }), /start year must be a year from 1800/);
  refuses(() => set({ term: 'years', termYears: 30 }), /start year/);
  refuses(() => set({ term: 'forever' }), /Choose how long the protection lasts/);
  // Changing the kind without restating the term drops the term: it belonged to the old record.
  set({ term: 'permanent' });
  set({ kind: 'covenant' });
  assert.equal(f.parcel(f.mine).protection.term, undefined);
});
