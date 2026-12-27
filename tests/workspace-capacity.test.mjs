import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { applyCommand, newWorkspace, memberView, publicWorkspace } from '../lib/network.mjs';
import { WORKSPACE_CAPACITY as limits, workspaceBytes, corridorBytes, workspaceCapacity, workspaceCapacityIssue, isWorkspaceSafetyCommand } from '../lib/workspace-capacity.mjs';
import { createSafety } from '../self-hosted/safety.mjs';

const owner = { id: randomUUID() };
const participant = { id: randomUUID() };
function fixture() {
  const state = newWorkspace({ name: 'Capacity test', summary: 'Synthetic fixture only', region: 'Test', displayName: 'Test steward' }, owner, 1, randomUUID());
  state.members.push({ id: randomUUID(), userId: participant.id, name: 'Test participant', role: 'member', status: 'active' });
  state.projects.push({ id: randomUUID(), name: 'Habitat', summary: 'Synthetic fixture', region: 'Test', kind: 'ecohedge', status: 'active', visibility: 'members' });
  state.updates.push({ id: randomUUID(), projectId: state.projects[0].id, text: 'Synthetic update', createdBy: participant.id, author: 'Test participant', visibility: 'members', hidden: false });
  return state;
}
function fillBytes(state, target) {
  state.retainedFixture = '';
  state.retainedFixture = 'x'.repeat(target - workspaceBytes(state));
  assert.equal(workspaceBytes(state), target);
  return state;
}
function fillAudit(state, count) {
  // Isolate the audit-count guard from the independent byte guard.
  state.audit = Array.from({ length: count }, (_, i) => ({ sequence: i + 1 }));
  return state;
}
function run(state, op, payload = {}, user = owner) {
  return applyCommand(state, user, { op, payload }, 100, randomUUID());
}
function appendReceipt(state) {
  Object.assign(state.audit.at(-1), {
    requestHash: 'a'.repeat(64), previousHash: 'b'.repeat(64),
    stateHash: 'c'.repeat(64), commitmentNonce: randomUUID(), hash: 'd'.repeat(64),
  });
  return state;
}

await test('ordinary activity stops before either hard cap while bounded safety actions retain every prior record', () => {
  for (const state of [fillAudit(fixture(), limits.growthAuditEntries), fillBytes(fixture(), limits.growthBytes)]) {
    const before = structuredClone(state);
    assert.throws(() => run(state, 'create_task', { projectId: state.projects[0].id, title: 'New work', detail: 'Synthetic', dueAt: 0 }), /New co-op activity is paused/);
    assert.deepEqual(state, before);
    const next = run(state, 'hide_update', { id: state.updates[0].id });
    assert.equal(next.updates[0].hidden, true);
    assert.deepEqual(next.audit.slice(0, -1), before.audit);
    assert.equal(next.audit.at(-1).action, 'hide_update');
    assert.deepEqual(state, before, 'the supplied snapshot remains untouched');
    assert.equal(workspaceCapacity(next).level, 'safety_only');
  }
});

await test('soft boundaries account for the full persisted receipt and UTF-8 bytes', () => {
  const state = fillBytes(fixture(), limits.growthBytes - 200);
  const input = { op: 'create_task', payload: { projectId: state.projects[0].id, title: 'New work', detail: '', dueAt: 0 } };
  assert.throws(() => applyCommand(state, owner, input, 100, randomUUID()), /New co-op activity is paused/);
  const safetyState = fillBytes(fixture(), limits.hardBytes - 1000);
  const reserved = run(safetyState, 'hide_update', { id: safetyState.updates[0].id });
  const before = workspaceBytes(reserved);
  appendReceipt(reserved);
  assert.equal(workspaceBytes(reserved), before, 'SC5: a receipt is counted, not weighed');
  assert.ok(before <= limits.hardBytes);
  const unicode = fixture();
  unicode.summary = '🌳'.repeat(50);
  assert.equal(workspaceBytes(unicode) - JSON.stringify(unicode).length, 100);
});

