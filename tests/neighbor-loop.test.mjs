// The neighbor loop (lib/neighbor-loop.mjs):
//  NL1 a member with one co-op goes straight into it; the list opens only when asked for;
//  NL2 an invitation offers "Create an account" first, then "Sign in", and neither address
//      carries the invitation;
//  NL3 the member name on the join page starts as the account's name;
//  NL4 a steward's next step is a waiting request to join, before any other;
//  NL5 a member with no land in a co-op gets the short start there, which makes no new co-op;
//  NL6 a private co-op is never told to share a public link.
// And on the home page:
//  HS5 the first action is under the headline, and again under the picture.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { JOIN_HELP, JOIN_REGISTER_PATH, inviteLine, landingCoop, needsOwnLand, workspaceSearch } from '../lib/neighbor-loop.mjs';
import { nextStep } from '../lib/next-step.mjs';
import { JOINED_PROGRESS, QUICK_DEFAULTS, QUICK_JOINED, quickStart, runQuickStart } from '../lib/quick-start.mjs';
import { invitationSignInPath } from '../lib/invitation-handoff.mjs';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const app = await read('components/network-app.tsx');
const join = await read('components/join-coop.tsx');
const ring = [[-72.8, 44.2], [-72.796, 44.2], [-72.796, 44.203], [-72.8, 44.203], [-72.8, 44.2]];
const geometry = { type: 'Polygon', coordinates: [ring] };

await test('NL1 a member with one co-op goes straight into it', () => {
  assert.equal(landingCoop({ mine: [{ id: 'c1' }] }), 'c1');
  assert.equal(landingCoop({ mine: [{ id: 'c1' }], search: '?all=1' }), '', 'the list was asked for');
  assert.equal(landingCoop({ mine: [{ id: 'c1' }], selected: 'c1' }), '', 'already in one');
  assert.equal(landingCoop({ mine: [{ id: 'c1' }, { id: 'c2' }] }), '', 'with two, the member chooses');
  assert.equal(landingCoop({ mine: [] }), '', 'with none, the short start is shown');
  for (const bad of [undefined, {}, { mine: 'x' }, { mine: [{}] }, { mine: [{ id: 7 }] }]) assert.equal(landingCoop(bad), '');
  assert.equal(workspaceSearch('a b'), '?coop=a%20b');
  assert.equal(workspaceSearch(''), '?all=1', '"All co-ops" is remembered in the address, so a reload stays on the list');
  assert.match(app, /const id = landingCoop\(\{ mine, selected, search: location\.search \}\);\s+if \(id\) queueMicrotask\(\(\) => chooseCoop\(id\)\);/);
  assert.match(app, /`\$\{location\.pathname\}\$\{afterSave && !id \? '' : workspaceSearch\(id\)\}`/);
});

