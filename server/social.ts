// The database side of Home (lib/social-feed.mjs).
import { getD1 } from '@/db/d1';
import { MAP_KEYS, landMap } from '@/lib/land-map.mjs';
import { newsFor, newsSince } from '@/lib/news.mjs';
import { memberView, membership } from '@/lib/network.mjs';
import { shareWords } from '@/lib/share-picture.mjs';
import { FEED_KEYS, homeFeed, withThanks } from '@/lib/social-feed.mjs';
import { planNow, valleyCards } from '@/server/valley';
import { DomainError, load } from '@/server/workspaces';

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

/** SF4, MP1: the query itself reads only the parts of a co-op the caller shows. */
async function coopParts(userId: string, keys: readonly string[]) {
  const parts = keys.map((key) => `'${key}', json_extract(state_json, '$.${key}')`).join(', ');
  const { results } = await getD1()
    .prepare(
      `SELECT version, json_object(${parts}) AS part FROM workspaces WHERE EXISTS (SELECT 1 FROM json_each(state_json,'$.members') m WHERE json_extract(m.value,'$.userId') = ? AND json_extract(m.value,'$.status') IN ('active','pending')) ORDER BY updated_at DESC LIMIT ${ROWS}`,
    )
    .bind(userId)
    .all<{ version: number; part: string }>();
  return results.map((r) => ({ version: r.version, state: JSON.parse(r.part) }));
}
/**
 * What Home and the news are made from. A co-op with parts comes with its plan as it is now, so that a
 * part out of date is not counted (SN6). What names the plan is read for that alone and goes no further:
 * neither FEED_KEYS nor an answer holds it (SF4).
 */
async function feedRows(userId: string) {
  const rows = await coopParts(userId, [...FEED_KEYS, 'design', 'livingValley']);
  return Promise.all(rows.map(async (r) => ({ ...r, plan: r.state.openParts?.length ? await planNow(r.state) : null })));
}

export const mapFor = async (userId: string) => landMap(await coopParts(userId, MAP_KEYS), { userId });

/** NW1: read with the same query as Home, and shown by the same rules. */
export async function newsSoFar(userId: string, after: string | null) {
  const now = Date.now(), since = newsSince(after, now);
  return newsFor(await feedRows(userId), { userId, since, now });
}

/** SP2 to SP5: made from the co-op's records as this member sees them. */
export async function shareFor(userId: string, origin: string, coopId: string) {
  if (!/^[0-9a-f-]{36}$/.test(coopId)) throw new DomainError('Co-op not found.', 404);
  const { state } = await load(coopId);
  if (!membership(state, userId)) throw new DomainError('Co-op not found.', 404);
  const words = shareWords(memberView(state, userId).state, { coopId, origin });
  if (!words) throw new DomainError('This co-op is archived, so there is nothing to share.');
  // The phones and the website draw a plain card of the facts, so it needs no wildlife caption.
  return { ...words, caption: 'From our co-op’s own records.' };
}

export async function feedFor(
  userId: string,
  origin: string,
  page: { before: number | null; beforeId: string | null },
) {
  const rows = await feedRows(userId);
  const feed = homeFeed(rows, { userId, origin, ...page });
  const posts = feed.items.filter((i) => i.kind === 'post').map((i) => i.id);
  const valleys = await valleyCards(userId, feed.coops.filter((c) => c.visibility !== 'archived').map((c) => c.id));
  if (valleys.size) feed.coops = feed.coops.map((c) => (valleys.get(c.id) ? { ...c, valley: valleys.get(c.id) } : c));
  return withThanks(feed, rows.map((r) => r.state), userId, await thanksRows(posts));
}
