// What a member is told while a scored plan is worked out, and when the line is full. Scored
// plans run one at a time on the planning service (docs/CAPACITY.md), so under demand most of a
// member's wait is spent in line. Pure: no request, no clock. Invariants (tests in
// tests/plan-wait.test.mjs):
//  PW1 a plan that is waiting says it is waiting. A place in line is stated only when the
//      planning service reports one, in its own counts, and the time to its turn is an estimate
//      said as "about". With no count from the service the screen states no place and no time;
//  PW2 a plan being worked out says how many layouts are done and gives an estimate of the time
//      left, said as "about", at ten minutes a layout (measured, docs/FIELD_DESIGN.md);
//  PW3 a full line's refusal reaches the member in plain words: the plan was not started, nothing
//      was lost, and when to try again, from the service's own retry time held to 1-60 minutes;
//  PW4 a status question that fails is asked again. The plan is given up only after
//      GIVE_UP_AFTER failures in a row, or at once when the service says the job is gone;
//  PW5 the waiting screen never says "a few minutes".
export const MINUTES_PER_LAYOUT = 10;
export const GIVE_UP_AFTER = 5;
export const GONE = Object.freeze([404, 409, 422]);
export const LEAVE_NOTE = 'You can leave and come back; it will be here.';

const count = (value) => (Number.isInteger(value) && value >= 0 ? value : 0);

/** PW1, PW2: the heading and lines for a job's status. `status` is statusView's answer. */
export function waitWords(status) {
  const total = Math.max(1, count(status?.total));
  const done = Math.min(total, count(status?.done));
  if (status?.state === 'queued') {
    const ahead = Number.isInteger(status.ahead) && status.ahead >= 0 ? status.ahead : null;
    const layoutsAhead = Number.isInteger(status.layoutsAhead) && status.layoutsAhead >= ahead ? status.layoutsAhead : ahead;
    const place = ahead === null
      ? 'Plans are worked out one at a time, and yours is in line.'
      : ahead === 0
        ? 'Plans are worked out one at a time, and yours is next.'
        : `Plans are worked out one at a time. ${ahead === 1 ? '1 plan is' : `${ahead} plans are`} ahead of yours, so it should start in about ${layoutsAhead * MINUTES_PER_LAYOUT} minutes.`;
    return {
      waiting: true,
      heading: 'Waiting its turn',
      text: `${place} Once yours starts, each layout takes about ${MINUTES_PER_LAYOUT} minutes. ${LEAVE_NOTE}`,
      progress: 'Not started yet',
    };
  }
  const left = (total - done) * MINUTES_PER_LAYOUT;
  return {
    waiting: false,
    heading: 'Working out 40 years',
    text: `The planting is being grown, season by season, in many simulated runs. Each layout takes about ${MINUTES_PER_LAYOUT} minutes. ${LEAVE_NOTE}`,
    progress: `${done} of ${total} done${left > 0 ? `, about ${left} minutes left` : ''}`,
  };
}

/** PW3: what a member is told when the line is full. */
export function fullLineWords(retryAfterS) {
  const minutes = Math.min(60, Math.max(1, Math.ceil((Number.isFinite(retryAfterS) && retryAfterS > 0 ? retryAfterS : 300) / 60)));
  return `Many plans are being worked out right now and the line is full. Yours was not started, and nothing you entered was lost. Try again in about ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}.`;
}

/** PW4: after a status question fails. `failures` counts this one. */
export function afterFailure(failures, status) {
  if (GONE.includes(status)) return { giveUp: true, failures };
  return { giveUp: failures >= GIVE_UP_AFTER, failures };
}