await test('the audit reserve is bounded and exhausted writes leave the original history unchanged', () => {
  const state = fillAudit(fixture(), limits.hardAuditEntries - 1);
  const final = run(state, 'hide_update', { id: state.updates[0].id });
  assert.equal(final.audit.length, limits.hardAuditEntries);
  assert.equal(workspaceCapacity(final).level, 'full');
  const snapshot = structuredClone(final);
  assert.throws(() => run(final, 'archive'), /safety storage limit/);
  assert.deepEqual(final, snapshot);
  const bytesFull = fillBytes(fixture(), limits.hardBytes - 100);
  assert.throws(() => run(bytesFull, 'report_content', { kind: 'update', targetId: bytesFull.updates[0].id, reason: 'x'.repeat(400) }, participant), /safety storage limit/);
  assert.equal(workspaceBytes(bytesFull), limits.hardBytes - 100);
});

await test('reserve classification cannot approve members, grant roles, expose records or insert profile text', () => {
  const state = fillAudit(fixture(), limits.growthAuditEntries);
  const target = state.members[1];
  for (const input of [
    { op: 'member_status', payload: { id: target.id, status: 'active' } },
    { op: 'member_role', payload: { id: target.id, role: 'steward' } },
    { op: 'project_status', payload: { id: state.projects[0].id, status: 'active', visibility: 'public' } },
    { op: 'update_coop', payload: { ...state, visibility: 'private', summary: 'Changed profile' } },
    { op: 'respond_partner_invitation', payload: { decision: 'accept' } },
  ]) assert.equal(isWorkspaceSafetyCommand(state, owner, input), false);
  const privateInput = { op: 'update_coop', payload: { name: state.name, region: state.region, summary: state.summary, visibility: 'private' } };
  assert.equal(isWorkspaceSafetyCommand(state, owner, privateInput), true);
  assert.equal(isWorkspaceSafetyCommand(state, owner, { op: 'end_partner_participation' }), true);
  assert.equal(isWorkspaceSafetyCommand(state, owner, { op: 'respond_partner_invitation', payload: { decision: 'decline' } }), true);
  assert.throws(() => run(state, 'member_status', { id: target.id, status: 'removed' }, participant), /steward/);
  assert.equal(run(state, 'member_status', { id: target.id, status: 'removed' }).members[1].status, 'removed');
  assert.throws(() => run(state, 'member_role', { id: target.id, role: 'steward' }), /New co-op activity is paused/);
});

await test('archived co-ops retain authorized reporting, personal blocking, revocation and membership exit', () => {
  const state = fillAudit(fixture(), limits.growthAuditEntries);
  state.visibility = 'archived';
  state.invitations.push({ id: randomUUID(), revoked: false });
  assert.throws(() => run(state, 'create_project', { name: 'New', summary: 'New', region: 'Test', kind: 'ecohedge' }), /archived/);
  assert.throws(() => run(state, 'update_coop', { name: state.name, region: state.region, summary: state.summary, visibility: 'private' }), /archived/);
  assert.equal(run(state, 'revoke_invitation', { id: state.invitations[0].id }).invitations[0].revoked, true);
  assert.equal(run(state, 'block_member', { id: state.members[0].id }, participant).blocks.length, 1);
  assert.equal(run(state, 'report_content', { kind: 'update', targetId: state.updates[0].id, reason: 'Synthetic review request' }, owner).reports.length, 1);
  assert.equal(run(state, 'leave', {}, participant).members[1].status, 'removed');
});

await test('capacity status is coarse, membership-gated and excluded from the public directory', () => {
  const state = fillBytes(fixture(), limits.growthBytes);
  const view = memberView(state, participant.id);
  assert.deepEqual(view.capacity, { level: 'safety_only', growthPaused: true, safetyReserveAvailable: true });
  assert.equal(view.state.capacity, undefined);
  assert.equal(publicWorkspace(state).capacity, undefined);
  assert.throws(() => memberView(state, 'outsider'), /membership/);
  const normal = fixture();
  assert.equal(workspaceCapacity(normal).level, 'normal');
  fillBytes(normal, Math.ceil(limits.growthBytes * limits.warningFraction));
  assert.equal(workspaceCapacity(normal).level, 'near_limit');
});

