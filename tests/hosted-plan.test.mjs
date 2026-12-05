// The hosted plan (lib/hosted-plan.mjs):
//  HP1 a co-op with no approved allocation owes nothing;
//  HP2 the plan starts the calendar month (UTC) after the first approved allocation, read from the record;
//  HP3 the fee is one flat configured amount; nothing in a co-op's record changes it and the platform's share of a payout stays zero;
//  HP4 a plan payment is a treasury receipt, and a month is named by at most one receipt that has not been rejected;
//  HP5 the plan never locks a co-op;
//  HP6 with no configured fee there is no plan.
import test from 'node:test';
import assert from 'node:assert/strict';
import { newWorkspace, applyCommand } from '../lib/network.mjs';
import { allocateCents } from '../lib/allocation.mjs';
import { hostedPlan, hostedPlanConfig, planMonth, planReceipts } from '../lib/hosted-plan.mjs';
import { eraseWorkspaceState } from '../self-hosted/erasure.mjs';

const owner = { id: 'owner' };
const reviewer = { id: 'reviewer' };
const CONFIG = hostedPlanConfig({ VERGE_HOSTED_PLAN_MONTHLY_CENTS: '2500', VERGE_HOSTED_PLAN_CURRENCY: 'USD' });
const at = (iso) => Date.parse(iso);
const T0 = at('2027-03-20T12:00:00Z');

// A co-op with reviewed land and issuance records, as in allocation-reconciliation.test.mjs.
// Every money record below goes through applyCommand.
function fixture({ cents = 200000, settle = true, approve = true } = {}) {
  let state = newWorkspace({ name: 'Fictional plan co-op', region: 'Test region', summary: 'Synthetic rehearsal', displayName: 'Owner' }, owner, 1, 'coop');
  state.members[0].id = 'owner-member';
  state.members.push({ id: 'reviewer-member', userId: reviewer.id, name: 'Reviewer', role: 'steward', status: 'active' });
  state.projects = [{ id: 'project', name: 'project', visibility: 'members' }];
  state.evidence = [{ id: 'evidence', projectId: 'project', status: 'reviewed', createdBy: owner.id }];
  state.lots = [{ id: 'lot', projectId: 'project', status: 'reviewed', units: 100, createdBy: owner.id }];
  state.charters = [{ id: 'charter', version: 1, stewardshipBps: 2000, treasuryBps: 1000, shares: state.members.map((m, i) => ({ id: m.id, name: m.name, shareBps: [6000, 4000][i] })) }];
  let sequence = 0;
  const f = {
    get state() { return state; },
    run(op, payload = {}, user = owner, now = T0 + sequence) {
      const id = `command-${++sequence}`;
      state = applyCommand(state, user, { op, payload }, now, id);
      return id;
    },
    reject(op, payload, pattern, user = owner) {
      const before = structuredClone(state);
      assert.throws(() => f.run(op, payload, user), pattern);
      assert.deepEqual(state, before, 'a refused command changes nothing');
    },
  };
  if (!settle) return f;
  f.settlementId = f.run('record_settlement', { lotId: 'lot', units: 80, cents, reference: 'settlement', evidenceId: 'evidence' });
  f.run('review_settlement', { id: f.settlementId, decision: 'approve' }, reviewer);
  f.allocationId = f.run('create_allocation', { settlementId: f.settlementId, charterId: 'charter' });
  if (approve) f.run('approve_allocation', { id: f.allocationId }, reviewer);
  f.pay = (month, overrides = {}) => f.run('record_disbursement', {
    id: f.allocationId, budget: 'treasury', cents: 2500, recipientLabel: 'Hosted service', purpose: `Hosted plan ${month}`,
    reference: `plan-${month}`, evidenceId: 'evidence', planMonth: month, ...overrides,
  });
  f.review = (disbursementId, decision = 'approve') => f.run('review_disbursement', { id: f.allocationId, disbursementId, decision }, reviewer);
  return f;
}

