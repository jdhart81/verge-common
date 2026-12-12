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
//  NS2 a step names a kind of thing to do. It never names a person, a business or a place;
//  NS3 an archived co-op has no next step;
//  NS4 a step only opens a tab. Following it changes nothing by itself;
//  NS5 a step never opens a screen the member cannot finish: land is recorded under a place, so
//      the land step waits until the co-op has one, and the plan step waits for an outline.
import { helpersScreen } from './local-helpers-view.mjs';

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

/**
 * The step for this viewer. `view` is memberView(...).state. `inviteOpened` is whether this
 * browser has already shown the member "Bring in a neighbor" in this co-op (WJ1).
 */
// `isOwner` is still accepted from callers; since GS5 a founder is treated like any new member here.
export function nextStep(view, { steward = false, isOwner: _isOwner = false, now = Date.now(), inviteOpened = false } = {}) {
  if (!view || view.visibility === 'archived') return null;                        // NS3
  // NL4: someone is waiting. A steward answers a request to join before anything else.
  if (steward && (view.members ?? []).some((member) => member.status === 'pending'))
    return { id: 'request', tab: 'members', title: 'Answer a request to join', detail: 'A neighbor has asked to join. Until a steward approves, they see nothing of the co-op.', button: 'See the request' };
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
  const crew = helpersScreen(view, { steward }).nextStep;
  if (crew) return { id: `crew-${crew.action}`, tab: 'helpers', title: crew.title, detail: crew.detail, button: 'Open the crew' };
  return null;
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
