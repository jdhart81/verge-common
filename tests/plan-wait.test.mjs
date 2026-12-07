// Waiting for a scored plan (lib/plan-wait.mjs):
//  PW1 a waiting plan says it is waiting; a place in line only when the service reports one, the time as "about";
//  PW2 a running plan says how many layouts are done and an "about" estimate at ten minutes a layout;
//  PW3 a full line's refusal reaches the member in plain words, with when to try again (1-60 minutes);
//  PW4 a failed status question is asked again; given up after five in a row, or at once when the job is gone;
//  PW5 the waiting screen never says "a few minutes".
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GIVE_UP_AFTER, GONE, MINUTES_PER_LAYOUT, afterFailure, fullLineWords, waitWords } from '../lib/plan-wait.mjs';
import { DomainError } from '../lib/domain-error.mjs';
import { DesignHostError } from '../server/design-host.mjs';
import { startPlan } from '../server/field-design.mjs';
import { statusView } from '../lib/field-design.mjs';

const panel = readFileSync(new URL('../components/field-design-panel.tsx', import.meta.url), 'utf8');

await test('PW1 a waiting plan says it is waiting, and states a place only when the service reports one', () => {
  const words = waitWords({ state: 'queued', done: 0, total: 3 });
  assert.equal(words.waiting, true);
  assert.equal(words.heading, 'Waiting its turn');
  assert.equal(words.progress, 'Not started yet');
  assert.match(words.text, /one at a time, and yours is in line/);
  assert.match(words.text, /leave and come back/);
  assert.doesNotMatch(`${words.text} ${words.progress}`, /ahead of yours|is next|should start|minutes left/i);
  assert.match(panel, /data-waiting=\{waitWords\(job\)\.waiting/);
  // with the service's counts
  assert.match(waitWords({ state: 'queued', total: 1, ahead: 0, layoutsAhead: 0 }).text, /^Plans are worked out one at a time, and yours is next\. Once yours starts/);
  assert.match(waitWords({ state: 'queued', total: 1, ahead: 1, layoutsAhead: 2 }).text, /^Plans are worked out one at a time\. 1 plan is ahead of yours, so it should start in about 20 minutes\. /);
  assert.match(waitWords({ state: 'queued', total: 1, ahead: 3, layoutsAhead: 7 }).text, /3 plans are ahead of yours, so it should start in about 70 minutes\./);
  // a count of plans with no count of layouts is read as one layout each, never as no wait
  assert.match(waitWords({ state: 'queued', total: 1, ahead: 2 }).text, /2 plans are ahead of yours, so it should start in about 20 minutes\./);
  assert.match(waitWords({ state: 'queued', total: 1, ahead: 2, layoutsAhead: 0 }).text, /about 20 minutes\./);
  for (const odd of [-1, 1.5, '2', null, Number.NaN]) assert.match(waitWords({ state: 'queued', total: 1, ahead: odd, layoutsAhead: 4 }).text, /yours is in line/, String(odd));
  // the server passes the counts on only for a waiting job, and only as whole numbers in range
  const JOB = `job-${'a'.repeat(24)}`;
  const status = (extra) => ({ schema: 'ContourJobStatus-1', job_id: JOB, state: 'queued', done: 0, total: 1, layouts: [{ id: 'a', state: 'queued' }], ...extra });
  assert.deepEqual([statusView(status({ ahead: 2, layouts_ahead: 5 }), JOB).ahead, statusView(status({ ahead: 2, layouts_ahead: 5 }), JOB).layoutsAhead], [2, 5]);
  assert.equal('ahead' in statusView(status({}), JOB), false);
  assert.equal('ahead' in statusView(status({ state: 'running', ahead: 2, layouts_ahead: 5 }), JOB), false);
  for (const bad of [-1, 2.5, '3', 5000, null]) assert.equal('ahead' in statusView(status({ ahead: bad, layouts_ahead: 1 }), JOB), false, String(bad));
  assert.equal('layoutsAhead' in statusView(status({ ahead: 1, layouts_ahead: 'many' }), JOB), false);
  assert.match(panel, /ahead: status\.ahead,/);
});

await test('PW2 a running plan counts layouts and estimates the time left as "about"', () => {
  assert.equal(MINUTES_PER_LAYOUT, 10);
  const start = waitWords({ state: 'running', done: 0, total: 3 });
  assert.equal(start.waiting, false);
  assert.equal(start.heading, 'Working out 40 years');
  assert.equal(start.progress, '0 of 3 done, about 30 minutes left');
  assert.equal(waitWords({ state: 'running', done: 2, total: 3 }).progress, '2 of 3 done, about 10 minutes left');
  assert.equal(waitWords({ state: 'running', done: 3, total: 3 }).progress, '3 of 3 done');
  // a status that is missing or odd still gives a screen, and never a negative or NaN figure
  for (const odd of [undefined, {}, { done: -4, total: 0 }, { done: 9, total: 2 }, { done: 'x', total: null }]) {
    const { progress, heading } = waitWords(odd);
    assert.equal(heading, 'Working out 40 years');
    assert.doesNotMatch(progress, /NaN|-\d|undefined/);
    assert.match(progress, /^\d+ of \d+ done/);
  }
  assert.equal(waitWords({ done: 9, total: 2 }).progress, '2 of 2 done');
});

await test('PW3 a full line is told in plain words, with when to try again', async () => {
  assert.equal(fullLineWords(300), 'Many plans are being worked out right now and the line is full. Yours was not started, and nothing you entered was lost. Try again in about 5 minutes.');
  assert.match(fullLineWords(30), /about 1 minute\.$/);
  assert.match(fullLineWords(86400), /about 60 minutes\.$/);
  for (const odd of [undefined, null, 0, -5, Number.NaN, 'soon']) assert.match(fullLineWords(odd), /about 5 minutes\.$/);
  assert.doesNotMatch(fullLineWords(300), /queue|429|job|service/i);
  // the server sends those words, not the service's own
  const boundary = { id: 'b1', geometry: { type: 'Polygon', coordinates: [[[0, 0], [0, 1], [1, 1], [0, 0]]] }, externalSearchAllowed: true, status: 'submitted', createdBy: 'owner' };
  const state = { members: [{ userId: 'owner', role: 'member', status: 'active' }], parcels: [{ id: 'p-1', createdBy: 'owner', status: 'submitted', boundaries: [boundary] }], fieldDesigns: [] };
  const designHost = { submit: async () => { throw new DesignHostError('the job queue is full; try again later', { status: 429, retryAfterS: 300 }); } };
  await assert.rejects(
    () => startPlan(state, 'owner', { parcelId: 'p-1', siteId: `site-${'a'.repeat(24)}`, layouts: [{ id: 'hedge', layout: { mode: 'perimeter_hedge', hedge_width_m: 5 } }] }, { designHost, engineVersion: '0.7.0', today: '2026-12-07' }),
    (error) => error instanceof DomainError && error.status === 429 && error.message === fullLineWords(300),
  );
});

await test('PW4 a failed status question is asked again, up to five in a row', () => {
  assert.equal(GIVE_UP_AFTER, 5);
  for (let n = 1; n < GIVE_UP_AFTER; n += 1) for (const status of [undefined, 0, 429, 500, 502, 503]) assert.equal(afterFailure(n, status).giveUp, false, `${n} ${status}`);
  assert.equal(afterFailure(GIVE_UP_AFTER, 502).giveUp, true);
  assert.equal(afterFailure(GIVE_UP_AFTER + 3, undefined).giveUp, true);
  for (const status of GONE) assert.equal(afterFailure(1, status).giveUp, true, `gone ${status}`);
  assert.deepEqual([...GONE], [404, 409, 422]);
  // the screen uses it, counts from zero after an answer, and carries the status of a refusal
  assert.match(panel, /afterFailure\(\s*failures,/);
  assert.match(panel, /failures = 0;/);
  assert.match(panel, /\{ status: response\.status \}/);
});

await test('PW5 the waiting screen makes no promise of a few minutes', () => {
  const scoring = panel.slice(panel.indexOf("{stage === 'scoring' && job && ("), panel.indexOf("{stage === 'result' && plan && ("));
  assert.doesNotMatch(scoring, /few minutes/);
  assert.match(scoring, /waitWords\(job\)\.heading/);
  assert.match(scoring, /waitWords\(job\)\.progress/);
  for (const state of ['queued', 'running']) assert.doesNotMatch(JSON.stringify(waitWords({ state, done: 0, total: 1 })), /few minutes/);
});
