// The gateway's side of the valley link (lib/valley-link.mjs): /v/<link> leads to the public
// page of the one public co-op that holds the link, and each visit adds one to a daily count.
// VL3: anything else under /v/ is the same plain 404. VL5: no cookie is set or read, and no
// address, browser or person is stored; the count is a number per link per day.
import { invitedPath, opensLandscape } from '../lib/second-neighbor.mjs';
import { LINK_PREFIX, linkFromPath, publicPagePath } from '../lib/valley-link.mjs';
import { FUNNEL_KEYS } from '../lib/viral-loop.mjs';
import { STEP_DAILY_CAP, STEP_MAX_BYTES, isStepKey } from '../lib/step-counts.mjs';
import { coopSitemap } from '../lib/findable.mjs';

export const SITEMAP_PATH = '/sitemap-coops.xml';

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
      res.writeHead(302, { ...LINK_HEADERS, location: opensLandscape(req.headers) ? invitedPath(coopId) : publicPagePath(coopId) });
      return res.end();
    },
    /** GS7 (lib/findable.mjs): the sitemap of findable public co-ops. Read-only. */
    sitemap(req, res, origin) {
      if (!['GET', 'HEAD'].includes(req.method)) {
        res.writeHead(405, { ...LINK_HEADERS, allow: 'GET, HEAD' });
        return res.end();
      }
      const rows = db
        .prepare("SELECT id, state_json, updated_at FROM workspaces WHERE visibility = 'public'")
        .all()
        .map((row) => ({ id: row.id, state: JSON.parse(row.state_json), updatedAt: Number(row.updated_at) }));
      const body = coopSitemap(rows, origin);
      res.writeHead(200, {
        'content-type': 'application/xml; charset=utf-8',
        'cache-control': 'public, max-age=3600',
        'x-content-type-options': 'nosniff',
      });
      return res.end(req.method === 'HEAD' ? undefined : body);
    },
    /** VG5 (lib/viral-loop.mjs): one more for this kind of try today. Only fixed kinds are kept. */
    count(key) {
      if (!Object.values(FUNNEL_KEYS).includes(key)) return;
      db.prepare(
        'INSERT INTO link_visits (link, day, visits) VALUES (?, ?, 1) ON CONFLICT(link, day) DO UPDATE SET visits = visits + 1',
      ).run(key, day());
    },
    /**
     * SC3, SC4 (lib/step-counts.mjs): POST /count/step adds one to a fixed step's count for
     * today, up to STEP_DAILY_CAP. Only the key is read; no cookie, header or address is used.
     */
    async step(req, res) {
      const done = (status, extra = {}) => {
        res.writeHead(status, { ...LINK_HEADERS, ...extra });
        res.end();
      };
      if (req.method !== 'POST') return done(405, { allow: 'POST' });
      if (Number(req.headers?.['content-length'] ?? 0) > STEP_MAX_BYTES) return done(413);
      const chunks = [];
      let size = 0;
      try {
        for await (const chunk of req.iterator ? req.iterator({ destroyOnReturn: false }) : req) {
          size += chunk.length;
          if (size > STEP_MAX_BYTES) return done(413);
          chunks.push(Buffer.from(chunk));
        }
      } catch {
        return done(400);
      }
      const key = Buffer.concat(chunks).toString('utf8').trim();
      if (isStepKey(key))
        db.prepare(
          'INSERT INTO link_visits (link, day, visits) VALUES (?, ?, 1) ON CONFLICT(link, day) DO UPDATE SET visits = visits + 1 WHERE visits < ?',
        ).run(key, day(), STEP_DAILY_CAP);
      return done(204);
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
