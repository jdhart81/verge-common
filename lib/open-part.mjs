// The part of a valley plan an owner is open to adding, kept with their land (docs/PICK_YOUR_PART.md).
// Invariants (tests in tests/open-part.test.mjs):
//  OP1 it is the owner's word that they are open to it, and nothing more. It protects no ground,
//      is not consent, and changes no corridor check, plan, share or payment;
//  OP2 only the member who recorded the land can add, change or take back its part, and only while
//      the land has an outline and was not withdrawn. Taking it back always works;
//  OP3 which pieces there are and how big they are is worked out by the server from the reviewed
//      plan and the outline. A size a sender claims is never read, and a choice that did not come
//      through the server's own route is refused;
//  OP4 a part is seen as its land is: by its owner and the stewards. Other members, and visitors to
//      a public co-op, learn how many neighbors have added one and the acres together, both only
//      from three neighbors on, so no single owner's choice can be read from them;
//  OP5 it goes when the land is withdrawn or the member's account is erased;
//  OP7 an owner may say yes to showing it: then its shape, never a name, is on the co-op's model and
//      may go into the plan for the town. It is a yes of its own, asked after the part is added and
//      never assumed, and it can be taken back at any time. Shapes are shown to anyone but the
//      stewards only from three such neighbors on;
//  OP6 it is marked out of date when the outline or the plan has changed since, and is then in no
//      total until the owner picks again.
import { drawnRing } from './shared-land.mjs';

export const OPEN_PART_LIMITS = Object.freeze({ perWorkspace: 2000, shownFrom: 3 });
export const OPEN_PART_NOTE = 'This says you are open to it. It binds you to nothing and protects nothing by itself, and you can change it or take it back at any time.';

const outlineOf = (parcel) => (drawnRing(parcel) ? (parcel.boundaries.at(-1)?.id ?? null) : null);

/** OP1 to OP3. Changes `s`. `made` is what the server worked out, or null when it did not. */
export function setOpenPart(s, userId, parcelId, take, made, { fail, id, now }) {
  const parcel = (s.parcels ?? []).find((x) => x.id === parcelId);
  if (!parcel) fail('Land not found.', 404);
  if (parcel.createdBy !== userId) fail('Only the member who recorded this land can choose its part.', 403);
  const others = (s.openParts ?? []).filter((x) => x.parcelId !== parcel.id);
  if (take === true) {
    if (others.length === (s.openParts ?? []).length) fail('No part is added for this land.', 404);
    s.openParts = others;
    if (!others.length) delete s.openParts;
    return;
  }
  if (parcel.status === 'withdrawn') fail('This land was withdrawn from the co-op.', 409);
  const outline = outlineOf(parcel);
  if (!outline) fail('Draw this land first.', 409);
  if (!made || made.outline !== outline || !made.picks?.length) fail('Choose your part on the landscape page.', 409);
  if (others.length >= OPEN_PART_LIMITS.perWorkspace) fail('This co-op has reached its limit of added parts.', 429);
  const had = (s.openParts ?? []).find((x) => x.parcelId === parcel.id);
  s.openParts = [...others, { id, parcelId: parcel.id, outline, plan: made.plan, version: made.version, picks: made.picks, areaM2: made.areaM2, ofM2: made.ofM2, at: now, ...(had?.shown ? { shown: had.shown } : {}) }];
}

/** OP7. Changes `s`. */
export function showOpenPart(s, userId, parcelId, show, { fail, now }) {
  const parcel = (s.parcels ?? []).find((x) => x.id === parcelId), part = (s.openParts ?? []).find((x) => x.parcelId === parcelId);
  if (!parcel || !part) fail('No part is added for this land.', 404);
  if (parcel.createdBy !== userId) fail('Only the member who recorded this land can choose that.', 403);
  if (typeof show !== 'boolean') fail('Say yes or no.');
  if (show) part.shown = now; else delete part.shown;
}
/** OP7: the current parts their owners agreed to show, or none below three neighbors. */
export function shownParts(s, plan) {
  const parts = (s.openParts ?? []).filter((x) => x.shown && isCurrent(s, x, plan));
  const owners = new Set(parts.map((x) => s.parcels.find((p) => p.id === x.parcelId).createdBy));
  return owners.size < OPEN_PART_LIMITS.shownFrom ? { neighbors: 0, parts: [] } : { neighbors: owners.size, parts };
}

/** OP5: call when land goes. Changes `s`. */
export function dropOpenParts(s, gone) {
  if (!Array.isArray(s.openParts)) return;
  s.openParts = s.openParts.filter((x) => !gone(x.parcelId));
  if (!s.openParts.length) delete s.openParts;
}

/** OP6 */
export function isCurrent(s, part, plan) {
  const parcel = (s.parcels ?? []).find((x) => x.id === part.parcelId);
  return !!parcel && outlineOf(parcel) === part.outline && plan?.slug === part.plan && plan?.version === part.version;
}

/** OP4: what everyone may know, or null below three neighbors. */
export function partsTogether(s, plan) {
  const current = (s.openParts ?? []).filter((x) => isCurrent(s, x, plan));
  const owners = new Set(current.map((x) => s.parcels.find((p) => p.id === x.parcelId).createdBy));
  if (owners.size < OPEN_PART_LIMITS.shownFrom) return null;
  return { neighbors: owners.size, areaM2: current.reduce((t, x) => t + x.areaM2, 0) };
}
