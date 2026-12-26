// The database side of Home (lib/social-feed.mjs).
import { getD1 } from '@/db/d1';
import { FEED_KEYS, homeFeed, withThanks } from '@/lib/social-feed.mjs';

const ROWS = 100;
type ThanksRow = { post_id: string; user_id: string };

export async function thanksRows(postIds: string[]): Promise<ThanksRow[]> {
  if (!postIds.length) return [];
  const { results } = await getD1()
    .prepare(
      'SELECT post_id, user_id FROM post_thanks WHERE post_id IN (SELECT value FROM json_each(?))',
    )
    .bind(JSON.stringify(postIds))
    .all<ThanksRow>();
  return results;
}

/** SF4: the query itself reads only the parts of a co-op the feed shows. */
export async function feedFor(
  userId: string,
  origin: string,
  page: { before: number | null; beforeId: string | null },
) {
  const parts = FEED_KEYS.map((key) => `'${key}', json_extract(state_json, '$.${key}')`).join(', ');
  const { results } = await getD1()
    .prepare(
      `SELECT version, json_object(${parts}) AS part FROM workspaces WHERE EXISTS (SELECT 1 FROM json_each(state_json,'$.members') m WHERE json_extract(m.value,'$.userId') = ? AND json_extract(m.value,'$.status') IN ('active','pending')) ORDER BY updated_at DESC LIMIT ${ROWS}`,
    )
    .bind(userId)
    .all<{ version: number; part: string }>();
  const rows = results.map((r) => ({ version: r.version, state: JSON.parse(r.part) }));
  const feed = homeFeed(rows, { userId, origin, ...page });
  const posts = feed.items.filter((i) => i.kind === 'post').map((i) => i.id);
  return withThanks(feed, rows.map((r) => r.state), userId, await thanksRows(posts));
}
