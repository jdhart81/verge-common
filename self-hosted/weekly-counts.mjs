// The weekly counts of the growth plan (docs/GROWTH.md): eight totals read from the server's
// own records, for the operator, from the server's shell.
//   node self-hosted/weekly-counts.mjs [co-op id]
// Invariants (tests in tests/weekly-counts.test.mjs):
//  WC1 totals only: the output holds numbers, the link names and, for one co-op, its id. No name,
//      username, place, parcel, plan or other record of a person is printed;
//  WC2 read-only: the database is opened read-only and nothing is written;
//  WC3 "this week" is the seven days before the run; the totals are counted the same way each
//      week, so one week compares with the next;
//  WC4 a woodlot is joined by exactly the test the corridor uses (parcelConsentIsCurrent).
// SC6 (lib/step-counts.mjs): `steps` holds this week's count of each step of the try and the
// short start, in funnel order, zero when absent; step keys never appear in linkVisits or tries.
import { FUNNEL_KEYS } from '../lib/viral-loop.mjs';
import { STEP_KEYS } from '../lib/step-counts.mjs';
import { DatabaseSync } from 'node:sqlite';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parcelConsentIsCurrent } from '../lib/readiness.mjs';

const WEEK = 7 * 86400000;
const LIVE = new Set(['active', 'trialing']);
const has = (db, table) =>
  !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(table);

export function weeklyCounts(db, { now = Date.now(), coopId = null } = {}) {
  const since = now - WEEK;
  const states = db
    .prepare("SELECT id, state_json FROM workspaces WHERE visibility != 'archived'")
    .all()
    .filter((r) => !coopId || r.id === coopId)
    .map((r) => JSON.parse(r.state_json));
  const sum = (f) => states.reduce((n, s) => n + f(s), 0);
  const recent = (t) => Number(t) >= since && Number(t) <= now;
  const parcels = (s) => s.parcels ?? [];
  const drawn = (p) => (p.boundaries ?? []).length > 0;
  const invitations = (s) => s.invitations ?? [];
  const active = (s) => (s.members ?? []).filter((m) => m.status === 'active');
  const day = new Date(since).toISOString().slice(0, 10);
  const visits = has(db, 'link_visits')
    ? db
        .prepare('SELECT link, SUM(visits) AS visits FROM link_visits WHERE day > ? GROUP BY link ORDER BY link')
        .all(day)
        .map((r) => ({ link: r.link, visits: Number(r.visits) }))
    : [];
  // VG5 (lib/viral-loop.mjs): tries of the woods sketch are counted by kind, apart from links.
  const funnel = new Set([...Object.values(FUNNEL_KEYS), ...Object.values(STEP_KEYS)]);
  const linkVisits = visits.filter((r) => !funnel.has(r.link) && (!coopId || states.some((s) => s.link === r.link)));
  const count = (key) => visits.find((r) => r.link === key)?.visits ?? 0;
  const tries = coopId
    ? null // a try is not tied to one co-op in the counts
    : { all: count(FUNNEL_KEYS.plain) + count(FUNNEL_KEYS.share) + count(FUNNEL_KEYS.coop), fromShare: count(FUNNEL_KEYS.share), fromCoopPage: count(FUNNEL_KEYS.coop) };
  // SC6: a step is not tied to one co-op either
  const steps = coopId ? null : Object.fromEntries(Object.values(STEP_KEYS).map((key) => [key, count(key)]));
  const accounts = coopId
    ? null // an account is not tied to one co-op; members are the co-op's measure
    : {
        total: Number(db.prepare('SELECT COUNT(*) AS n FROM users').get().n),
        thisWeek: Number(db.prepare('SELECT COUNT(*) AS n FROM users WHERE created_at >= ?').get(since).n),
      };
  const pro = coopId || !has(db, 'pro_members')
    ? null
    : Number(
        db
          .prepare(`SELECT COUNT(*) AS n FROM pro_members WHERE status IN (${[...LIVE].map(() => '?').join(',')}) AND period_end * 1000 > ?`)
          .get(...LIVE, now).n,
      );
  return {
    week: { from: new Date(since).toISOString(), to: new Date(now).toISOString() },
    scope: coopId ? { coop: coopId } : 'all co-ops',
    linkVisits,
    tries,
    steps,
    accounts,
    landDrawn: {
      total: sum((s) => parcels(s).filter(drawn).length),
      thisWeek: sum((s) => parcels(s).filter((p) => (p.boundaries ?? []).some((b) => recent(b.createdAt))).length),
    },
    invitationsMade: {
      total: sum((s) => invitations(s).length),
      thisWeek: sum((s) => invitations(s).filter((i) => recent(i.createdAt)).length),
    },
    invitationsAccepted: {
      total: sum((s) => invitations(s).filter((i) => i.usedBy).length),
      thisWeek: sum((s) => invitations(s).filter((i) => i.usedBy && recent(i.usedAt)).length),
    },
    activeMembers: sum((s) => active(s).length),
    coops: states.length,
    woodlotsJoined: sum((s) => parcels(s).filter((p) => parcelConsentIsCurrent(p)).length),
    proMembers: pro,
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const coopId = process.argv[2] ?? null;
  if (coopId && !/^[0-9a-f-]{36}$/.test(coopId)) {
    console.error('Give a co-op id, or nothing for all co-ops.');
    process.exit(1);
  }
  const path = resolve(process.env.VERGE_DATA_DIR || '.verge-data', 'vergecommon.sqlite');
  const db = new DatabaseSync(path, { readOnly: true }); // WC2
  console.log(JSON.stringify(weeklyCounts(db, { coopId }), null, 2));
  db.close();
}
