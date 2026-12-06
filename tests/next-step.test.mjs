// One next step (lib/next-step.mjs):
//  NS1 one step or none, from the records, in a fixed order: land, neighbour, project, crew;
//  NS2 a step never names a person, a business or a place;
//  NS3 an archived co-op has no next step;
//  NS4 a step only opens a tab.
import test from 'node:test';
import assert from 'node:assert/strict';
import { nextStep } from '../lib/next-step.mjs';
import { FIRST_KINDS } from '../lib/local-helpers-view.mjs';

const member = (i) => ({ id: `m${i}`, status: 'active', name: `PRIVATE PERSON ${i}` });
const land = { id: 'p', name: 'PRIVATE FIELD', mine: true, status: 'submitted' };
const helper = (kind, i) => ({ id: `h${i}`, name: `PRIVATE BUSINESS ${i}`, kind, status: 'reviewed', sourceUrl: 'https://private.example.org/' });
const full = () => ({ visibility: 'private', region: 'PRIVATE VALLEY', members: [member(1), member(2)], parcels: [land], projects: [{ id: 'j', name: 'PRIVATE PROJECT' }], helpers: FIRST_KINDS.map(helper), helpRequests: [] });

await test('NS1 the steps come in order: land, neighbour, project, crew, then none', () => {
  const view = { visibility: 'private', members: [member(1)], parcels: [], projects: [], helpers: [] };
  assert.deepEqual([nextStep(view).id, nextStep(view).tab], ['land', 'parcels']);
  view.parcels = [{ ...land, mine: false }, { ...land, status: 'withdrawn' }];
  assert.equal(nextStep(view).id, 'land', 'someone else\'s land and withdrawn land do not count');
  view.parcels = [land];
  assert.deepEqual([nextStep(view).id, nextStep(view).tab], ['neighbour', 'members']);
  view.members = [member(1), { id: 'x', status: 'pending' }];
  assert.equal(nextStep(view).id, 'neighbour', 'a pending request is not yet a neighbour');
  view.members = [member(1), member(2)];
  assert.deepEqual([nextStep(view).id, nextStep(view).tab], ['project', 'projects']);
  view.projects = [{ id: 'j' }];
  assert.deepEqual([nextStep(view).id, nextStep(view).tab, nextStep(view).title], ['crew-fill', 'helpers', 'Find a land trust']);
  const done = full();
  assert.equal(nextStep(done).id, 'crew-ask');
  done.helpRequests = done.helpers.map((h, i) => ({ id: `r${i}`, helperId: h.id, status: 'asked', updatedAt: i }));
  assert.equal(nextStep(done), null);
});

await test('NS2 no step names a person, a business or a place', () => {
  const views = [full(), { ...full(), helpers: [] }, { ...full(), projects: [] }, { ...full(), members: [member(1)] }, { ...full(), parcels: [] }];
  for (const view of views) {
    const step = nextStep(view);
    assert.deepEqual(Object.keys(step).sort(), ['button', 'detail', 'id', 'tab', 'title']);
    assert.doesNotMatch(JSON.stringify(step), /PRIVATE|example\.org/);
  }
});

await test('NS3 NS4 an archived co-op has no step, and reading a step changes nothing', () => {
  assert.equal(nextStep({ ...full(), helpers: [], visibility: 'archived' }), null);
  assert.equal(nextStep(undefined), null);
  const view = { ...full(), helpers: [] };
  const before = JSON.stringify(view);
  nextStep(view, { steward: true });
  assert.equal(JSON.stringify(view), before);
});
