// How much of the planning services one member may use. A scored plan holds the one planning
// processor for about ten minutes a layout and sixteen plans may wait, so without a limit one
// account could fill the line for everyone (docs/CAPACITY.md). Pure: the clock is passed in and
// the record is a Map held by the app process. Invariants (tests in tests/plan-allowance.test.mjs):
//  PA1 one scored plan per member at a time: a second is refused until the first has finished,
//      failed, or been held for HOLD_MS;
//  PA2 at most PLANS_PER_DAY scored plans per member in any 24 hours, and at most
//      LAYOUTS_PER_PLAN layouts in one plan;
//  PA3 at most SITE_READS_PER_HOUR readings of a piece of land per member in any hour, since each
//      asks outside public services;
//  PA4 a refusal says in plain words why and when to try again, and nothing is counted for a
//      plan the planning service did not accept;
//  PA5 the record cannot grow without bound: spent entries are dropped and at most MAX_MEMBERS
//      members are held, oldest first out;
//  PA6 the limits are per member, never per co-op or per address, so one member cannot use up
//      another's.
export const PLANS_PER_DAY = 3;
export const LAYOUTS_PER_PLAN = 3;
export const SITE_READS_PER_HOUR = 20;
export const HOLD_MS = 2 * 60 * 60 * 1000;
export const MAX_MEMBERS = 20000;
const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;

const minutes = (ms) => Math.max(1, Math.ceil(ms / 60000));
const wait = (ms) => (ms >= 2 * HOUR ? `about ${Math.ceil(ms / HOUR)} hours` : `about ${minutes(ms)} ${minutes(ms) === 1 ? 'minute' : 'minutes'}`);

export function createAllowance({ store = new Map() } = {}) {
  const entry = (userId, now) => {
    let e = store.get(userId);
    if (!e) {
      e = { plans: [], reads: [], running: null };
      if (store.size >= MAX_MEMBERS) store.delete(store.keys().next().value);       // PA5
    } else store.delete(userId);                                                     // move to the newest end
    e.plans = e.plans.filter((t) => now - t < DAY);
    e.reads = e.reads.filter((t) => now - t < HOUR);
    if (e.running && now - e.running.at >= HOLD_MS) e.running = null;
    store.set(userId, e);
    return e;
  };
  const tidy = (userId) => {
    const e = store.get(userId);
    if (e && !e.plans.length && !e.reads.length && !e.running) store.delete(userId); // PA5
  };
  return {
    /** PA1, PA2: may this member start a scored plan of `layouts` layouts now? */
    mayPlan(userId, layouts, now) {
      const e = entry(userId, now);
      let refusal = null;
      if (!Number.isInteger(layouts) || layouts < 1 || layouts > LAYOUTS_PER_PLAN) refusal = { status: 422, message: `A plan works out 1 to ${LAYOUTS_PER_PLAN} layouts at a time.` };
      else if (e.running) refusal = { status: 409, message: 'A plan of yours is already being worked out. Wait for it to finish, then start the next.' };
      else if (e.plans.length >= PLANS_PER_DAY) refusal = { status: 429, message: `You have started ${PLANS_PER_DAY} scored plans in the last day, which is the most one member can. Try again in ${wait(DAY - (now - e.plans[0]))}. Sketches are not limited.` };
      tidy(userId);
      return refusal ?? { ok: true };
    },
    /** PA4: count a plan only once the planning service has accepted it. */
    planStarted(userId, jobId, now) {
      const e = entry(userId, now);
      e.plans.push(now);
      e.running = { jobId: String(jobId), at: now };
    },
    /** PA1: the member's plan has finished or failed. */
    planEnded(userId, jobId) {
      const e = store.get(userId);
      if (e?.running?.jobId === String(jobId)) e.running = null;
      tidy(userId);
    },
    /** PA3: may this member have a piece of land read now? Counts it when allowed. */
    mayRead(userId, now) {
      const e = entry(userId, now);
      if (e.reads.length >= SITE_READS_PER_HOUR) return { status: 429, message: `Your land has been read ${SITE_READS_PER_HOUR} times in the last hour, which is the most one member can. Try again in ${wait(HOUR - (now - e.reads[0]))}.` };
      e.reads.push(now);
      return { ok: true };
    },
    size: () => store.size,
  };
}
