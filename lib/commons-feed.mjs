// What anyone can see before joining: the public posts, coming events and new co-ops of every public
// co-op, newest first. Pure; tests in tests/commons-feed.test.mjs; see docs/OPEN_DOOR.md.
//  CF1 nothing new is made public. Each co-op's part is publicWorkspace's own answer, the one its
//      public page shows, so a members' post, a hidden post, or a post waiting for moderation
//      cannot appear. A private, archived or restricted co-op, or one whose profile waits for
//      moderation, adds nothing;
//  CF2 no person is named or counted, and no land, place on a map or meeting place is given;
//  CF3 every item is a real record, and the order is time alone. Nothing is ranked or made up;
//  CF4 an event shows until it ends, soonest first. A cancelled one does not;
//  CF5 one busy co-op does not fill the page: at most PER_COOP posts from each.
import { publicWorkspace } from './network.mjs';

export const COMMONS_LIMIT = 20;
export const PER_COOP = 5;
const newer = (a, b) => b.at - a.at || (a.id < b.id ? 1 : -1);

/** @param {any[]} states whole co-op records @param {{ now?: number, limit?: number }} [options] */
export function commonsFeed(states, { now = Date.now(), limit = COMMONS_LIMIT } = {}) {
  const items = [], coming = [];
  for (const state of states) {
    if (state?.visibility !== 'public' || state.operatorRestriction) continue;
    const seen = publicWorkspace(state);
    if (seen.name !== state.name) continue; // the profile waits for moderation
    const from = { coopId: seen.id, coopName: seen.name, region: seen.region };
    items.push(...seen.updates.map((u) => ({ kind: 'post', id: u.id, at: u.createdAt, ...from, text: u.text, ...(u.photo ? { photo: { alt: u.photo.alt ?? '' } } : {}) })).sort(newer).slice(0, PER_COOP));
    if (Number.isFinite(state.createdAt)) items.push({ kind: 'coop', id: seen.id, at: state.createdAt, ...from, text: seen.summary });
    for (const e of seen.events) if (e.status === 'scheduled' && e.endsAt > now) coming.push({ id: e.id, ...from, title: e.title, summary: e.summary, startsAt: e.startsAt, endsAt: e.endsAt, timeZone: e.timeZone });
  }
  return { items: items.sort(newer).slice(0, limit), coming: coming.sort((a, b) => a.startsAt - b.startsAt || (a.id < b.id ? -1 : 1)).slice(0, 6) };
}
