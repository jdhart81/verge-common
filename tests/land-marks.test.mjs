// Field marks and saved areas (docs/LAND_MAP.md).
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { MARK_LIMIT, decideMark, markContent, markView } from '../lib/land-marks.mjs';
import { areaPlan, tileCount } from '../lib/offline-area.mjs';
import { openDatabase } from '../self-hosted/storage.mjs';
import { createAuth } from '../self-hosted/auth.mjs';
import { initializeErasure } from '../self-hosted/erasure.mjs';

const NOW = 1_800_000_000_000;
const tree = (extra = {}) => ({ id: randomUUID(), base: 0, kind: 'tree', points: [[-72.8, 44.2]], name: ' Old maple ', species: 'Sugar maple', trunkCm: 81.26, note: 'Hollow on the north side', markedAt: NOW, ...extra });
/** Applies a decision as server/marks.ts does. */
function apply(rows, input, user = 'ana') {
  const row = rows.get(input.id) ?? null;
  const answer = decideMark(input, row, user, { count: [...rows.values()].filter((r) => r.user_id === user && r.content !== null).length });
  if (answer.write) rows.set(input.id, { id: input.id, user_id: user, ...answer.write });
  return answer;
}

await test('a mark is kept in one fixed shape, and a bad one says what is wrong', () => {
  assert.deepEqual(markContent(tree()), { kind: 'tree', points: [[-72.8, 44.2]], name: 'Old maple', note: 'Hollow on the north side', species: 'Sugar maple', trunkCm: 81.3, markedAt: NOW });
  assert.deepEqual(markContent({ kind: 'point', points: [[1.12345678, -0]], markedAt: 1, species: 'x', trunkCm: 4 }), { kind: 'point', points: [[1.123457, 0]], name: '', note: '', species: '', trunkCm: null, markedAt: 1 });
  const bad = [
    [{ kind: 'stone' }, /Choose a tree/], [{ points: [] }, /Place it/], [{ points: [[-72.8, 44.2], [-72.7, 44.2]] }, /more than one place/], [{ points: [[200, 1]] }, /cannot be read/], [{ points: [[NaN, 1]] }, /cannot be read/],
    [{ name: 'x'.repeat(101) }, /100 characters/], [{ note: {} }, /in words/], [{ trunkCm: -4 }, /trunk/], [{ trunkCm: '80' }, /trunk/], [{ markedAt: 1.5 }, /date/],
    [{ kind: 'line', points: [[-72.8, 44.2]] }, /at least 2/], [{ kind: 'line', points: [[-72, 44], [-70, 44]] }, /far longer/],
    [{ kind: 'area', points: [[-72.8, 44.2], [-72.79, 44.21], [-72.79, 44.2], [-72.8, 44.21]] }, /cross/], [{ kind: 'area', points: [[-73, 44], [-72, 44], [-72, 45], [-73, 45]] }, /far larger/],
  ];
  for (const [extra, words] of bad) assert.throws(() => markContent(tree(extra)), words, JSON.stringify(extra));
});
await test('FM2 FM3 sending again changes nothing, and an older copy never overwrites a newer one', () => {
  const rows = new Map(), first = tree();
  assert.equal(apply(rows, first).status, 'saved');
  const again = apply(rows, first);
  assert.equal(again.status, 'saved'); assert.equal(again.write, undefined); assert.equal(rows.get(first.id).version, 1);
  assert.equal(apply(rows, { ...first, base: 1, note: 'Still standing' }).write.version, 2);
  const stale = apply(rows, { ...first, base: 1, note: 'From the other phone' });
  assert.equal(stale.status, 'conflict'); assert.equal(markView(stale.row).note, 'Still standing');
  assert.equal(apply(rows, { ...first, base: 0, note: 'Still standing' }).status, 'saved', 'the same words are not a conflict');
});
await test('FM4 a removed mark stays removed and leaves only its ID', () => {
  const rows = new Map(), mark = tree(); apply(rows, mark);
  assert.equal(apply(rows, { id: mark.id, base: 0, removed: true }).status, 'conflict', 'not from an older copy');
  assert.equal(apply(rows, { id: mark.id, base: 1, removed: true }).status, 'saved');
  assert.deepEqual(rows.get(mark.id), { id: mark.id, user_id: 'ana', version: 2, content: null });
  assert.equal(apply(rows, { id: mark.id, base: 1, removed: true }).write, undefined);
  assert.equal(apply(rows, mark).status, 'conflict');
  const never = randomUUID(); assert.equal(apply(rows, { id: never, base: 0, removed: true }).status, 'saved'); assert.equal(apply(rows, tree({ id: never })).status, 'conflict');
});
await test('FM1 FM5 another person learns nothing, and one refusal stops no other', () => {
  const rows = new Map(), mark = tree(); apply(rows, mark);
  for (const input of [mark, { ...mark, base: 1 }, { id: mark.id, base: 1, removed: true }]) {
    const answer = decideMark(input, rows.get(mark.id), 'ben');
    assert.equal(answer.status, 'refused'); assert.equal(answer.row, undefined); assert.equal(answer.write, undefined);
  }
  assert.equal(decideMark(tree({ id: 'x' }), null, 'ana').status, 'refused'); assert.equal(decideMark(null, null, 'ana').status, 'refused');
  assert.equal(decideMark(tree({ base: '0' }), null, 'ana').status, 'refused');
  assert.match(decideMark(tree(), null, 'ana', { count: MARK_LIMIT }).error, /2,000/);
});
await test('FM6 marks go with the account', (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'verge-marks-'));
  const db = openDatabase(join(directory, 'v.sqlite')); createAuth(db); initializeErasure(db);
  t.after(() => { db.close(); rmSync(directory, { recursive: true, force: true }); });
  const user = randomUUID();
  db.prepare('INSERT INTO users VALUES (?,?,?,?,?,?)').run(user, 'u', 'U', 'h', 'r', NOW);
  for (const who of [user, 'other']) db.prepare('INSERT INTO land_marks VALUES (?,?,?,?,?)').run(randomUUID(), who, 1, '{}', NOW);
  db.prepare('DELETE FROM users WHERE id=?').run(user);
  assert.deepEqual(db.prepare('SELECT user_id FROM land_marks').all().map((r) => r.user_id), ['other']);
});
const BOXES = [[-72.82, 44.19, -72.78, 44.22], [-72.9, 44.1, -72.7, 44.3], [-73.5, 43.5, -72, 45], [36.8, -1.3, 36.85, -1.26], [-72.8, 44.2, -72.8, 44.2]];
await test('OA2 OA3 a farm and its valley can be saved, a state cannot, and no photo is asked for abroad', () => {
  assert.equal(tileCount([-180, -85, 179.9, 85], 0, 1), 5);
  const [farm, valley, state, abroad, nothing] = BOXES.map(areaPlan);
  assert.ok(farm.allowed && farm.photo && farm.tiles < 200, `${farm.tiles}`); assert.equal(state.allowed, false); assert.equal(abroad.photo, false); assert.ok(abroad.allowed); assert.equal(nothing.allowed, false);
  assert.ok(valley.tiles > farm.tiles);
});
await test('the phones answer the same (shared fixture)', () => {
  const path = new URL('../ios/CoreTests/Fixtures/land-marks.json', import.meta.url);
  const id = (n) => `00000000-0000-4000-8000-00000000000${n}`;
  const marks = [tree({ id: id(1) }), { id: id(2), kind: 'line', points: [[-72.8, 44.2], [-72.799, 44.2005]], name: 'Old wall', markedAt: NOW }].map((m, i) => ({ id: m.id, version: i + 1, ...markContent(m) }));
  const fixture = { marks, results: [{ id: id(1), status: 'saved', version: 2 }, { id: id(2), status: 'conflict', version: 3, mark: { ...marks[1], version: 3, name: 'Stone wall' } }, { id: id(3), status: 'conflict', version: 2, mark: null }, { id: id(4), status: 'refused', error: 'Place it on the map.' }], areas: BOXES.map((box) => ({ box, ...areaPlan(box) })) };
  if (process.env.VERGE_WRITE_FIXTURE === '1') writeFileSync(path, `${JSON.stringify(fixture, null, 1)}\n`);
  assert.deepEqual(JSON.parse(JSON.stringify(fixture)), JSON.parse(readFileSync(path, 'utf8')));
});
