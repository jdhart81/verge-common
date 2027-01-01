// What is new for one person, for the phone apps' own notifications. The phone asks now and then
// (`GET /api/news`) and writes the notification itself, so no push service learns anything.
// Invariants (tests in tests/news.test.mjs; see docs/GROWTH.md):
//  NW1 nothing here is hidden from Home: each co-op's part is memberView's own answer for this
//      person, so a hidden post, a blocked member and another co-op's record cannot appear;
//  NW2 it is real and theirs to know: a reply to their post, a new post, a neighbor who joined, a
//      person waiting for a steward, a landscape that grew (SN3 in lib/second-neighbor.mjs), an event they said they are going to. Never their own acts;
//  NW3 a notification can be read on a locked phone, so it says who, what kind and which co-op. It
//      never holds the words of a post or reply, land, a place or how to find a meeting;
//  NW4 each has a key that stays the same, so a phone never shows one twice, and posts in one co-op
//      come as one line. At most NEWS_LIMIT, newest first;
//  NW5 it looks back at most LOOK_BACK_DAYS, whatever the phone asks.
import { memberView, membership } from './network.mjs';
import { DomainError } from './domain-error.mjs';
import { slimState } from './social-feed.mjs';
import { growth } from './second-neighbor.mjs';

export const NEWS_LIMIT = 5, LOOK_BACK_DAYS = 7, SOON_HOURS = 24;
const HOUR = 3_600_000;
const clean = (value, max) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

/** The moment to look back to, from the request. */
export function newsSince(value, now) {
  if (value === null || !/^\d{1,16}$/.test(value)) throw new DomainError('Say since when.');
  return Math.max(Number(value), now - LOOK_BACK_DAYS * 24 * HOUR);                   // NW5
}

/** @param {{ state: any, version: number, plan: { slug: string, version: string } | null }[]} rows @param {{ userId: string, since: number, now?: number }} options */
export function newsFor(rows, { userId, since, now = Date.now() }) {
  const news = [];
  for (const { state, plan } of rows) {
    if (!membership(state, userId) || state.visibility === 'archived') continue;
    const view = memberView(slimState(state), userId).state, me = view.members.find((m) => m.isYou);
    const name = clean(view.name, 80), add = (item) => news.push({ coopId: view.id, body: name, ...item });
    const people = new Map(view.members.map((m) => [m.id, clean(m.name, 60)])), blocked = new Set(view.blocks.map((b) => b.memberId));
    const mine = new Set(view.updates.filter((u) => u.authorMemberId === me.id).map((u) => u.id)), seen = new Set(view.updates.filter((u) => !u.hidden && !u.blocked).map((u) => u.id));
    for (const c of view.comments)
      if (mine.has(c.updateId) && seen.has(c.updateId) && !c.isYou && !c.hidden && !c.blocked && c.createdAt > since)
        add({ key: `reply:${c.id}`, kind: 'reply', at: c.createdAt, title: `${clean(c.author, 60)} replied to your post`, postId: c.updateId });
    const posts = view.updates.filter((u) => seen.has(u.id) && !mine.has(u.id) && u.createdAt > since).sort((a, b) => b.createdAt - a.createdAt || (a.id < b.id ? 1 : -1));
    if (posts.length) add({ key: `post:${posts[0].id}`, kind: 'post', at: posts[0].createdAt, title: posts.length === 1 ? `${clean(posts[0].author, 60)} posted` : `${posts.length} new posts`, ...(posts.length === 1 ? { postId: posts[0].id } : {}) });
    const joined = me.approvedAt ?? me.joinedAt;
    for (const m of view.members) {
      if (m.isYou || blocked.has(m.id)) continue;
      const at = m.approvedAt ?? m.joinedAt;
      if (m.status === 'active' && at > since && at > joined) add({ key: `joined:${m.id}`, kind: 'joined', at, title: `${people.get(m.id)} joined` });
      if (m.status === 'pending' && me.role === 'steward' && m.joinedAt > since) add({ key: `waiting:${m.id}`, kind: 'waiting', at: m.joinedAt, title: `${people.get(m.id)} asked to join` });
    }
    // SN3 (lib/second-neighbor.mjs): a steward hears of a part, everyone else that the landscape grew
    for (const g of growth(state, view, { userId, now, plan })) if (g.at > since) add({ key: `${g.kind}:${view.id}:${g.id}${g.kind === 'part' ? `:${g.at}` : ''}`, kind: g.kind, at: g.at, title: g.title });
    for (const e of view.events)
      if (!e.hidden && !e.blocked && e.status === 'scheduled' && e.yourResponse === 'going' && e.startsAt > now && e.startsAt - now <= SOON_HOURS * HOUR)
        add({ key: `event:${e.id}:${e.startsAt}`, kind: 'event', at: now, title: `Soon: ${clean(e.title, 80)}`, startsAt: e.startsAt, timeZone: e.timeZone });
  }
  return { now, news: news.sort((a, b) => b.at - a.at || (a.key < b.key ? -1 : 1)).slice(0, NEWS_LIMIT) };
}
