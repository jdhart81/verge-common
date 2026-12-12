// Public co-ops can be found: each one's page has its own title and description, and a sitemap
// lists them, so every founder's town page brings the next neighbors without anyone posting.
// Pure. Invariants (tests in tests/grow-itself.test.mjs):
//  GS6 a public co-op's page has its own title and description, made only from its public
//      projection (name, region, introduction), and names its public page as its address. A
//      profile awaiting moderation or a restricted co-op gets the plain page;
//  GS7 the co-op sitemap lists only public, unrestricted co-ops whose profile passed moderation,
//      by their public page (the address a short link leads to). Nothing else from the records
//      appears in it.
import { communityContentIssue } from './content-safety.mjs';
import { publicPagePath } from './valley-link.mjs';
import { NOT_SET } from './coverage.mjs';

const clean = (value, max) =>
  String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
const xml = (value) =>
  String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]);

/** GS6, GS7: whether a co-op's record may be shown to search and agents at all. */
export function findable(state) {
  return (
    !!state &&
    state.visibility === 'public' &&
    !state.operatorRestriction &&
    !communityContentIssue('update_coop', state)
  );
}

/** GS6, GS7: the address of a findable co-op's public page, relative to the site. */
export const coopPath = (state) => publicPagePath(state.id);

/** GS6: the page's title, description and address, or null for the plain page. */
export function coopMeta(state) {
  if (!findable(state)) return null;
  const name = clean(state.name, 120);
  const region = clean(state.region, 120);
  const place = region && region !== NOT_SET ? region : '';
  const summary = clean(state.summary, 300);
  return {
    title: place ? `${name}: a conservation co-op in ${place} · VergeCommon` : `${name}: a conservation co-op · VergeCommon`,
    description: summary || `${name} is a group of neighbors looking after land together on VergeCommon.`,
    path: coopPath(state),
  };
}

/** GS7: sitemap entries for findable co-ops. `rows` are { id, state, updatedAt }. */
export function coopSitemap(rows, origin) {
  const base = new URL(origin).origin;
  const urls = (rows ?? [])
    .filter((row) => findable(row?.state))
    .map((row) => {
      const day = Number.isFinite(row.updatedAt) ? new Date(row.updatedAt).toISOString().slice(0, 10) : '';
      return `  <url>\n    <loc>${xml(base + coopPath({ ...row.state, id: row.id }))}</loc>${day ? `\n    <lastmod>${day}</lastmod>` : ''}\n  </url>`;
    });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}${urls.length ? '\n' : ''}</urlset>\n`;
}
