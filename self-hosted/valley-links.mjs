// The gateway's side of the valley link (lib/valley-link.mjs): /v/<link> leads to the public
// page of the one public co-op that holds the link, and each visit adds one to a daily count.
// VL3: anything else under /v/ is the same plain 404. VL5: no cookie is set or read, and no
// address, browser or person is stored; the count is a number per link per day.
import { LINK_PREFIX, linkFromPath, publicPagePath } from '../lib/valley-link.mjs';
import { FUNNEL_KEYS } from '../lib/viral-loop.mjs';

export const LINK_HEADERS = Object.freeze({
  'cache-control': 'no-store',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'x-content-type-options': 'nosniff',
});
const NOT_FOUND =
  '<!doctype html><meta charset="utf-8"><title>Not found · VergeCommon</title><p>There is no public co-op at this link. <a href="/network/">Find a co-op</a>.</p>';

export const isLinkPath = (pathname) =>
  typeof pathname === 'string' && (pathname === LINK_PREFIX.slice(0, -1) || pathname.startsWith(LINK_PREFIX));

export function createValleyLinks(db, { now = Date.now } = {}) {
  db.exec(
    'CREATE TABLE IF NOT EXISTS link_visits (link TEXT NOT NULL, day TEXT NOT NULL, visits INTEGER NOT NULL, PRIMARY KEY (link, day))',
  );
  const day = () => new Date(now()).toISOString().slice(0, 10);
  /** VL2, VL3: the one public, unrestricted co-op holding this link, or null. */
  const coopFor = (link) => {
    const rows = db
      .prepare(
        "SELECT id, state_json FROM workspaces WHERE visibility = 'public' AND json_extract(state_json, '$.link') = ? LIMIT 2",
      )
      .all(link);
    if (rows.length !== 1) return null;
    const state = JSON.parse(rows[0].state_json);
    return state.operatorRestriction ? null : rows[0].id;
  };
  return {
    coopFor,
    /** Answers every /v/ request. */
    handle(req, res) {
      const url = new URL(req.url, 'http://local');
      const link = ['GET', 'HEAD'].includes(req.method) ? linkFromPath(url.pathname) : null;
      const coopId = link ? coopFor(link) : null;
      if (!coopId) {
        res.writeHead(404, { ...LINK_HEADERS, 'content-type': 'text/html; charset=utf-8' });
        return res.end(req.method === 'HEAD' ? undefined : NOT_FOUND);
      }
      if (req.method === 'GET')
        db.prepare(
          'INSERT INTO link_visits (link, day, visits) VALUES (?, ?, 1) ON CONFLICT(link, day) DO UPDATE SET visits = visits + 1',
        ).run(link, day());
      res.writeHead(302, { ...LINK_HEADERS, location: publicPagePath(coopId) });
      return res.end();
    },
    /** VG5 (lib/viral-loop.mjs): one more for this kind of try today. Only fixed kinds are kept. */
    count(key) {
      if (!Object.values(FUNNEL_KEYS).includes(key)) return;
      db.prepare(
        'INSERT INTO link_visits (link, day, visits) VALUES (?, ?, 1) ON CONFLICT(link, day) DO UPDATE SET visits = visits + 1',
      ).run(key, day());
    },
    /** Visits per link over the last `days` days, for the weekly counts. */
    visits(days = 7) {
      const since = new Date(now() - days * 86400000).toISOString().slice(0, 10);
      return db
        .prepare('SELECT link, SUM(visits) AS visits FROM link_visits WHERE day > ? GROUP BY link ORDER BY visits DESC')
        .all(since)
        .map((r) => ({ link: r.link, visits: Number(r.visits) }));
    },
  };
}