await test('operator reporting and moderation remain independent of an exhausted workspace audit', (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec('PRAGMA foreign_keys=ON; CREATE TABLE users (id TEXT PRIMARY KEY);');
  db.exec(readFileSync(new URL('../drizzle/0000_famous_nighthawk.sql', import.meta.url), 'utf8'));
  const state = fillAudit(fixture(), limits.hardAuditEntries);
  db.prepare('INSERT INTO users VALUES (?)').run(owner.id);
  db.prepare('INSERT INTO workspaces (id,owner_id,name,region,summary,state_json,version,visibility,created_at,updated_at) VALUES (?,?,?,?,?,?,0,?,?,?)')
    .run(state.id, owner.id, state.name, state.region, state.summary, JSON.stringify(state), state.visibility, 1, 1);
  const safety = createSafety(db);
  const input = { requestId: randomUUID(), receipt: randomBytes(32).toString('hex'), kind: 'update', coopId: state.id, targetId: state.updates[0].id, category: 'abuse', reason: 'Synthetic exhausted workspace report for independent moderation.' };
  assert.equal(safety.submit(input, owner).status, 'received');
  safety.resolve({ id: input.requestId, action: 'hide', operator: 'Test operator', note: 'Synthetic independent review outcome.' });
  const saved = JSON.parse(db.prepare('SELECT state_json FROM workspaces WHERE id=?').get(state.id).state_json);
  assert.equal(saved.updates[0].hidden, true);
  assert.deepEqual(saved.audit, state.audit);
  assert.equal(db.prepare('SELECT count(*) AS n FROM safety_actions').get().n, 1);
  assert.equal(safety.status({ id: input.requestId, receipt: input.receipt }).status, 'action_taken');
});

// Two budgets: SC1-SC4 in lib/workspace-capacity.mjs.
const corridorFill = (state, target) => {
  state.woodlandLayers = [{ id: 'v1', pad: '' }];
  state.woodlandLayers[0].pad = 'x'.repeat(target - corridorBytes(state));
  assert.equal(corridorBytes(state), target);
  return state;
};

await test('SC1 SC2 corridor records have their own budget and do not consume the general one', () => {
  const state = fixture();
  const before = workspaceBytes(state);
  // More corridor geometry than the whole general budget: general bytes do not move.
  corridorFill(state, limits.hardBytes * 2);
  // Only the key's own name stays in the general count.
  assert.ok(workspaceBytes(state) - before < 40, 'general bytes unchanged');
  assert.equal(workspaceCapacity(state).level, 'normal');
  assert.doesNotThrow(() => run(state, 'post_update', { projectId: state.projects[0].id, text: 'Still room', visibility: 'members' }));
  // And general records do not consume the corridor budget.
  const general = fillBytes(fixture(), limits.growthBytes - 1000);
  assert.equal(corridorBytes(general), 0);
});

await test('SC3 either budget pauses growth; the corridor hard limit makes the co-op full; safety still works', () => {
  const near = corridorFill(fixture(), Math.ceil(limits.corridorGrowthBytes * limits.warningFraction));
  assert.equal(workspaceCapacity(near).level, 'near_limit');
  const paused = corridorFill(fixture(), limits.corridorGrowthBytes);
  assert.equal(workspaceCapacity(paused).growthPaused, true);
  assert.equal(workspaceCapacity(paused).level, 'safety_only');
  assert.throws(
    () => run(paused, 'post_update', { projectId: paused.projects[0].id, text: 'No room', visibility: 'members' }),
    /New co-op activity is paused/,
  );
  // A safety command still runs in the reserve.
  assert.doesNotThrow(() => run(paused, 'hide_update', { id: paused.updates[0].id }));
  const full = corridorFill(fixture(), limits.corridorHardBytes);
  assert.equal(workspaceCapacity(full).level, 'full');
  assert.match(
    workspaceCapacityIssue(full, corridorFill(structuredClone(full), limits.corridorHardBytes + 1), owner, { op: 'hide_update', payload: {} }),
    /safety storage limit/,
  );
});

