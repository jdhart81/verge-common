// One next step for a member, shown under the living picture. Invariants (tests in
// tests/next-step.test.mjs):
//  NS1 there is one step or none, and it is read from the co-op's records in a fixed order: for
//      a steward, a waiting request to join (NL4); then, right after joining a public co-op,
//      inviting the neighbors next to your land (WJ1); then a first place when the co-op has none, your land, its outline, a first plan for it, a second
//      neighbor, then the crew;
//  WJ1 a member who became active in a public co-op within JUST_JOINED_MS, has land of their own
//      in it, and has not yet opened "Bring in a neighbor" in this browser, is offered it as their
//      next step. A new member with no land yet adds it first (the short start, NL5, which also
//      takes a sketch kept from the try page, VG2). A founder who just started a public co-op for
//      their place with their own land is offered it too (GS5): they are the first to invite.
//      Following it opens the card; nothing is recorded;
//  NS2 a step names a kind of thing to do. It never names a business or a place, and it names a
//      person in one case only: a fellow member who has just joined (NS6);
//  NS6 when a neighbor joins, the members already there are told, by the member name every member
//      sees in the list. It shows for JUST_JOINED_MS or until followed in this browser, never to
//      someone about themselves, about a member who joined first, or about someone they blocked;
//  NS7 a member who kept a woods sketch for land that is not part of the co-op's corridor is
//      offered to add it, where the woodland tools are on (SL1 in lib/shared-land.mjs);
//  NS3 an archived co-op has no next step;
//  NS4 a step only opens a tab. Following it changes nothing by itself;
//  NS5 a step never opens a screen the member cannot finish: land is recorded under a place, so
//      the land step waits until the co-op has one, and the plan step waits for an outline.
import { helpersScreen } from './local-helpers-view.mjs';
import { drawnRing } from './shared-land.mjs';

export const JUST_JOINED_MS = 3 * 86_400_000;
export const INVITE_STEP = Object.freeze({ id: 'invite', tab: 'members', title: 'Invite the neighbors next to your land', detail: 'A corridor grows from one piece of land to the next. Send the co-op\u2019s link to the people beside you yourself; nothing is sent for you.', button: 'Bring in a neighbor' });

/** WJ1: whether this viewer has just joined a public co-op. */
export function justJoined(view, { now = Date.now() } = {}) {
  if (view?.visibility !== 'public') return false;
  const me = (view.members ?? []).find((member) => member.isYou === true);
  if (me?.status !== 'active') return false;
  // their own land first: the invite names the sides of it the corridor runs past (WJ4)
  if (!(view.parcels ?? []).some((parcel) => parcel?.mine === true && parcel.status !== 'withdrawn')) return false;
  const since = me.approvedAt ?? me.joinedAt;
  return Number.isFinite(since) && now - since >= 0 && now - since < JUST_JOINED_MS;
}

const joinedAt = (member) => member?.approvedAt ?? member?.joinedAt;
/** NS6: the newest member who joined after this viewer and whom this browser has not greeted. */
export function newNeighbor(view, { now = Date.now(), greeted = () => false } = {}) {
  const members = view?.members ?? [];
  const mine = joinedAt(members.find((member) => member.isYou === true && member.status === 'active'));
  if (!Number.isFinite(mine)) return null;
  const blocked = new Set((view.blocks ?? []).map((block) => block.memberId));
  return (
    members
      .filter((member) => member.isYou === false && member.status === 'active' && member.name && !blocked.has(member.id))
      .filter((member) => joinedAt(member) > mine && now - joinedAt(member) >= 0 && now - joinedAt(member) < JUST_JOINED_MS)
      .filter((member) => !greeted(member.id))
      .sort((a, b) => joinedAt(b) - joinedAt(a))[0] ?? null
  );
}

/** NS7: this member's own drawn land with a kept woods sketch, outside the corridor project. */
export function woodsToAdd(view) {
  const kinds = new Map((view?.projects ?? []).map((project) => [project.id, project.kind]));
  const sketched = new Set((view?.fieldDesigns ?? []).filter((design) => design.kind === 'woods-corridor').map((design) => design.parcelId));
  return (view?.parcels ?? []).filter((parcel) => parcel.mine === true && sketched.has(parcel.id) && kinds.has(parcel.projectId) && kinds.get(parcel.projectId) !== 'woodland' && drawnRing(parcel));
}

/**
 * @typedef {{ steward?: boolean, isOwner?: boolean, now?: number, inviteOpened?: boolean, woodland?: boolean, greeted?: (memberId: string) => boolean }} StepOptions
 */
/**
 * The step for this viewer. `view` is memberView(...).state. `inviteOpened` is whether this
 * browser has already shown the member "Bring in a neighbor" in this co-op (WJ1); `greeted` says
 * whether it has greeted a member (NS6); `woodland` whether the corridor tools are on (NS7).
 * @param {any} view
 * @param {StepOptions} [options]
 */
