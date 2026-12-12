// The short start (lib/quick-start.mjs):
//  QS1 one screen asks for a name, an outline and the member's confirmation, and no more;
//  QS2 nothing new on the server: the existing four commands, in order, each with its own request id;
//  QS3 no consent is assumed; sending the location outside is a separate choice, off unless chosen;
//  QS4 what is filled in for the member is said on the screen;
//  QS5 a step that fails hides nothing and leads to whatever was made;
//  QS6 offered only to a signed-in member with no co-op, once the list has loaded; the full form stays.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { QUICK_CONFIRM, QUICK_CONSENT_REFERENCE, QUICK_DEFAULTS, QUICK_OUTSIDE, QUICK_PROGRESS, QUICK_STEPS, quickStart, runQuickStart } from '../lib/quick-start.mjs';
import { applyCommand, newWorkspace } from '../lib/network.mjs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const screen = read('../components/quick-start.tsx');
const app = read('../components/network-app.tsx');
const route = read('../app/api/workspaces/route.ts');
const geometry = { type: 'Polygon', coordinates: [[[-40, 30], [-39.996, 30], [-39.996, 30.003], [-40, 30.003], [-40, 30]]] };
let n = 0;
const newId = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
const good = (extra = {}) => quickStart({ landName: '  Back   woods ', geometry, confirmed: true, newId, ...extra });

await test('QS1 the screen asks for a name, an outline and one confirmation', () => {
  const inputs = [...screen.matchAll(/name="([a-zA-Z]+)"/g)].map((m) => m[1]);
  // GS1 adds the public-or-private choice and the town name for a landowner starting alone
  assert.deepEqual(inputs, ['landName', 'confirmed', 'outside', 'share', 'place', 'share']);
  assert.match(screen, /<DrawLand value=\{outline\} onChange=\{setOutline\}/);
  assert.equal(quickStart({ landName: ' ', geometry, confirmed: true }).error, 'Give your land a name.');
  assert.match(quickStart({ landName: 'x', geometry: null, confirmed: true }).error, /^Draw the outline of your land first\./);
  assert.match(quickStart({ landName: 'x', geometry: { type: 'Polygon', coordinates: [[[0, 0], [1, 1], [0, 0]]] }, confirmed: true }).error, /^Draw the outline/);
  assert.equal(good().ok, true);
});

await test('QS2 the steps are the existing commands, and the domain accepts them as sent', async () => {
  const plan = good();
  assert.deepEqual(plan.steps.map((s) => s.op), [...QUICK_STEPS]);
  assert.deepEqual([...QUICK_STEPS], ['create', 'create_project', 'record_parcel', 'save_boundary']);
  assert.equal(new Set(plan.steps.map((s) => s.requestId)).size, 4);
  assert.equal(plan.steps[0].payload.name, 'Back woods');
  assert.equal('displayName' in plan.steps[0].payload, false, 'the member’s name is the account’s');
  assert.match(route, /displayName:\s*data\.payload\?\.displayName \|\|\s*\(await getChatGPTUser\(\)\)\?\.displayName/);
  // run them through the real domain code, as the route does
  const user = { id: 'u1' };
  let state = null;
  let version = 0;
  const result = await runQuickStart(plan.steps, async (body) => {
    if (body.op === 'create') { state = newWorkspace({ ...body.payload, displayName: 'Synthetic Member' }, user, 1, body.requestId); return { id: state.id }; }
    assert.equal(body.version, version);
    state = applyCommand(state, user, { op: body.op, payload: body.payload }, 2 + version, crypto.randomUUID());
    version += 1;
    return { version, state };
  });
  assert.deepEqual(result, { ok: true, id: state.id });
  assert.equal(state.visibility, 'private');
  assert.deepEqual([state.members.length, state.projects.length, state.parcels.length, state.parcels[0].boundaries.length], [1, 1, 1, 1]);
  assert.equal(state.parcels[0].createdBy, 'u1');
  assert.equal(state.parcels[0].projectId, state.projects[0].id);
  assert.ok(state.parcels[0].areaSquareMetres > 100000 && state.parcels[0].areaSquareMetres < 140000);
  assert.doesNotMatch(read('../lib/network.mjs'), /quick_start/);
});

await test('QS3 no consent is assumed, and the outside-services choice is stored as chosen', () => {
  for (const confirmed of [false, undefined, 'yes', 1]) assert.equal(quickStart({ landName: 'x', geometry, confirmed }).ok, false, String(confirmed));
  assert.equal(good().steps[3].payload.externalSearchAllowed, false);
  assert.equal(good({ outside: true }).steps[3].payload.externalSearchAllowed, true);
  for (const odd of ['true', 1, null]) assert.equal(good({ outside: odd }).steps[3].payload.externalSearchAllowed, false, String(odd));
  assert.equal(good().steps[2].payload.consentReference, QUICK_CONSENT_REFERENCE);
  assert.match(screen, /useState\(false\);\s*const \[outside, setOutside\] = useState\(false\)/);
  assert.match(QUICK_CONFIRM, /my land, or I have the owner’s permission/);
  assert.match(QUICK_OUTSIDE, /planning services/);
  assert.match(QUICK_OUTSIDE, /Copernicus/);
});

await test('QS4 the screen says what is filled in for the member', () => {
  for (const word of [/private co-op/, /only you in it/, /country and currency follow where your land is/, /you can change them/, /Nobody else sees your land/]) assert.match(QUICK_DEFAULTS, word);
  assert.match(screen, /\{coop \? QUICK_JOINED : share === 'public' \? '' : QUICK_DEFAULTS\}/);
  const { payload } = good().steps[0];
  // the test land is outside the United States and no browser region is given, so nothing is assumed (CV6)
  assert.deepEqual([payload.country, payload.currency], ['Not set yet', 'USD']);
  assert.doesNotMatch(QUICK_DEFAULTS, /United States|dollars/);
});

await test('QS5 a failed step says how far it got and leads to what was made', async () => {
  for (const [failAt, id] of [['create', ''], ['create_project', 'c1'], ['record_parcel', 'c1'], ['save_boundary', 'c1']]) {
    const result = await runQuickStart(good().steps, async (body) => {
      if (body.op === failAt) throw new Error('The server said no.');
      return body.op === 'create' ? { id: 'c1' } : { version: 1, state: { projects: [{ id: 'j' }], parcels: [{ id: 'p' }] } };
    });
    assert.deepEqual([result.ok, result.id, result.failed], [false, id, failAt]);
    assert.equal(result.message, `${QUICK_PROGRESS[failAt]} The server said no.`);
  }
  assert.match(screen, /if \(!result\.ok\) setError\(result\.message\);\s*if \(result\.id\) onDone\(result\.id, result\.ok\);/);
});

await test('QS6 offered only to a signed-in member with no co-op, and the full form stays', () => {
  assert.match(app, /\{signedIn && mineLoaded && !mine\.length && \(\s*<QuickStart/);
  assert.match(app, /chooseCoop\(coopId, true\);\s*if \(planned\) setWorkspaceTab\('design'\);/, 'the tab is set after the co-op is chosen, which resets it');
  assert.match(app, /title="Start a co-op workspace"/);
});
