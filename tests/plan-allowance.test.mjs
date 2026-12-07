// One member's share of the planning services (lib/plan-allowance.mjs):
//  PA1 one scored plan per member at a time; PA2 three a day, three layouts a plan;
//  PA3 twenty land readings an hour; PA4 plain refusals, and nothing counted for a plan not accepted;
//  PA5 the record is bounded; PA6 limits are per member.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { HOLD_MS, LAYOUTS_PER_PLAN, MAX_MEMBERS, PLANS_PER_DAY, SITE_READS_PER_HOUR, createAllowance } from '../lib/plan-allowance.mjs';

const route = readFileSync(new URL('../app/api/field-design/route.ts', import.meta.url), 'utf8');
const MIN = 60000;
const HOUR = 60 * MIN;

await test('PA1 one scored plan per member at a time', () => {
  const a = createAllowance();
  assert.deepEqual(a.mayPlan('u', 1, 0), { ok: true });
  a.planStarted('u', 'job-1', 0);
  const second = a.mayPlan('u', 1, MIN);
  assert.equal(second.status, 409);
  assert.match(second.message, /already being worked out/);
  a.planEnded('u', 'job-other');
  assert.equal(a.mayPlan('u', 1, 2 * MIN).status, 409, 'another job ending does not free the member');
  a.planEnded('u', 'job-1');
  assert.deepEqual(a.mayPlan('u', 1, 3 * MIN), { ok: true });
  // a plan whose end was never seen stops holding the member after HOLD_MS
  a.planStarted('u', 'job-2', 3 * MIN);
  assert.equal(a.mayPlan('u', 1, 3 * MIN + HOLD_MS - 1).status, 409);
  assert.deepEqual(a.mayPlan('u', 1, 3 * MIN + HOLD_MS), { ok: true });
  assert.match(route, /if \(data\.action === 'status' && result\.finished\) allowance\.planEnded\(user\.id, result\.jobId\);/);
});

await test('PA2 three plans in any 24 hours and three layouts a plan', () => {
  assert.deepEqual([PLANS_PER_DAY, LAYOUTS_PER_PLAN], [3, 3]);
  const a = createAllowance();
  for (let i = 0; i < PLANS_PER_DAY; i += 1) { assert.deepEqual(a.mayPlan('u', 1, i * HOUR), { ok: true }); a.planStarted('u', `j${i}`, i * HOUR); a.planEnded('u', `j${i}`); }
  const fourth = a.mayPlan('u', 1, 3 * HOUR);
  assert.equal(fourth.status, 429);
  assert.match(fourth.message, /Try again in about 21 hours\. Sketches are not limited\.$/);
  assert.equal(a.mayPlan('u', 1, 24 * HOUR - 1).status, 429);
  assert.deepEqual(a.mayPlan('u', 1, 24 * HOUR), { ok: true }, 'the first one has aged out');
  for (const layouts of [0, 4, 8, 1.5, '2', undefined]) assert.equal(createAllowance().mayPlan('v', layouts, 0).status, 422, String(layouts));
  assert.deepEqual(createAllowance().mayPlan('v', 3, 0), { ok: true });
});

await test('PA3 twenty land readings in any hour', () => {
  const a = createAllowance();
  for (let i = 0; i < SITE_READS_PER_HOUR; i += 1) assert.deepEqual(a.mayRead('u', i * MIN), { ok: true });
  const next = a.mayRead('u', 20 * MIN);
  assert.equal(next.status, 429);
  assert.match(next.message, /Try again in about 40 minutes\.$/);
  assert.deepEqual(a.mayRead('u', HOUR), { ok: true });
});

await test('PA4 refusals are plain, and a plan the service did not accept is not counted', () => {
  const a = createAllowance();
  for (let i = 0; i < 10; i += 1) assert.deepEqual(a.mayPlan('u', 1, i), { ok: true }, 'asking is not using');
  for (const refusal of [createAllowance().mayPlan('x', 9, 0), a.mayRead('u', 0)]) if (!refusal.ok) assert.doesNotMatch(refusal.message, /queue|job|429|rate limit/i);
  // the route counts only after the action returned
  const check = route.indexOf('allowance.mayPlan(');
  const act = route.indexOf('const result = await action(state, user.id, data, hosts);');
  const count = route.indexOf('allowance.planStarted(user.id, result.jobId, now);');
  assert.ok(check > 0 && check < act && act < count);
});

await test('PA5 the record is bounded and spent entries are dropped', () => {
  const store = new Map();
  const a = createAllowance({ store });
  a.mayPlan('idle', 1, 0);
  assert.equal(store.size, 0, 'a member who only asked leaves nothing behind');
  a.mayRead('u', 0);
  assert.equal(store.size, 1);
  a.mayPlan('u', 1, 2 * HOUR);
  assert.equal(store.size, 0, 'an entry with nothing left in it is dropped');
  for (let i = 0; i < MAX_MEMBERS + 50; i += 1) a.mayRead(`m${i}`, 0);
  assert.equal(store.size, MAX_MEMBERS);
  assert.equal(store.has('m0'), false, 'the oldest goes first');
  assert.equal(store.has(`m${MAX_MEMBERS + 49}`), true);
});

await test('PA6 limits are per member', () => {
  const a = createAllowance();
  a.planStarted('one', 'j', 0);
  for (let i = 0; i < SITE_READS_PER_HOUR; i += 1) a.mayRead('one', 0);
  assert.deepEqual(a.mayPlan('two', 1, 0), { ok: true });
  assert.deepEqual(a.mayRead('two', 0), { ok: true });
  assert.match(route, /allowance\.mayPlan\(user\.id,/);
  assert.match(route, /allowance\.mayRead\(user\.id, now\)/);
});
