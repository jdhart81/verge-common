// Open joins (lib/join-policy.mjs, OJ1-OJ11). Synthetic data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  MEMBER_LIMIT,
  applyCommand,
  memberView,
  newWorkspace,
  publicWorkspace,
} from '../lib/network.mjs';
import {
  OPEN_JOIN_DAILY,
  joinPolicy,
  joinStatus,
  joinedStatus,
  settleJoinPolicy,
} from '../lib/join-policy.mjs';
import { participationNotices } from '../lib/participation.mjs';
import { joinButton } from '../lib/join-policy.mjs';
import { nextStep } from '../lib/next-step.mjs';

const T0 = Date.parse('2026-12-11T12:00:00Z');
const HOUR = 3_600_000;
const PROFILE = { name: 'Test valley co-op', region: 'Test valley', summary: 'Synthetic test only' };

const coop = () => {
  let s = newWorkspace({ ...PROFILE, displayName: 'Steward' }, { id: 'owner' }, T0, 'coop');
  s.id = 'c0000000-0000-4000-8000-000000000001';
  let n = 1;
  let clock = T0;
  const run = (op, payload = {}, actor = { id: 'owner' }, at) => {
    clock = at ?? clock + 1000;
    s = applyCommand(s, actor, { op, payload }, clock, `00000000-0000-4000-8000-${String(n++).padStart(12, '0')}`);
    return s;
  };
  return {
    get s() { return s; },
    set s(v) { s = v; },
    run,
    member: (userId) => s.members.find((m) => m.userId === userId),
    join: (userId, at) => run('request_membership', { name: `Neighbor ${userId}` }, { id: userId }, at),
  };
};
const publicCoop = () => {
  const f = coop();
  f.run('update_coop', { ...PROFILE, visibility: 'public' });
  return f;
};
const openCoop = () => {
  const f = publicCoop();
  f.run('set_join_policy', { policy: 'open' });
  return f;
};

await test('OJ1 absent means approval; a new co-op starts as approval; legacy state behaves as before', () => {
  const f = coop();
  assert.equal('joinPolicy' in f.s, false);
  assert.equal(joinPolicy(f.s), 'approval');
  // a legacy public co-op with no joinPolicy field: the request waits for a steward
  const legacy = publicCoop();
  delete legacy.s.joinPolicy;
  legacy.join('neighbor');
  assert.equal(legacy.member('neighbor').status, 'pending');
  assert.equal(legacy.member('neighbor').approvedAt, undefined);
  assert.equal(legacy.s.audit.at(-1).join, undefined);
});

await test('OJ2 only a steward sets it; open is refused for private, archived or restricted; going private or restricted resets', () => {
  const priv = coop();
  assert.throws(() => priv.run('set_join_policy', { policy: 'open' }), /Only a public co-op/);
  assert.throws(() => priv.run('set_join_policy', { policy: 'anyone' }), /Choose who can join/);

  const f = publicCoop();
  f.join('member');
  f.run('member_status', { id: f.member('member').id, status: 'active' });
  assert.throws(() => f.run('set_join_policy', { policy: 'open' }, { id: 'member' }), /steward/i);
  f.run('set_join_policy', { policy: 'open' });
  assert.equal(f.s.joinPolicy, 'open');
  f.run('set_join_policy', { policy: 'approval' });
  assert.equal('joinPolicy' in f.s, false, 'approval is stored as absence');

  f.run('set_join_policy', { policy: 'open' });
  f.run('update_coop', { ...PROFILE, visibility: 'private' });
  assert.equal('joinPolicy' in f.s, false, 'going private resets to approval');

  const restricted = publicCoop();
  restricted.s.operatorRestriction = { reportId: 'r', restrictedAt: T0 };
  assert.throws(() => restricted.run('set_join_policy', { policy: 'open' }), /restricted/);

  // a restriction applied to an open co-op: the policy no longer applies and is cleared
  const held = openCoop();
  held.s.operatorRestriction = { reportId: 'r', restrictedAt: T0 };
  assert.equal(joinPolicy(held.s), 'approval');
  settleJoinPolicy(held.s);
  assert.equal('joinPolicy' in held.s, false);

  const archived = openCoop();
  archived.run('archive');
  assert.equal('joinPolicy' in archived.s, false);
  assert.throws(() => archived.run('set_join_policy', { policy: 'open' }), /archived/);
});