await test('HP6 with no configured fee there is no plan', () => {
  for (const env of [{}, { VERGE_HOSTED_PLAN_MONTHLY_CENTS: '2500' }, { VERGE_HOSTED_PLAN_CURRENCY: 'USD' },
    { VERGE_HOSTED_PLAN_MONTHLY_CENTS: '0', VERGE_HOSTED_PLAN_CURRENCY: 'USD' }, { VERGE_HOSTED_PLAN_MONTHLY_CENTS: '12.5', VERGE_HOSTED_PLAN_CURRENCY: 'USD' },
    { VERGE_HOSTED_PLAN_MONTHLY_CENTS: '-5', VERGE_HOSTED_PLAN_CURRENCY: 'USD' }, { VERGE_HOSTED_PLAN_MONTHLY_CENTS: '2500', VERGE_HOSTED_PLAN_CURRENCY: 'usd' },
    { VERGE_HOSTED_PLAN_MONTHLY_CENTS: '2 percent', VERGE_HOSTED_PLAN_CURRENCY: 'USD' }])
    assert.equal(hostedPlanConfig(env), null, JSON.stringify(env));
  assert.deepEqual(CONFIG, { monthlyCents: 2500, currency: 'USD' });
  assert.deepEqual(hostedPlan(fixture().state, at('2029-01-01T00:00:00Z'), null), { status: 'off' });
});

await test('HP1 a co-op that has not been paid owes nothing, however long it has existed', () => {
  const later = at('2031-06-01T00:00:00Z');
  for (const f of [fixture({ settle: false }), fixture({ approve: false })]) {
    const plan = hostedPlan(f.state, later, CONFIG);
    assert.equal(plan.status, 'free');
    assert.equal(plan.dueCents, undefined);
    assert.equal(plan.dueMonths, undefined);
  }
});

await test('HP2 the plan starts the month after the first approved allocation', () => {
  const f = fixture();
  assert.equal(f.state.allocations[0].approvedAt >= T0, true);
  const same = hostedPlan(f.state, at('2027-03-31T23:59:59Z'), CONFIG);
  assert.equal(same.status, 'starting');
  assert.equal(same.startMonth, '2027-04');
  assert.deepEqual(same.dueMonths, []);
  assert.equal(same.dueCents, 0);
  const june = hostedPlan(f.state, at('2027-06-15T00:00:00Z'), CONFIG);
  assert.equal(june.status, 'due');
  assert.deepEqual(june.dueMonths, ['2027-04', '2027-05', '2027-06']);
  // a year boundary, and an allocation stored before approval times were kept
  const legacy = structuredClone(f.state);
  delete legacy.allocations[0].approvedAt;
  legacy.allocations[0].createdAt = at('2027-12-31T23:00:00Z');
  assert.equal(hostedPlan(legacy, at('2028-01-01T00:00:00Z'), CONFIG).startMonth, '2028-01');
  assert.equal(JSON.stringify(f.state), JSON.stringify(fixture().state), 'reading the plan changes nothing');
});

await test('HP3 the fee is flat: a payout a hundred times larger changes nothing, and the platform takes no share', () => {
  const now = at('2027-06-15T00:00:00Z');
  const small = hostedPlan(fixture({ cents: 50000 }).state, now, CONFIG);
  const large = hostedPlan(fixture({ cents: 5000000 }).state, now, CONFIG);
  assert.deepEqual(small, large);
  assert.equal(small.monthlyCents, 2500);
  assert.equal(small.dueCents, 3 * 2500);
  for (const cents of [50000, 5000000]) {
    const amounts = fixture({ cents }).state.allocations[0].amounts;
    assert.equal(amounts.platformCutCents, 0);
    assert.equal(amounts.stewardshipCents + amounts.treasuryCents + amounts.members.reduce((n, m) => n + m.cents, 0), cents);
  }
  assert.equal(allocateCents(123457, [{ id: 'a', name: 'A', shareBps: 10000 }], 1000, 1000).platformCutCents, 0);
  assert.equal(allocateCents.length, 4, 'an allocation has no parameter for a platform share');
});

