import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { weeklyCounts } from '../self-hosted/weekly-counts.mjs';
import { consentLandSnapshot } from '../lib/readiness.mjs';

const NOW = Date.parse('2026-12-10T12:00:00Z');
const DAY = 86400000;
const A = 'a0000000-0000-4000-8000-00000000000a';
const B = 'b0000000-0000-4000-8000-00000000000b';

function world() {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE workspaces (id TEXT PRIMARY KEY, state_json TEXT NOT NULL, visibility TEXT NOT NULL);
    CREATE TABLE users (id TEXT PRIMARY KEY, username TEXT, display_name TEXT, created_at INTEGER NOT NULL);
    CREATE TABLE pro_members (user_id TEXT PRIMARY KEY, customer TEXT, subscription TEXT, status TEXT NOT NULL, period_end INTEGER NOT NULL, event_created INTEGER, updated_at INTEGER);
    CREATE TABLE link_visits (link TEXT NOT NULL, day TEXT NOT NULL, visits INTEGER NOT NULL, PRIMARY KEY (link, day));`);
  const joined = { id: 'p1', name: 'Secret woods', status: 'reviewed', boundaries: [{ id: 'b1', status: 'reviewed', createdAt: NOW - DAY, geometry: { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] } }] };
  joined.consents = [{ status: 'reviewed', landSnapshot: consentLandSnapshot(joined) }];
  const a = {
    link: 'mad-river',
    members: [{ status: 'active', name: 'Secret Person' }, { status: 'active' }, { status: 'pending' }],
    parcels: [joined, { id: 'p2', boundaries: [{ createdAt: NOW - 30 * DAY }] }, { id: 'p3', boundaries: [] }],
    invitations: [{ createdAt: NOW - DAY, usedBy: 'u2', usedAt: NOW - DAY / 2, label: 'Secret label' }, { createdAt: NOW - 20 * DAY }],
  };
  const b = { members: [{ status: 'active' }], parcels: [], invitations: [{ createdAt: NOW - 2 * DAY }] };
  db.prepare('INSERT INTO workspaces VALUES (?, ?, ?)').run(A, JSON.stringify(a), 'public');
  db.prepare('INSERT INTO workspaces VALUES (?, ?, ?)').run(B, JSON.stringify(b), 'private');
  db.prepare('INSERT INTO workspaces VALUES (?, ?, ?)').run('c', JSON.stringify({ members: [{ status: 'active' }], parcels: [], invitations: [] }), 'archived');
  for (const [id, at] of [['u1', NOW - 40 * DAY], ['u2', NOW - DAY], ['u3', NOW - 3 * DAY]]) db.prepare('INSERT INTO users (id, username, display_name, created_at) VALUES (?, ?, ?, ?)').run(id, `secret-${id}`, 'Secret Name', at);
  db.prepare("INSERT INTO pro_members (user_id, status, period_end) VALUES ('u1', 'active', ?)").run((NOW + 20 * DAY) / 1000);
  db.prepare("INSERT INTO pro_members (user_id, status, period_end) VALUES ('u2', 'canceled', ?)").run((NOW + 20 * DAY) / 1000);
  db.prepare("INSERT INTO link_visits VALUES ('mad-river', '2026-12-09', 5), ('mad-river', '2026-12-01', 50), ('other', '2026-12-08', 2)").run();
  return db;
}

await test('WC1 WC3 WC4 the eight totals for all co-ops, this week and in all', () => {
  const c = weeklyCounts(world(), { now: NOW });
  assert.deepEqual(c.accounts, { total: 3, thisWeek: 2 });
  assert.deepEqual(c.landDrawn, { total: 2, thisWeek: 1 });
  assert.deepEqual(c.invitationsMade, { total: 3, thisWeek: 2 });
  assert.deepEqual(c.invitationsAccepted, { total: 1, thisWeek: 1 });
  assert.equal(c.activeMembers, 3, 'archived co-ops are left out');
  assert.equal(c.coops, 2);
  assert.equal(c.woodlotsJoined, 1);
  assert.equal(c.proMembers, 1);
  assert.deepEqual(c.linkVisits, [{ link: 'mad-river', visits: 5 }, { link: 'other', visits: 2 }]);
  assert.doesNotMatch(JSON.stringify(c), /Secret|secret-|u1|u2|u3/, 'no name, username or id of a person');
});

await test('WC1 one co-op: its own numbers and its own link only', () => {
  const c = weeklyCounts(world(), { now: NOW, coopId: A });
  assert.deepEqual(c.scope, { coop: A });
  assert.equal(c.accounts, null);
  assert.equal(c.proMembers, null);
  assert.equal(c.activeMembers, 2);
  assert.deepEqual(c.linkVisits, [{ link: 'mad-river', visits: 5 }]);
});

await test('WC2 the command line opens the database read-only', async () => {
  const source = await readFile(new URL('../self-hosted/weekly-counts.mjs', import.meta.url), 'utf8');
  assert.match(source, /new DatabaseSync\(path, \{ readOnly: true \}\)/);
  assert.doesNotMatch(source, /INSERT|UPDATE|DELETE|CREATE/);
});