await test('OJ2 the operator restriction clears the policy on the server', async () => {
  const safety = await readFile(new URL('../self-hosted/safety.mjs', import.meta.url), 'utf8');
  assert.match(safety, /state\.operatorRestriction = \{[^}]*\};\s*state\.visibility = [^;]*;\s*\/\/ OJ2[^\n]*\n\s*delete state\.joinPolicy;/);
});

await test('OJ3 an open co-op takes people in at once; an approval co-op does not', () => {
  const f = openCoop();
  f.join('neighbor');
  const m = f.member('neighbor');
  assert.equal(m.status, 'active');
  assert.equal(m.approvedAt, m.joinedAt);
  const entry = f.s.audit.at(-1);
  assert.equal(entry.action, 'request_membership');
  assert.equal(entry.join, 'open');
  assert.equal(entry.id, m.id);
  assert.equal(joinedStatus(f.s, 'neighbor'), 'active');

  // a single-use invitation into an open co-op also lands active
  f.run('create_invitation', { label: 'For a neighbor', tokenHash: 'a'.repeat(64) });
  f.run('accept_invitation', { name: 'Invited neighbor', tokenHash: 'a'.repeat(64) }, { id: 'invited' });
  assert.equal(f.member('invited').status, 'active');
  assert.equal(f.s.audit.at(-1).join, 'open');

  const a = publicCoop();
  a.join('neighbor');
  assert.equal(a.member('neighbor').status, 'pending');
  assert.equal(a.s.audit.at(-1).join, undefined);
  assert.equal(joinedStatus(a.s, 'neighbor'), 'pending');
  a.run('create_invitation', { label: 'For a neighbor', tokenHash: 'b'.repeat(64) });
  a.run('accept_invitation', { name: 'Invited neighbor', tokenHash: 'b'.repeat(64) }, { id: 'invited' });
  assert.equal(a.member('invited').status, 'pending');
});

await test('OJ4 open joins keep every guard: member limit, earlier membership, name safety, archive, paused growth', () => {
  const full = openCoop();
  for (let i = full.s.members.length; i < MEMBER_LIMIT; i++)
    full.s.members.push({ id: `m-${i}`, userId: `u-${i}`, name: `Member ${i}`, role: 'member', status: 'active', joinedAt: T0 });
  assert.throws(() => full.join('one-more'), /member limit/);

  const f = openCoop();
  f.join('neighbor');
  f.run('member_status', { id: f.member('neighbor').id, status: 'removed' });
  assert.throws(() => f.join('neighbor'), /already have a membership/);
  assert.throws(() => f.run('request_membership', { name: 'I will kill you' }, { id: 'rude' }), /./);
  assert.equal(f.member('rude'), undefined);

  // paused growth: the decision is pending, and the capacity guard still refuses the command
  assert.equal(joinStatus(f.s, { now: T0, growthPaused: true }), 'pending');
  const paused = openCoop();
  for (let i = paused.s.audit.length; i < 4500; i++) paused.s.audit.push({ id: `a-${i}`, sequence: i + 1, action: 'note', actorId: 'owner', at: T0 });
  assert.throws(() => paused.join('late'), /paused/);
  assert.equal(paused.member('late'), undefined);

  const archived = openCoop();
  archived.run('archive');
  assert.throws(() => archived.join('late'), /archived/);
});

