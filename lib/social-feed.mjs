// Home: what is happening in every co-op a person belongs to, newest first. Invariants (tests in
// tests/social-core.test.mjs; see docs/SOCIAL_CORE.md):
//  SF1 nothing new is shown to anyone. Each co-op's part is memberView's own answer for this
//      person, so a hidden post, a blocked member's post and another co-op's record cannot appear.
//      A steward's feed also leaves out what they hid: that stays under moderation;
//  SF2 every item is a real record: a post, a neighbor who joined, an event. Nothing is suggested,
//      ranked, promoted or made up, and the order is time alone;
//  SF3 an event is shown under "Coming up" until it ends, soonest first; a cancelled one is not;
//  SF4 land, outlines, trees and places are never in the feed;
//  SF5 a person waiting for a steward sees the co-op's name and that they are waiting, no more;
//  SF6 pages follow (time, id), so a post is neither skipped nor repeated when two share a moment;
//  SF7 a page may end on any kind of item, and the next one goes on from there. Only an address
//      this feed can have made is read;
//  TH1 thanks are one per member per post, given or taken back by that member alone, never on their
//      own post, a hidden one, or across a block;
//  TH2 a reader sees how many active members gave thanks and whether they did, never a list of names;
//  TH3 thanks are kept outside the co-op record, so a well-liked post never uses up its room.
import { growth } from './second-neighbor.mjs';
import { memberView, membership } from './network.mjs';
import { DomainError } from './domain-error.mjs';
import { nextStep } from './next-step.mjs';
import { joinPolicy } from './join-policy.mjs';
import { inviteMessage, inviteWays, shareLink } from './neighbor-invite.mjs';

export const FEED_PAGE = 20;
export const JOINED_DAYS = 30;
export const LATEST_REPLIES = 3;
/** The parts of a co-op record the feed reads: no map layers, plans or money (SF4). */
export const FEED_KEYS = Object.freeze(['id', 'name', 'region', 'visibility', 'link', 'joinPolicy', 'createdAt', 'ownerId', 'members', 'blocks', 'projects', 'updates', 'comments', 'events', 'parcels', 'fieldDesigns', 'helpers', 'helpRequests', 'operatorRestriction', 'openParts']);
const LISTS = ['members', 'projects', 'updates', 'comments', 'events', 'parcels', 'fieldDesigns', 'helpers', 'helpRequests', 'blocks', 'audit', 'lots', 'settlements', 'retirements', 'allocations', 'agreements', 'evidence', 'tasks', 'proposals', 'partnerships', 'careActions'];

/** The record cut down to `keys`, with the empty lists memberView expects. */
export function slimState(state, keys = FEED_KEYS) {
  const out = Object.fromEntries(LISTS.map((key) => [key, []]));
  for (const key of keys) if (state[key] !== undefined && state[key] !== null) out[key] = state[key];
  return out;
}
const joinedAt = (member) => member.approvedAt ?? member.joinedAt;
const newer = (a, b) => b.at - a.at || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0);

/** TH1: the post this person may thank, or a refusal. */
export function requireThankable(state, userId, updateId) {
  if (!membership(state, userId)) throw new DomainError('Active co-op membership is required.', 403);
  if (state.visibility === 'archived') throw new DomainError('This co-op is archived.');
  const post = (state.updates ?? []).find((u) => u.id === updateId);
  const blocked = (state.blocks ?? []).some((b) => (b.userId === userId && b.blockedUserId === post?.createdBy) || (b.blockedUserId === userId && b.userId === post?.createdBy));
  if (!post || post.hidden || blocked) throw new DomainError('That post is not available.', 404);
  if (post.createdBy === userId) throw new DomainError('Thanks are for a neighbor’s post.');
  return post;
}

/** TH2: counts for posts, from rows of { post_id, user_id }. */
export function thanksFor(state, userId, rows) {
  const active = new Set((state.members ?? []).filter((m) => m.status === 'active').map((m) => m.userId));
  const out = {};
  for (const row of rows) {
    if (!active.has(row.user_id)) continue;
    const entry = (out[row.post_id] ??= { count: 0, you: false });
    entry.count++;
    if (row.user_id === userId) entry.you = true;
  }
  return out;
}

/** The co-op card, with the words a member may send (IV2, WJ2, WJ3 in lib/neighbor-invite.mjs). */
function coopCard(view, version, origin, policy) {
  const me = view.members.find((m) => m.isYou);
  const steward = me?.role === 'steward';
  const ways = inviteWays(view, { steward });
  return {
    id: view.id,
    name: view.name,
    region: view.region ?? '',
    visibility: view.visibility,
    status: 'active',
    steward,
    version,
    memberCount: view.members.filter((m) => m.status === 'active').length,
    waiting: steward ? view.members.filter((m) => m.status === 'pending').length : 0,
    invite: {
      ...ways,
      ...(ways.publicPage && !view.operatorRestriction
        ? { message: inviteMessage({ coopName: view.name, link: shareLink(origin, view), kind: 'public', policy }) }
        : {}),
    },
  };
}

function postItem(view, post) {
  const replies = view.comments.filter((c) => c.updateId === post.id && !c.hidden && !c.blocked).sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1));
  const mine = view.members.find((m) => m.isYou)?.id === post.authorMemberId;
  return {
    kind: 'post', id: post.id, at: post.createdAt, coopId: view.id, coopName: view.name,
    author: post.author, authorMemberId: post.authorMemberId ?? null, isYou: mine,
    text: post.text, visibility: post.visibility, project: view.projects.find((p) => p.id === post.projectId)?.name ?? '',
    replies: replies.length,
    latest: replies.slice(-LATEST_REPLIES).map((c) => ({ id: c.id, author: c.author, text: c.text, createdAt: c.createdAt, isYou: !!c.isYou })),
    thanks: 0, thanked: false,
    ...(post.photo ? { photo: post.photo } : {}),
  };
}