await test('SC4 a co-op without corridor records is measured exactly as before', () => {
  const state = fixture();
  assert.equal(corridorBytes(state), 0);
  assert.equal(workspaceBytes(state), new TextEncoder().encode(JSON.stringify(state)).length);
  for (const empty of [[], undefined]) {
    const s = { ...state, woodlandLayers: empty, treatmentPlans: empty, corridorUses: empty };
    assert.equal(corridorBytes(s), 0);
  }
});

await test('request size: only saving corridor layers may be large, and the editor agrees with the server', async () => {
  const server = readFileSync(new URL('../server/workspaces.ts', import.meta.url), 'utf8');
  assert.match(server, /COMMAND_BODY_BYTES = 100000/);
  assert.match(server, /LAYERS_BODY_BYTES = 900000/);
  assert.match(server, /GEOMETRY_OPS = \['save_woodland_layers', 'save_context_parcels', 'save_plan_lines', 'save_forest_layers'\]/);
  assert.match(server, /text\.length > COMMAND_BODY_BYTES && !GEOMETRY_OPS\.includes\(value\.op\)/);
  const gateway = readFileSync(new URL('../self-hosted/server.mjs', import.meta.url), 'utf8');
  assert.match(gateway, /url\.pathname === '\/api\/workspaces'\s*\?\s*900000\s*:\s*100000/);
  const { sizeReport } = await import('../lib/woodland-editor.mjs');
  const { WOODLAND_LIMITS } = await import('../lib/woodland.mjs');
  const layers = sizeReport('layers', {}, [], {});
  assert.equal(layers.limit, WOODLAND_LIMITS.layerBytes);
  assert.equal(layers.requestLimit, 900000);
  const plan = sizeReport('plan', {}, [], {});
  assert.equal(plan.limit, WOODLAND_LIMITS.planBytes);
  assert.equal(plan.requestLimit, 100000);
  // Five full-size versions cannot be kept, so history is bounded by bytes too; the corridor
  // budget holds a full history plus plans and uses with room to spare.
  assert.ok(WOODLAND_LIMITS.layerHistoryBytes >= 2 * WOODLAND_LIMITS.layerBytes);
  assert.ok(WOODLAND_LIMITS.layerHistoryBytes + WOODLAND_LIMITS.layerBytes < limits.corridorGrowthBytes);
});

await test('SC5 a refresh that holds the current version gets a short answer, after the membership check', () => {
  const route = readFileSync(new URL('../app/api/workspaces/route.ts', import.meta.url), 'utf8');
  const unchanged = route.indexOf('unchanged: true');
  assert.ok(unchanged > 0);
  const guard = route.slice(route.indexOf("searchParams.get('since')"), unchanged);
  assert.match(guard, /membership\(state, user\.id\) &&/);
  assert.match(guard, /Number\(since\) === row\.version/);
  const app = readFileSync(new URL('../components/network-app.tsx', import.meta.url), 'utf8');
  assert.match(app, /id && background && heldVersion\.current\[id\] !== undefined/);
  assert.match(app, /\(value as \{ unchanged\?: boolean \}\)\.unchanged\) return;/);
});

await test('SC5 a co-op with full-size receipts keeps going for as many changes as it is promised', () => {
  const state = fixture();
  state.audit = Array.from({ length: limits.growthAuditEntries - 1 }, (_, i) => ({ id: randomUUID(), sequence: i + 1, action: 'post_comment', actorId: owner.id, at: i, requestHash: 'a'.repeat(64), previousHash: 'b'.repeat(64), stateHash: 'c'.repeat(64), commitmentNonce: randomUUID(), hash: 'd'.repeat(64) }));
  assert.ok(JSON.stringify(state).length > 4_000_000);
  const next = run(state, 'create_task', { projectId: state.projects[0].id, title: 'One more', detail: 'Synthetic', dueAt: 0 });
  assert.equal(next.audit.length, limits.growthAuditEntries);
  assert.throws(() => run(next, 'create_task', { projectId: state.projects[0].id, title: 'Too many', detail: 'Synthetic', dueAt: 0 }), /New co-op activity is paused/);
});