await test('OJ5 at most OPEN_JOIN_DAILY open joins in any rolling 24 hours; past that, pending', () => {
  assert.equal(OPEN_JOIN_DAILY, 20);
  const f = openCoop();
  const start = T0 + HOUR;
  for (let i = 0; i < OPEN_JOIN_DAILY; i++) f.join(`n${i}`, start + i * 60_000);
  assert.equal(f.s.members.filter((m) => m.status === 'active').length, OPEN_JOIN_DAILY + 1);
  f.join('n20', start + 30 * 60_000);
  assert.equal(f.member('n20').status, 'pending', 'the 21st in 24 hours waits for review');
  assert.equal(f.s.audit.at(-1).join, undefined);
  // a day after the first of them, room opens again
  f.join('n21', start + 24 * HOUR + 1);
  assert.equal(f.member('n21').status, 'active');
});

await test('OJ6 a steward removes an open joiner, and blocking works as before', () => {
  const f = openCoop();
  f.join('neighbor');
  f.join('other');
  f.run('block_member', { id: f.member('neighbor').id }, { id: 'other' });
  assert.deepEqual(f.s.blocks.map((b) => [b.userId, b.blockedUserId]), [['other', 'neighbor']]);
  f.run('member_status', { id: f.member('neighbor').id, status: 'removed' });
  assert.equal(f.member('neighbor').status, 'removed');
  assert.throws(() => memberView(f.s, 'neighbor'), /membership is required/i);
});

await test('OJ7 an open joiner sees only what any active member saw: other members’ land stays hidden', () => {
  const build = (open) => {
    const f = open ? openCoop() : publicCoop();
    f.join('landowner');
    if (!open) f.run('member_status', { id: f.member('landowner').id, status: 'active' });
    f.s.parcels.push({ id: 'p-1', name: 'SYNTHETIC LAND', createdBy: 'landowner', status: 'recorded', boundaries: [] });
    f.join('newcomer');
    if (!open) f.run('member_status', { id: f.member('newcomer').id, status: 'active' });
    return memberView(f.s, 'newcomer');
  };
  const open = build(true);
  const approved = build(false);
  assert.deepEqual(open.state.parcels, []);
  assert.doesNotMatch(JSON.stringify(open.state.parcels), /SYNTHETIC LAND/);
  const keys = (v) => v.state.members.map((m) => Object.keys(m).sort().join(','));
  assert.deepEqual(keys(open), keys(approved), 'member records carry the same fields');
  const top = (v) => new Set(Object.keys(v.state));
  const added = [...top(open)].filter((k) => !top(approved).has(k));
  assert.deepEqual(added, ['joinPolicy'], 'only the co-op’s own setting, which the invite message needs (WJ3)');
  assert.equal(open.role, 'member');
});

await test('OJ8 the public page says open only for a public, open, moderated, unrestricted co-op', () => {
  const f = openCoop();
  assert.equal(publicWorkspace(f.s).joinPolicy, 'open');
  assert.equal('joinPolicy' in publicWorkspace(publicCoop().s), false);

  const restricted = openCoop();
  restricted.s.operatorRestriction = { reportId: 'r', restrictedAt: T0 };
  assert.equal('joinPolicy' in publicWorkspace(restricted.s), false);

  const review = openCoop();
  review.s.summary = 'I will kill you';
  assert.equal('joinPolicy' in publicWorkspace(review.s), false);

  const privateOpen = openCoop();
  privateOpen.s.visibility = 'private'; // even a stale stored value is never shown
  assert.equal('joinPolicy' in publicWorkspace(privateOpen.s), false);
});

await test('OJ9 only the founding steward appoints stewards; any steward approves, removes and sets the policy', () => {
  const f = publicCoop();
  f.join('co');
  f.run('member_status', { id: f.member('co').id, status: 'active' });
  f.run('member_role', { id: f.member('co').id, role: 'steward' });
  f.join('a');
  f.join('b');
  f.run('member_status', { id: f.member('a').id, status: 'active' }, { id: 'co' });
  assert.equal(f.member('a').status, 'active');
  assert.throws(() => f.run('member_role', { id: f.member('a').id, role: 'steward' }, { id: 'co' }), /founding steward/);
  f.run('set_join_policy', { policy: 'open' }, { id: 'co' });
  assert.equal(f.s.joinPolicy, 'open');
  f.run('member_status', { id: f.member('a').id, status: 'removed' }, { id: 'co' });
  assert.equal(f.member('a').status, 'removed');
  f.run('member_status', { id: f.member('b').id, status: 'active' }, { id: 'co' });
  f.run('member_role', { id: f.member('b').id, role: 'steward' });
  assert.throws(() => f.run('member_status', { id: f.member('b').id, status: 'removed' }, { id: 'co' }), /founding steward/);
  assert.throws(() => f.run('member_role', { id: f.member('b').id, role: 'member' }, { id: 'co' }), /founding steward/);
});