// `isOwner` is still accepted from callers; since GS5 a founder is treated like any new member here.
export function nextStep(view, { steward = false, isOwner: _isOwner = false, now = Date.now(), inviteOpened = false, woodland = false, greeted = () => false } = {}) {
  if (!view || view.visibility === 'archived') return null;                        // NS3
  // NL4: someone is waiting. A steward answers a request to join before anything else.
  if (steward && (view.members ?? []).some((member) => member.status === 'pending'))
    return { id: 'request', tab: 'members', title: 'Answer a request to join', detail: 'A neighbor has asked to join. Until a steward approves, they see nothing of the co-op.', button: 'See the request' };
  // NS6: the moment a co-op becomes one. It comes before asking for yet another neighbor.
  const neighbor = newNeighbor(view, { now, greeted });
  if (neighbor)
    return { id: 'welcome', tab: 'community', memberId: neighbor.id, title: `${neighbor.name} joined your co-op`, detail: 'Say hello, and ask if they would like to show their land on the co-op map next to yours.', button: 'Say hello' };
  if (!inviteOpened && justJoined(view, { now })) return { ...INVITE_STEP };   // WJ1
  const land = (view.parcels ?? []).filter((parcel) => parcel.mine === true && parcel.status !== 'withdrawn');
  if (!land.length) {
    if (!(view.projects ?? []).length)                                               // NS5
      return { id: 'project', tab: 'projects', title: 'Name the place', detail: 'A hedge, a woodland or a field you want to care for. Your land is recorded under it.', button: 'Start a project' };
    return { id: 'land', tab: 'parcels', title: 'Add your land', detail: 'Describe it or draw it. Only you and your stewards see it.', button: 'Add my land' };
  }
  const drawn = (parcel) => (parcel.boundaries ?? []).some((boundary) => boundary.status !== 'rejected' && boundary.geometry?.coordinates?.[0]);
  if (!land.some(drawn))
    return { id: 'outline', tab: 'monitoring', title: 'Draw your land', detail: 'Mark its edges on a map. A plan is drawn inside that outline.', button: 'Draw my land' };
  const mine = new Set(land.map((parcel) => parcel.id));
  if (!(view.fieldDesigns ?? []).some((design) => mine.has(design.parcelId)))
    return { id: 'plan', tab: 'design', title: 'Plan your land', detail: 'See ready sketches for your woods, field or yard, and keep the one you like.', button: 'Plan my land' };
  const neighbors = (view.members ?? []).filter((member) => member.status === 'active').length;
  if (neighbors < 2) return { id: 'neighbor', tab: 'members', title: 'Invite a neighbor', detail: 'A co-op starts with two. One more piece of land is where a corridor begins.', button: 'Invite someone' };
  if (woodland && woodsToAdd(view).length)                                             // NS7
    return { id: 'woods', tab: 'woodland', title: 'Add your woods to the corridor', detail: 'You kept a sketch for woods that are not part of the co-op\u2019s corridor yet. Adding them commits you to nothing.', button: 'Add my woods' };
  const crew = helpersScreen(view, { steward }).nextStep;
  if (crew) return { id: `crew-${crew.action}`, tab: 'helpers', title: crew.title, detail: crew.detail, button: 'Open the crew' };
  return null;
}

// NS6: this browser remembers who it has greeted, by member id. A convenience only.
const greetedKey = (coopId) => `vergecommon:greeted:${coopId}`;
const greetedIds = (storage, coopId) => {
  try {
    return String(storage?.getItem(greetedKey(coopId)) ?? '').split(',').filter(Boolean);
  } catch {
    return [];
  }
};
/** @returns {(memberId: string) => boolean} */
export const wasGreeted = (storage, coopId) => (memberId) => greetedIds(storage, coopId).includes(memberId);
export function markGreeted(storage, coopId, memberId) {
  try {
    storage?.setItem(greetedKey(coopId), [...new Set([...greetedIds(storage, coopId), memberId])].slice(-50).join(','));
  } catch {
    // nothing to do: the step shows again next time
  }
}

// WJ1: this browser remembers that it showed a member "Bring in a neighbor" in a co-op. A
// convenience only: storage may be missing or throw, and then the step simply shows again.
const openedKey = (coopId) => `vergecommon:invite-opened:${coopId}`;
export function inviteOpened(storage, coopId) {
  try {
    return !!coopId && storage?.getItem(openedKey(coopId)) === '1';
  } catch {
    return false;
  }
}
export function markInviteOpened(storage, coopId) {
  try {
    if (coopId) storage?.setItem(openedKey(coopId), '1');
  } catch {
    // nothing to do: the step shows again next time
  }
}
/** The browser's local storage, or null where it is missing or refused. */
export function localStore() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}
