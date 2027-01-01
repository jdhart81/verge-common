// From one neighbor to the next (docs/GROWTH.md, "The second neighbor"). Pure; tests in
// tests/second-neighbor.test.mjs. Invariants:
//  SN1 a co-op's short link opens its landscape for a person in a browser, with one thing to do:
//      add their land. The phone apps that are out read where the link leads, so they, and anything
//      else that is not a person's browser, are still sent to the public page (VL4);
//  SN2 progress is told from the first neighbor. Below three it uses only how many members a co-op
//      has, which its public page already says. It never says or hints how many added a part;
//  SN3 a steward hears who added a part, because a steward sees the part anyway (OP4). Everyone else
//      hears only that the landscape grew, at the numbers in MILESTONES, never below three, with no
//      name or size, and not before the day after. Nobody is told of their own part;
//  SN4 what a town reads on the page made for it has a way to ask for the full plan. It is an email
//      the person sends themselves, and it names no price;
//  SN6 the number told is never more than the landscape page itself counts: a part that is out of date
//      (OP6 in lib/open-part.mjs) is in neither, and without the co-op's plan nothing is told.
import { isCurrent, OPEN_PART_LIMITS } from './open-part.mjs';

export const TOGETHER_FROM = OPEN_PART_LIMITS.shownFrom;
export const MILESTONES = Object.freeze([3, 5, 10, 25, 50, 100]);
const DAY = 86_400_000;
const THEN = 'Your parts show together once three neighbors have added one.';

/** SN1: whether a request for a link is a person's browser opening a page. */
export const opensLandscape = (headers) => headers?.['sec-fetch-dest'] === 'document' && headers?.['sec-fetch-mode'] === 'navigate';
export const invitedPath = (coopId) => `/landscape/?coop=${encodeURIComponent(coopId)}&invited=1`;

/**
 * SN2: how far a co-op is from being seen together.
 * @param {{ members: number, together: unknown, plain?: boolean }} input `plain` where there is no drawing, so there are no parts
 * @returns {{ of: number, here: number, words: string } | null}
 */
export function progress({ members, together, plain = false }) {
  if (together || !(members >= 1)) return null;
  const here = Math.min(TOGETHER_FROM, members), left = TOGETHER_FROM - here;
  if (left > 0) return { of: TOGETHER_FROM, here, words: `${here} of ${TOGETHER_FROM} neighbors. ${left === 1 ? 'One' : left} more to go. ${plain ? 'Three neighbors make a real start.' : THEN}` };
  return plain ? null : { of: TOGETHER_FROM, here, words: `${members} neighbors are here. ${THEN}` };
}

/**
 * SN3, SN6: what grew, for one member. `view` is memberView's answer for them; `state` is read only for the parts.
 * @param {any} state @param {any} view
 * @param {{ userId: string, now: number, plan?: { slug: string, version: string } | null }} options `plan` is the co-op's plan as it is now
 */
export function growth(state, view, { userId, now, plan = null }) {
  const parts = Array.isArray(state.openParts) ? state.openParts : [], me = view.members.find((m) => m.isYou);
  if (!parts.length || !me || me.status !== 'active' || view.visibility === 'archived') return [];
  const owner = new Map((state.parcels ?? []).filter((p) => p.status !== 'withdrawn').map((p) => [p.id, p.createdBy])), latest = new Map();
  // A steward hears that a part was added, which stays true. A number has to hold now (SN6).
  for (const part of me.role === 'steward' ? parts : parts.filter((x) => isCurrent(state, x, plan))) { const who = owner.get(part.parcelId); if (who) latest.set(who, Math.max(latest.get(who) ?? 0, part.at)); }
  const since = me.approvedAt ?? me.joinedAt, out = [];
  if (me.role === 'steward') {
    const people = new Map((state.members ?? []).map((m) => [m.userId, m.id])), blocked = new Set(view.blocks.map((b) => b.memberId));
    for (const [who, at] of latest) {
      const member = view.members.find((m) => m.id === people.get(who));
      if (who !== userId && member?.status === 'active' && !blocked.has(member.id)) out.push({ kind: 'part', id: `part-${member.id}`, at, author: member.name, authorMemberId: member.id, title: `${member.name} added a part` });
    }
    return out;
  }
  const times = [...latest.values()].sort((a, b) => a - b);
  for (const count of MILESTONES) {
    if (times.length < count) break;
    const at = (Math.floor(times[count - 1] / DAY) + 1) * DAY;                       // not before the day after
    if (at <= now && at > since) out.push({ kind: 'grew', id: `grew-${count}`, at, author: '', authorMemberId: '', title: `Your landscape grew: ${count} neighbors have added a part` });
  }
  return out;
}

/** SN4 @param {{ title: string, place: string }} plan */
export function askForPlan(contact, plan, coopName) {
  return `mailto:${contact}?subject=${encodeURIComponent(`The full landscape plan: ${plan.title}`)}&body=${encodeURIComponent(`We read the page of ${coopName} about ${plan.place} and would like to talk about a full, reviewed plan.\n\nTown or organization:\nWhat we hope for:\nHow to reach us:\n`)}`;
}
