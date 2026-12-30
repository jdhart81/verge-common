// A co-op's living valley: the first drawing of its own valley, what its members add to it, and the
// page it can take to its town (docs/LIVING_VALLEY.md). Invariants (tests in tests/living-valley.test.mjs):
//  LV1 a steward starts it by naming a place in the valley, and can clear it. What is kept is the
//      place rounded to about a kilometre and, when it was one, the name of the town. Members and
//      visitors never see the place;
//  LV2 what an owner knows about their own ground (KINDS) can be marked by them alone, on land they
//      recorded and inside its outline. There is no free text;
//  LV3 a mark is seen as its land is: by its owner and the stewards. Where it lies is never shown to
//      anyone else. How many there are of a kind is told only from three owners who said yes to
//      showing their part (OP7 in lib/open-part.mjs);
//  LV4 a mark goes when its land goes;
//  LV5 the town page is open to people outside the co-op only while a steward has opened it. It
//      names no owner, no land and no place of a mark, and says whether the plan behind it was
//      reviewed;
//  LV6 nothing here is consent, protects ground, or asks anyone to pay.
import { drawnRing } from './shared-land.mjs';
import { shownParts } from './open-part.mjs';
import { askPlace } from './valley-maker.mjs';

export const KINDS = Object.freeze({
  oldtrees: { one: 'Old trees', single: 'place with old trees', many: 'places with old trees' },
  wet: { one: 'Wet ground or a spring', single: 'wet place or spring', many: 'wet places or springs' },
  crossing: { one: 'A culvert or bridge', single: 'culvert or bridge', many: 'culverts or bridges' },
  trail: { one: 'A trail people use', single: 'trail people use', many: 'trails people use' },
  leave: { one: 'Leave this place out', single: 'place to leave out', many: 'places to leave out' },
});
export const MARK_LIMITS = Object.freeze({ perLand: 20, perWorkspace: 1000 });

/** LV1. Changes `s`. */
export function startLivingValley(s, payload, { fail, now }) {
  if (payload?.clear === true) { delete s.livingValley; return; }
  let place;
  try { place = askPlace(payload?.place); } catch (e) { fail(e.message, e.status); }
  const town = typeof payload.town === 'string' ? payload.town.trim().slice(0, 60) : '';
  s.livingValley = { place, at: now, ...(town ? { town } : {}) };
}

/** AN3 (docs/FRONT_DOOR.md): the area a co-op's map opens on, to a tenth of a degree, which is about ten
 * kilometres: no more than the town its founder named tells anyone. Changes `s`. */
export function setMapArea(s, place, { fail }) {
  if (!Array.isArray(place) || place.length !== 2 || !place.every(Number.isFinite) || Math.abs(place[0]) > 180 || Math.abs(place[1]) > 85) fail('Say where the map should open.');
  s.mapArea = place.map((v) => Math.round(v * 10) / 10);
}
const within = (ring, [x, y]) => {
  let is = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i++) { const [a, b] = ring[i], [c, d] = ring[j]; if (b > y !== d > y && x < ((c - a) * (y - b)) / (d - b) + a) is = !is; }
  return is;
};
/** LV2. Changes `s`. */
export function setValleyMark(s, userId, p, { fail, id, now }) {
  const marks = s.valleyMarks ?? [];
  if (p.remove) {
    const mark = marks.find((m) => m.id === p.remove), land = mark && s.parcels.find((x) => x.id === mark.parcelId);
    if (!land || land.createdBy !== userId) fail('That mark is not yours.', 404);
    s.valleyMarks = marks.filter((m) => m !== mark);
    if (!s.valleyMarks.length) delete s.valleyMarks;
    return;
  }
  const land = (s.parcels ?? []).find((x) => x.id === p.parcelId), ring = land && drawnRing(land);
  if (!land || land.createdBy !== userId) fail('You can mark only land you recorded.', 403);
  if (land.status === 'withdrawn' || !ring) fail('Draw this land first.', 409);
  if (!Object.hasOwn(KINDS, p.kind ?? '')) fail('Choose what you know about the place.');
  if (!Array.isArray(p.place) || p.place.length !== 2 || !p.place.every(Number.isFinite) || !within(ring, p.place)) fail('Tap a place inside your own land.');
  if (marks.filter((m) => m.parcelId === land.id).length >= MARK_LIMITS.perLand) fail(`One piece of land can have ${MARK_LIMITS.perLand} marks.`, 429);
  if (marks.length >= MARK_LIMITS.perWorkspace) fail('This co-op has reached its limit of marks.', 429);
  s.valleyMarks = [...marks, { id, parcelId: land.id, kind: p.kind, place: p.place.map((v) => Math.round(v * 1e5) / 1e5), at: now }];
}
/** LV4: call when land goes. Changes `s`. */
export function dropValleyMarks(s, gone) {
  if (!Array.isArray(s.valleyMarks)) return;
  s.valleyMarks = s.valleyMarks.filter((m) => !gone(m.parcelId));
  if (!s.valleyMarks.length) delete s.valleyMarks;
}
/** LV5. Changes `s`. */
export function openTownPage(s, open, { fail, now }) {
  if (typeof open !== 'boolean') fail('Say whether to open it.');
  if (open) s.townPage = { at: now }; else delete s.townPage;
}
/** LV3: how many marks of each kind, on land whose owners said yes, or none below three of them. */
export function knownTogether(s, plan) {
  const lands = new Set(shownParts(s, plan).parts.map((x) => x.parcelId));
  return Object.keys(KINDS).map((kind) => ({ kind, count: (s.valleyMarks ?? []).filter((m) => m.kind === kind && lands.has(m.parcelId)).length })).filter((k) => k.count);
}
