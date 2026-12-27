// The database side of field marks (lib/land-marks.mjs, FM1 to FM6).
import { getD1 } from '@/db/d1';
import { decideMark, MARK_BATCH, markView } from '@/lib/land-marks.mjs';
import { DomainError } from '@/server/workspaces';

type Row = { id: string; user_id: string; version: number; content: string | null };

export async function marksOf(userId: string) {
  const { results } = await getD1()
    .prepare('SELECT id, user_id, version, content FROM land_marks WHERE user_id = ? AND content IS NOT NULL ORDER BY updated_at DESC, id')
    .bind(userId)
    .all<Row>();
  return results.map(markView);
}

export async function saveMarks(userId: string, inputs: unknown) {
  if (!Array.isArray(inputs) || !inputs.length || inputs.length > MARK_BATCH)
    throw new DomainError(`Send 1 to ${MARK_BATCH} marks at a time.`);
  const out = [];
  for (const input of inputs) out.push(await saveOne(userId, input));
  return out;
}
async function saveOne(userId: string, input: { id?: unknown }) {
  const db = getD1();
  for (let attempt = 1; ; attempt++) {
    const row = typeof input?.id === 'string'
      ? await db.prepare('SELECT id, user_id, version, content FROM land_marks WHERE id = ?').bind(input.id).first<Row>()
      : null;
    const kept = await db.prepare('SELECT count(*) AS n FROM land_marks WHERE user_id = ? AND content IS NOT NULL').bind(userId).first<{ n: number }>();
    const { status, id, error, write, row: standing } = decideMark(input, row, userId, { count: kept?.n ?? 0 });
    if (write) {
      const done = row
        ? await db.prepare('UPDATE land_marks SET version = ?, content = ?, updated_at = ? WHERE id = ? AND user_id = ? AND version = ?').bind(write.version, write.content, Date.now(), id, userId, row.version).run()
        : await db.prepare('INSERT OR IGNORE INTO land_marks (id, user_id, version, content, updated_at) VALUES (?,?,?,?,?)').bind(id, userId, write.version, write.content, Date.now()).run();
      // Another device saved in between: look again and decide again.
      if (!done.meta.changes && attempt < 4) continue;
      if (!done.meta.changes) return { id, status: 'refused', error: 'This mark is being changed elsewhere. Try again.' };
      return { id, status, version: write.version };
    }
    if (error) return { id, status, error };
    return { id, status, version: standing!.version, ...(status === 'conflict' ? { mark: standing!.content === null ? null : markView(standing!) } : {}) };
  }
}