/**
 * One page of Home. `rows` are { state, version, plan } for co-ops this person has any membership in.
 * `plan` is the co-op's landscape plan as it is now, read only to tell which parts still count (SN6).
 * @param {{ state: any, version: number, plan: { slug: string, version: string } | null }[]} rows
 * @param {{ userId: string, origin: string, now?: number, before?: number|null, beforeId?: string|null, limit?: number }} options
 */
export function homeFeed(rows, { userId, origin, now = Date.now(), before = null, beforeId = null, limit = FEED_PAGE }) {
  const items = [], coming = [], coops = [];
  let step = null;
  for (const { state, version, plan } of rows) {
    if (!membership(state, userId)) {
      const mine = (state.members ?? []).find((m) => m.userId === userId);
      if (mine?.status === 'pending' && state.visibility !== 'archived')
        coops.push({ id: state.id, name: state.name, region: '', visibility: state.visibility, status: 'pending', steward: false, version, memberCount: 0, waiting: 0, invite: { invitation: false, publicPage: false, askSteward: false } });   // SF5
      continue;
    }
    const view = memberView(slimState(state), userId).state;
    coops.push(coopCard(view, version, origin, joinPolicy(state)));
    for (const post of view.updates) if (!post.hidden && !post.blocked) items.push(postItem(view, post));
    const blocked = new Set(view.blocks.map((b) => b.memberId));
    const since = joinedAt(view.members.find((m) => m.isYou));
    for (const member of view.members)
      if (!member.isYou && member.status === 'active' && !blocked.has(member.id) && joinedAt(member) > since && now - joinedAt(member) < JOINED_DAYS * 86_400_000)
        items.push({ kind: 'joined', id: member.id, at: joinedAt(member), coopId: view.id, coopName: view.name, author: member.name, authorMemberId: member.id });
    // SN3 (lib/second-neighbor.mjs)
    for (const { title, ...grown } of growth(state, view, { userId, now, plan }))
      if (now - grown.at < JOINED_DAYS * 86_400_000) items.push({ ...grown, id: `${view.id}/${grown.id}`, coopId: view.id, coopName: view.name, words: title });
    for (const event of view.events)
      if (!event.hidden && !event.blocked && event.status === 'scheduled' && event.endsAt > now)
        coming.push({ id: event.id, coopId: view.id, coopName: view.name, title: event.title, summary: event.summary, startsAt: event.startsAt, endsAt: event.endsAt, timeZone: event.timeZone, meetingDetails: event.meetingDetails ?? '', capacity: event.capacity ?? 0, goingCount: event.goingCount, yourResponse: event.yourResponse });
    if (!step && view.visibility !== 'archived') {
      // a neighbor who joined is already an item, so the step is what to do next
      const next = nextStep(view, { steward: coops.at(-1).steward, now, greeted: () => true });
      if (next) step = { id: next.id, tab: next.tab, title: next.title, detail: next.detail, button: next.button, coopId: view.id, coopName: view.name };
    }
  }
  const older = items.sort(newer).filter((item) => before === null || item.at < before || (item.at === before && beforeId !== null && item.id < beforeId));
  const page = older.slice(0, limit), last = page.at(-1);
  return {
    items: page,
    coming: before === null ? coming.sort((a, b) => a.startsAt - b.startsAt || (a.id < b.id ? -1 : 1)).slice(0, 10) : [],
    coops,
    step: before === null ? step : null,
    next: older.length > limit ? { before: last.at, beforeId: last.id } : null,
  };
}

/** Put the thanks on a page. `rows` are { post_id, user_id } for the page's posts. */
export function withThanks(feed, states, userId, rows) {
  const counts = new Map(states.map((state) => [state.id, thanksFor(state, userId, rows)]));
  return { ...feed, items: feed.items.map((item) => {
    const t = item.kind === 'post' ? counts.get(item.coopId)?.[item.id] : null;
    return t ? { ...item, thanks: t.count, thanked: t.you } : item;
  }) };
}

/** SF7: what an item can be called: a post or a member, or what grew in a co-op (lib/second-neighbor.mjs). */
const ITEM_ID = /^[0-9a-f-]{36}(?:\/(?:part-[0-9a-f-]{36}|grew-\d{1,4}))?$/;
/** Read the page address. Throws a plain refusal when it is not one this feed made (SF6, SF7). */
export function feedPage(params) {
  const raw = params.get('before'), beforeId = params.get('beforeId');
  if (raw === null) {
    if (beforeId !== null) throw new DomainError('Invalid page.');
    return { before: null, beforeId: null };
  }
  const before = Number(raw);
  if (!/^\d{1,16}$/.test(raw) || !Number.isSafeInteger(before) || (beforeId !== null && !ITEM_ID.test(beforeId))) throw new DomainError('Invalid page.');
  return { before, beforeId };
}

/** The photo of a post this reader may see, or null. `userId` may be null for the public page. */
export function visiblePhoto(state, userId, updateId, publicUpdates) {
  const post = (state.updates ?? []).find((u) => u.id === updateId);
  if (!post?.photo) return null;
  if (userId && membership(state, userId)) {
    const seen = memberView(slimState(state), userId).state.updates.some((u) => u.id === updateId);
    return seen ? post.photo : null;
  }
  return state.visibility === 'public' && !state.operatorRestriction && publicUpdates().some((u) => u.id === updateId) ? post.photo : null;
}