await test('HP4 a plan month is paid from the treasury, once, and counts when a second steward has reviewed it', () => {
  const f = fixture();
  const now = at('2027-06-15T00:00:00Z');
  f.reject('record_disbursement', { id: f.allocationId, budget: 'stewardship', cents: 2500, recipientLabel: 'Hosted service', purpose: 'Plan', reference: 'wrong-budget', evidenceId: 'evidence', planMonth: '2027-04' }, /treasury budget/);
  for (const bad of ['2027-13', '2027-4', 'April 2027', '', 202704, {}]) f.reject('record_disbursement', { id: f.allocationId, budget: 'treasury', cents: 2500, recipientLabel: 'Hosted service', purpose: 'Plan', reference: 'bad-month', evidenceId: 'evidence', planMonth: bad }, /YYYY-MM/);
  const april = f.pay('2027-04');
  assert.equal(f.state.allocations[0].disbursements[0].planMonth, '2027-04');
  f.reject('record_disbursement', { id: f.allocationId, budget: 'treasury', cents: 2500, recipientLabel: 'Hosted service', purpose: 'Plan', reference: 'twice', evidenceId: 'evidence', planMonth: '2027-04' }, /already names this plan month/);
  let plan = hostedPlan(f.state, now, CONFIG);
  assert.deepEqual([plan.status, plan.pendingMonths, plan.paidMonths, plan.dueMonths], ['due', ['2027-04'], [], ['2027-05', '2027-06']]);
  f.review(april);
  const may = f.pay('2027-05');
  f.review(may, 'reject');                                                         // a rejected receipt frees its month
  plan = hostedPlan(f.state, now, CONFIG);
  assert.deepEqual([plan.paidMonths, plan.pendingMonths, plan.dueMonths, plan.dueCents], [['2027-04'], [], ['2027-05', '2027-06'], 5000]);
  f.review(f.pay('2027-05', { reference: 'plan-2027-05-again' }));
  f.review(f.pay('2027-06'));
  plan = hostedPlan(f.state, now, CONFIG);
  assert.deepEqual([plan.status, plan.paidMonths, plan.dueCents], ['paid', ['2027-04', '2027-05', '2027-06'], 0]);
  assert.deepEqual(planReceipts(f.state).map((r) => r.month), ['2027-04', '2027-05', '2027-06']);
  // an ordinary treasury receipt names no month and is no plan payment
  f.run('record_disbursement', { id: f.allocationId, budget: 'treasury', cents: 100, recipientLabel: 'Reserve', purpose: 'Transfer', reference: 'reserve', evidenceId: 'evidence' });
  assert.equal('planMonth' in f.state.allocations[0].disbursements.at(-1), false);
  assert.equal(planMonth('2027-04'), '2027-04');
  assert.equal(planMonth('2027-00'), null);
  // the treasury cannot pay more than it holds: 10% of 200000 is 20000
  f.reject('record_disbursement', { id: f.allocationId, budget: 'treasury', cents: 20000, recipientLabel: 'Hosted service', purpose: 'Plan', reference: 'too-much', evidenceId: 'evidence', planMonth: '2027-07' }, /exceeds/);
});

await test('HP4 a paid month stays paid when the steward who recorded it closes their account', () => {
  const f = fixture();
  f.review(f.pay('2027-04'));
  const erased = eraseWorkspaceState(f.state, owner.id);
  const state = erased.state ?? erased;
  const receipt = state.allocations[0].disbursements[0];
  assert.equal(receipt.erasureRedacted, true);
  assert.equal(receipt.planMonth, '2027-04');
  assert.deepEqual(hostedPlan(state, at('2027-04-20T00:00:00Z'), CONFIG).paidMonths, ['2027-04']);
});

await test('HP5 a co-op with unpaid months is refused nothing', () => {
  const f = fixture();
  const years = at('2029-06-15T00:00:00Z');
  assert.equal(hostedPlan(f.state, years, CONFIG).status, 'due');
  assert.equal(hostedPlan(f.state, years, CONFIG).dueMonths.length, 27);
  f.run('update_coop', { name: f.state.name, region: f.state.region, summary: 'Still working', visibility: 'private' }, owner, years);
  assert.equal(f.state.summary, 'Still working');
  f.run('record_disbursement', { id: f.allocationId, budget: 'stewardship', cents: 100, recipientLabel: 'Nursery', purpose: 'Trees', reference: 'trees', evidenceId: 'evidence' }, owner, years + 1);
  assert.equal(f.state.allocations[0].disbursements.length, 1);
});