await test('NL2 an invitation offers "Create an account" first, then "Sign in"', () => {
  const create = join.indexOf('Create an account'), signIn = join.indexOf('Sign in\n');
  assert.ok(create > 0 && signIn > create, 'creating an account comes first');
  assert.match(join, /className="button primary"\s+target="_top"\s+href=\{JOIN_REGISTER_PATH\}/);
  assert.match(join, /href=\{invitationSignInPath\}/);
  assert.equal(JOIN_REGISTER_PATH, '/account?mode=register&returnTo=%2Fjoin%2F');
  for (const path of [JOIN_REGISTER_PATH, invitationSignInPath]) {
    assert.doesNotMatch(path, /[0-9a-f]{8}-[0-9a-f]{4}|#|token|invit/i, 'the address holds only the way back');
    assert.match(decodeURIComponent(path), /\/join\/$/);
  }
  assert.match(JOIN_HELP, /Create an account in this tab\. Your invitation will be waiting/);
  assert.match(JOIN_HELP, /recovery code/);
});

await test('NL3 the member name starts as the account’s name', async () => {
  const page = await read('app/join/page.tsx');
  assert.match(page, /displayName=\{user\?\.displayName \?\? ''\}/);
  assert.match(join, /useState\(displayName\.slice\(0, 80\)\)/);
  assert.match(join, /value=\{name\}\s+maxLength=\{80\}\s+required/, 'it can still be changed, and is still required');
});

await test('NL4 a steward’s next step is a waiting request to join, before any other', () => {
  const view = { projects: [], parcels: [], members: [{ status: 'active' }, { status: 'pending' }] };
  const step = nextStep(view, { steward: true });
  assert.deepEqual([step.id, step.tab, step.title], ['request', 'members', 'Answer a request to join']);
  assert.doesNotMatch(`${step.title} ${step.detail} ${step.button}`, /Bea|@|\d/, 'it names nobody');
  assert.equal(nextStep(view, { steward: false }).id, 'project', 'a member who is not a steward is not asked to answer it');
  assert.equal(nextStep({ ...view, members: [{ status: 'active' }] }, { steward: true }).id, 'project');
  assert.equal(nextStep({ ...view, visibility: 'archived' }, { steward: true }), null);
  assert.equal(needsOwnLand(step), false, 'the request is answered before the steward is asked for land');
});

await test('NL5 a member with no land in a co-op gets the short start there', async () => {
  assert.equal(needsOwnLand({ id: 'project' }), true);
  assert.equal(needsOwnLand({ id: 'land' }), true);
  for (const other of [null, undefined, { id: 'outline' }, { id: 'plan' }, { id: 'neighbor' }, { id: 'request' }, { id: 'invite' }]) assert.equal(needsOwnLand(other), false);
  const plan = quickStart({ landName: 'Bea’s woods', land: 'woods', geometry, confirmed: true, joined: true });
  assert.deepEqual(plan.steps.map((step) => step.op), ['create_project', 'record_parcel', 'save_boundary'], 'no new co-op is made');
  assert.deepEqual(quickStart({ landName: 'x', land: 'woods', geometry, confirmed: true }).steps.map((step) => step.op), ['create', 'create_project', 'record_parcel', 'save_boundary']);
  assert.equal(quickStart({ landName: 'x', land: 'woods', geometry, confirmed: false, joined: true }).ok, false, 'the confirmation is still required');
  // the steps run against the joined co-op, at its version, and carry the ids forward
  const sent = [];
  const done = await runQuickStart(plan.steps, async (body) => {
    sent.push(body);
    return { version: body.version + 1, state: { projects: [{ id: 'old' }, { id: 'p9' }], parcels: [{ id: 'l9' }] } };
  }, { id: 'c1', version: 8 });
  assert.deepEqual(done, { ok: true, id: 'c1' });
  assert.deepEqual(sent.map((body) => [body.op, body.id, body.version]), [['create_project', 'c1', 8], ['record_parcel', 'c1', 9], ['save_boundary', 'c1', 10]]);
  assert.equal(sent[1].payload.projectId, 'p9');
  assert.equal(sent[2].payload.parcelId, 'l9');
  const failed = await runQuickStart(plan.steps, async (body) => { if (body.op === 'record_parcel') throw new Error('No.'); return { version: 9, state: { projects: [{ id: 'p9' }] } }; }, { id: 'c1', version: 8 });
  assert.deepEqual([failed.ok, failed.id, failed.failed, failed.message], [false, 'c1', 'record_parcel', `${JOINED_PROGRESS.record_parcel} No.`]);
  assert.doesNotMatch(Object.values(JOINED_PROGRESS).join(' '), /private co-op was made/);
  assert.match(QUICK_JOINED, /added to this co-op.*Only you and the stewards see its name and outline, unless you later choose/);
  assert.notEqual(QUICK_JOINED, QUICK_DEFAULTS);
  // WJ1: the same step the card shows, with the invite-on-join inputs (owner, this browser)
  assert.match(app, /needsOwnLand\(\s*nextStep\(state, \{\s*steward,\s*isOwner: !!data\?\.isOwner,\s*inviteOpened: inviteOpened\(localStore\(\), selected\),\s*greeted: \(\) => true,/);
  assert.match(app, /coop=\{\{\s*id: selected,\s*version: data\.version,\s*projects: state\.projects,\s*\}\}/);
  const screen = await read('components/quick-start.tsx');
  assert.match(screen, /\{coop \? QUICK_JOINED : share === 'private' \? QUICK_DEFAULTS : ''\}/);
  assert.match(screen, /joined: !!coop,/);
});

await test('NL6 a private co-op is never told to share a public link', () => {
  assert.match(inviteLine('private'), /^This co-op is private: a steward makes a single-use invitation and sends it themselves\./);
  assert.doesNotMatch(inviteLine('private'), /public/);
  assert.doesNotMatch(inviteLine(undefined), /public/);
  assert.match(inviteLine('public'), /sharing the public co-op link/);
  for (const line of [inviteLine('private'), inviteLine('public')]) assert.match(line, /Nothing is sent automatically\.$/);
  assert.match(app, /\{inviteLine\(state\.visibility\)\}/);
});

await test('HS5 the first action is under the headline, and again under the picture', async () => {
  const home = await read('components/home-content.tsx');
  const section = home.slice(home.indexOf('className="hero wrap home-hero"'), home.indexOf('</section>'));
  const marks = ['id="home-title"', 'className="actions home-hero-first"', '<RegenerationHero', 'className="home-hero-lead"'].map((mark) => section.indexOf(mark));
  assert.ok(marks.every((index) => index > 0));
  assert.deepEqual([...marks].sort((a, b) => a - b), marks);
  assert.equal(section.split('href={startLink}').length, 3, 'the same link, twice');
  const first = section.slice(marks[1], marks[2]);
  assert.match(first, /\{publicPreview \? t\.planFirstProject : t\.findMyWoods\}/);
});
