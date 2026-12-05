// The hosted plan: how a co-op pays for the hosted service. A flat monthly amount, paid from the
// treasury share its members voted for, starting only once the co-op has been paid. Invariants
// (tests in tests/hosted-plan.test.mjs):
//  HP1 a co-op with no approved allocation owes nothing;
//  HP2 the plan starts the calendar month (UTC) after the co-op's first approved allocation. The
//      start is read from the co-op's record; nobody sets it;
//  HP3 the fee is one flat amount from the operator's configuration. Nothing in a co-op's record
//      changes it: not the size of a payout, not its land, not its members. The platform's share
//      of a payout stays zero;
//  HP4 a plan payment is a treasury receipt. Only a treasury receipt can name a plan month, and a
//      month is named by at most one receipt that has not been rejected;
//  HP5 the plan never locks a co-op. No command is refused because a month is unpaid;
//  HP6 with no configured fee there is no plan: nothing is due and no amount is shown.
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
export const HOSTED_PLAN_MONTHS_SHOWN = 36;

// HP6: the fee exists only when the operator has set both values.
export function hostedPlanConfig(env = {}) {
  const cents = Number(env.VERGE_HOSTED_PLAN_MONTHLY_CENTS);
  const currency = String(env.VERGE_HOSTED_PLAN_CURRENCY ?? '');
  if (!Number.isSafeInteger(cents) || cents < 1 || cents > 10_000_000) return null;
  if (!/^[A-Z]{3}$/.test(currency)) return null;
  return Object.freeze({ monthlyCents: cents, currency });
}

/** A plan month as written on a receipt, or null when it is not one. */
export function planMonth(value) {
  return typeof value === 'string' && MONTH.test(value) ? value : null;
}

const monthOf = (ms) => new Date(ms).toISOString().slice(0, 7);
const nextMonth = (month) => {
  const [year, m] = month.split('-').map(Number);
  return m === 12 ? `${year + 1}-01` : `${year}-${String(m + 1).padStart(2, '0')}`;
};

// HP4: every receipt in the record that names a plan month and has not been rejected.
export function planReceipts(state) {
  return (state.allocations ?? []).flatMap((allocation) =>
    (allocation.disbursements ?? [])
      .filter((receipt) => receipt.planMonth && receipt.status !== 'rejected')
      .map(({ id, planMonth: month, cents, status }) => ({ id, allocationId: allocation.id, month, cents, status })));
}

/** Where a co-op stands on the hosted plan at `now` (ms). Reads the record; changes nothing. */
export function hostedPlan(state, now, config) {
  if (!config) return { status: 'off' };                                          // HP6
  const approved = (state.allocations ?? []).filter((allocation) => allocation.status === 'approved');
  if (!approved.length) return { status: 'free', monthlyCents: config.monthlyCents, currency: config.currency }; // HP1
  const first = Math.min(...approved.map((allocation) => allocation.approvedAt ?? allocation.createdAt));
  const startMonth = nextMonth(monthOf(first));                                   // HP2
  const receipts = planReceipts(state);
  const named = (status) => new Set(receipts.filter((receipt) => receipt.status === status).map((receipt) => receipt.month));
  const paid = named('reviewed'), pending = named('submitted');
  const months = [];
  for (let month = startMonth, last = monthOf(now); month <= last; month = nextMonth(month)) months.push(month);
  const shown = months.slice(-HOSTED_PLAN_MONTHS_SHOWN);
  const dueMonths = shown.filter((month) => !paid.has(month) && !pending.has(month));
  const status = !months.length ? 'starting' : dueMonths.length ? 'due' : shown.some((month) => pending.has(month)) ? 'recorded' : 'paid';
  return {
    status,
    startMonth,
    monthlyCents: config.monthlyCents,                                            // HP3: from configuration only
    currency: config.currency,
    paidMonths: shown.filter((month) => paid.has(month)),
    pendingMonths: shown.filter((month) => pending.has(month)),
    dueMonths,
    dueCents: dueMonths.length * config.monthlyCents,
  };
}