await test('OJ10 an open join is an FYI to stewards; the request step is for pending members only', () => {
  const f = openCoop();
  f.join('neighbor');
  const notices = participationNotices(f.s, 'owner', T0);
  const joined = notices.filter((n) => n.kind === 'joined');
  assert.deepEqual(joined.map((n) => n.text), ['Neighbor neighbor joined.']);
  assert.equal(notices.some((n) => n.id.startsWith('request:')), false, 'never an approval ask');
  assert.notEqual(nextStep(memberView(f.s, 'owner').state, { steward: true })?.id, 'request');
  // the joiner is not told about themselves, and ordinary members get no FYI
  assert.equal(participationNotices(f.s, 'neighbor', T0).some((n) => n.kind === 'joined'), false);

  const a = publicCoop();
  a.join('neighbor');
  const asks = participationNotices(a.s, 'owner', T0);
  assert.equal(asks.filter((n) => n.id.startsWith('request:')).length, 1);
  assert.equal(asks.some((n) => n.kind === 'joined'), false);
  assert.equal(nextStep(memberView(a.s, 'owner').state, { steward: true }).id, 'request');
});

await test('OJ11 MCP cannot send set_join_policy, member_status or member_role', async () => {
  const source = await readFile(new URL('../mcp/server.mjs', import.meta.url), 'utf8');
  const start = source.indexOf('const commandSchema');
  const end = source.indexOf(']);', start);
  assert.ok(start > 0 && end > start);
  const ops = [...source.slice(start, end).matchAll(/op:\s*z\s*\.literal\('([a-z_]+)'\)/g)].map((m) => m[1]);
  assert.deepEqual(ops.sort(), ['create_project', 'create_task', 'event_rsvp', 'post_update', 'task_status']);
  for (const op of ['set_join_policy', 'member_status', 'member_role', 'request_membership', 'accept_invitation'])
    assert.equal(ops.includes(op), false, op);
  assert.doesNotMatch(source, /set_join_policy/);
});

await test('D stewards choose who can join; the button says Join or Ask to join; an open join lands inside', async () => {
  assert.equal(joinButton('open'), 'Join');
  assert.equal(joinButton(undefined), 'Ask to join');
  assert.equal(joinButton('approval'), 'Ask to join');
  const app = await readFile(new URL('../components/network-app.tsx', import.meta.url), 'utf8');
  assert.match(app, /data-join-policy-form/);
  assert.match(app, /'Anyone, straight away \(you can remove people\)'/);
  assert.match(app, /'A steward approves each request'/);
  assert.match(app, /mutate\('set_join_policy', p\)/);
  assert.match(app, /title=\{joinButton\(data\.coop\.joinPolicy\) as string\}/);
  // from the public page the co-op opens in the workspace; inside the workspace it is chosen
  assert.match(app, /status === 'active'\) \{\s*if \(mode === 'network'\) \{[\s\S]*?const inside = `\/workspace\/\$\{workspaceSearch\(selected\)\}`;[\s\S]*?\}\s*chooseCoop\(selected, true\);/);
  const activity = await readFile(new URL('../components/activity-join.tsx', import.meta.url), 'utf8');
  assert.match(activity, /joinButton\(policy\)/);
  assert.match(activity, /v\.status === 'active' \? 'active' : 'pending'/);
  for (const route of ['../app/api/workspaces/route.ts', '../app/api/invitations/route.ts'])
    assert.match(await readFile(new URL(route, import.meta.url), 'utf8'), /status: joinedStatus\(/);
});
