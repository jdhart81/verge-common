// The voted service share (README, "Mission and sustainability"):
//  SH1 with no vote the platform takes nothing, exactly as before;
//  SH2 a service share is only ever what the members' adopted charter says, never more than 2%;
//  SH3 every cent of a payment is accounted for: stewardship + treasury + service + members = gross;
//  SH4 a charter adopted before the option existed has no service share.
import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX_SERVICE_BPS, allocateCents } from '../lib/allocation.mjs';
import { applyCommand, newWorkspace } from '../lib/network.mjs';

const members = [{ id: 'a', name: 'A', shareBps: 4000 }, { id: 'b', name: 'B', shareBps: 3500 }, { id: 'c', name: 'C', shareBps: 2500 }];
const sum = (r) => r.stewardshipCents + r.treasuryCents + r.platformCutCents + r.members.reduce((n, m) => n + m.cents, 0);

await test('SH1 with no service share the result is what it always was', () => {
  const before = allocateCents(200000, members, 2000, 1000);
  assert.deepEqual(before, allocateCents(200000, members, 2000, 1000, 0));
  assert.equal(before.platformCutCents, 0);
  assert.deepEqual(before.members.map((m) => m.cents).sort((x, y) => y - x), [56000, 49000, 35000]);
});

await test('SH2 the service share is capped at 2% and must be a whole number of basis points', () => {
  assert.equal(MAX_SERVICE_BPS, 200);
  assert.equal(allocateCents(200000, members, 2000, 1000, 200).platformCutCents, 4000);
  assert.equal(allocateCents(200000, members, 2000, 1000, 50).platformCutCents, 1000);
  for (const bad of [201, 1000, -1, 1.5, '200', null, NaN]) assert.throws(() => allocateCents(200000, members, 2000, 1000, bad), /service share/, String(bad));
  assert.throws(() => allocateCents(1000, members, 9000, 900, 200), /cannot exceed 100%/);
});

await test('SH3 every cent is accounted for, at awkward amounts too', () => {
  for (const total of [0, 1, 99, 101, 12345, 200000, 999999999]) {
    for (const bps of [0, 1, 137, 200]) {
      const r = allocateCents(total, members, 1500, 1000, bps);
      assert.equal(sum(r), total, `${total} at ${bps}`);
      assert.equal(r.memberPoolCents, r.members.reduce((n, m) => n + m.cents, 0));
      assert.ok(r.platformCutCents <= Math.floor((total * 200) / 10000));
    }
  }
});

function coop() {
  let s = newWorkspace({ name: 'Test conservation co-op', region: 'Test region', summary: 'Synthetic test only', displayName: 'Founding steward' }, { id: 'owner' }, 1, 'coop');
  let n = 1;
  const run = (op, payload = {}, actor = 'owner') => { s = applyCommand(s, { id: actor }, { op, payload }, 100 + n, `id-${n++}`); return s.audit.at(-1).id; };
  run('update_coop', { name: s.name, region: s.region, summary: s.summary, visibility: 'public' });
  const m = run('request_membership', { name: 'Second' }, 'second');
  run('member_status', { id: m, status: 'active' });
  run('member_role', { id: m, role: 'steward' });
  const propose = (extra = {}) => run('propose_charter', { title: 'Policy', text: 'Test policy', shares: s.members.map((x) => ({ id: x.id, shareBps: 5000 })), stewardshipBps: 1500, treasuryBps: 1000, days: 1, ...extra });
  const adopt = (id) => { run('vote', { id, choice: 'approve' }); run('vote', { id, choice: 'approve' }, 'second'); run('close_proposal', { id }); };
  return { get s() { return s; }, run, propose, adopt };
}

await test('SH2 SH4 a charter carries a service share only when the members voted for one', () => {
  const f = coop();
  f.adopt(f.propose());
  assert.equal(f.s.charters[0].serviceBps, 0);
  f.adopt(f.propose({ serviceBps: 200 }));
  assert.equal(f.s.charters[1].serviceBps, 200);
  assert.throws(() => f.propose({ serviceBps: 300 }), /service share/);
  assert.throws(() => f.propose({ serviceBps: 1.5 }), /service share/);
  assert.equal(f.s.charters.length, 2);
  const legacy = structuredClone(f.s.charters[0]);
  delete legacy.serviceBps;                                                      // a charter stored before this option existed
  const r = allocateCents(200000, legacy.shares.map((x, i) => ({ ...x, name: `m${i}` })), legacy.stewardshipBps, legacy.treasuryBps, legacy.serviceBps ?? 0);
  assert.equal(r.platformCutCents, 0);
});
