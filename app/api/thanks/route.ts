import { getD1 } from '@/db/d1';
import {
  authenticated,
  body,
  DomainError,
  failure,
  guardOrigin,
  json,
  load,
} from '@/server/workspaces';
import { thanksRows } from '@/server/social';
import { requireMember } from '@/lib/network.mjs';
import { requireThankable, thanksFor } from '@/lib/social-feed.mjs';
export const dynamic = 'force-dynamic';
const ID = /^[0-9a-f-]{36}$/;
/** Counts for every post of one co-op, for its discussion page. */
export async function GET(request: Request) {
  try {
    const user = await authenticated();
    const id = new URL(request.url).searchParams.get('id') ?? '';
    if (!ID.test(id)) throw new DomainError('Co-op not found.', 404);
    const { state } = await load(id);
    requireMember(state, user.id);
    const rows = await thanksRows(state.updates.map((u: { id: string }) => u.id));
    return json({ thanks: thanksFor(state, user.id, rows) });
  } catch (e) {
    return failure(e);
  }
}
/** TH1: set, not toggle, so a repeated request leaves the same answer. */
export async function POST(request: Request) {
  try {
    guardOrigin(request);
    const user = await authenticated();
    const data = await body(request);
    if (!ID.test(data.id ?? '') || !ID.test(data.updateId ?? '') || typeof data.thanked !== 'boolean')
      throw new DomainError('Choose a post to thank.');
    const { state } = await load(data.id);
    requireThankable(state, user.id, data.updateId);
    if (data.thanked)
      await getD1()
        .prepare('INSERT OR IGNORE INTO post_thanks (workspace_id, post_id, user_id, created_at) VALUES (?,?,?,?)')
        .bind(data.id, data.updateId, user.id, Date.now())
        .run();
    else
      await getD1()
        .prepare('DELETE FROM post_thanks WHERE post_id = ? AND user_id = ?')
        .bind(data.updateId, user.id)
        .run();
    const counts = (
      thanksFor(state, user.id, await thanksRows([data.updateId])) as Record<string, { count: number; you: boolean }>
    )[data.updateId];
    return json({ count: counts?.count ?? 0, you: counts?.you ?? false });
  } catch (e) {
    return failure(e);
  }
}
