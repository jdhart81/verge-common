// What the "Make it last" screen shows one member, worked out from that member's view of the
// co-op (memberView). The screen draws this and nothing else. Invariants (tests in
// tests/local-helpers-view.test.mjs):
//  MS1 the screen always carries the notice that the member hires a helper directly, and helpers
//      are ordered by kind, then name. Nothing else orders them;
//  MS2 members see reviewed helpers. A suggestion waiting for review is shown apart, and a
//      steward is offered the review only for one another member suggested (LH2);
//  MS3 "I asked" offers only the land the viewer recorded (LH4);
//  MS4 a contact link is built only from the listing's public details and carries nothing else:
//      no plan, no parcel, no member (LH5);
//  MS5 an empty directory says which helpers a co-op usually needs first. It names kinds, never
//      a business.
//  MS6 the crew is five seats, one per kind a co-op usually needs. A seat is filled only by a
//      reviewed helper; a suggestion that is waiting fills nothing. Progress counts real records;
//  MS7 the next step names a kind of helper, never a business. A seat with several helpers shows
//      how many, not one of them, so the screen never puts one helper ahead of another (LH3).
import { HELPER_KINDS, HELPER_KIND_LABELS, HELPER_NOTICE, HELP_STATUSES } from './local-helpers.mjs';

export const FIRST_KINDS = Object.freeze(['land_trust', 'forester', 'conservation_district', 'attorney', 'surveyor']);
export const HELP_STATUS_LABELS = Object.freeze({ asked: 'Asked', in_touch: 'In touch', hired: 'Hired', closed: 'Closed' });
export const FIRST_KIND_REASONS = Object.freeze({
  land_trust: 'holds and looks after an easement',
  forester: 'writes the plan a woodlot needs and confirms its care',
  conservation_district: 'knows the cost-share programs for planting',
  attorney: 'records an easement or covenant on the deed',
  surveyor: 'marks the lines an easement describes',
});

const byName = (a, b) => (a.name.toLowerCase() < b.name.toLowerCase() ? -1 : a.name.toLowerCase() > b.name.toLowerCase() ? 1 : a.id < b.id ? -1 : 1);
const host = (url) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } };

const article = (word) => (/^[aeiou]/i.test(word) ? 'an' : 'a');
const initials = (name) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((word) => word[0].toUpperCase()).join('');

// MS4: links from public details only.
export function contactLinks(helper) {
  const links = [];
  if (helper?.website) links.push({ kind: 'website', label: host(helper.website) || 'Website', href: helper.website });
  if (helper?.email) links.push({ kind: 'email', label: helper.email, href: `mailto:${helper.email}` });
  if (helper?.phone) links.push({ kind: 'phone', label: helper.phone, href: `tel:${helper.phone.replace(/[^0-9+]/g, '')}` });
  return links;
}

/** Everything the screen needs for this viewer. `view` is memberView(...).state. */
export function helpersScreen(view, { steward = false } = {}) {
  const all = view?.helpers ?? [];
  const card = (helper) => ({ ...helper, contact: contactLinks(helper), sourceHost: host(helper.sourceUrl) });
  const listed = all.filter((helper) => helper.status === 'reviewed');
  const groups = HELPER_KINDS                                                       // MS1
    .map((kind) => ({ kind, label: HELPER_KIND_LABELS[kind], helpers: listed.filter((helper) => helper.kind === kind).sort(byName).map(card) }))
    .filter((group) => group.helpers.length);
  const waiting = all.filter((helper) => helper.status === 'submitted').sort(byName)
    .map((helper) => ({ ...card(helper), canReview: steward && helper.mine !== true })); // MS2
  const helpersById = new Map(all.map((helper) => [helper.id, helper]));
  const myParcels = (view?.parcels ?? []).filter((parcel) => parcel.mine === true && parcel.status !== 'withdrawn')
    .map((parcel) => ({ id: parcel.id, name: parcel.name || 'Unnamed land' }));     // MS3
  const parcelNames = new Map((view?.parcels ?? []).map((parcel) => [parcel.id, parcel.name || 'Unnamed land']));
  const requests = (view?.helpRequests ?? []).slice().sort((a, b) => b.updatedAt - a.updatedAt).map((request) => {
    const helper = helpersById.get(request.helperId);
    return {
      id: request.id, status: request.status, statusLabel: HELP_STATUS_LABELS[request.status] ?? request.status, about: request.about ?? '',
      helperName: helper?.name ?? 'A helper no longer listed', kindLabel: helper ? HELPER_KIND_LABELS[helper.kind] : '',
      parcelName: request.parcelId ? parcelNames.get(request.parcelId) ?? 'Land no longer listed' : '',
      contact: helper ? contactLinks(helper) : [], updatedAt: request.updatedAt,
    };
  });
  // MS6: five seats, filled by reviewed helpers only.
  const crew = FIRST_KINDS.map((kind) => {
    const names = listed.filter((helper) => helper.kind === kind).sort(byName).map((helper) => helper.name);
    const label = HELPER_KIND_LABELS[kind];
    return { kind, label, reason: FIRST_KIND_REASONS[kind], filled: names.length > 0, count: names.length,
      badge: names.length === 1 ? initials(names[0]) : names.length ? String(names.length) : '',          // MS7
      caption: names.length === 1 ? names[0] : names.length ? `${names.length} listed` : 'Open seat' };
  });
  // MS7: one next step, about a kind of helper.
  const askedKinds = new Set((view?.helpRequests ?? []).map((request) => helpersById.get(request.helperId)?.kind).filter(Boolean));
  const open = crew.find((seat) => !seat.filled);
  const unasked = crew.find((seat) => seat.filled && !askedKinds.has(seat.kind));
  const lower = (seat) => seat.label.toLowerCase();
  const nextStep = open
    ? { action: 'fill', kind: open.kind, title: `Find ${article(lower(open))} ${lower(open)}`, detail: `${article(lower(open)) === 'an' ? 'An' : 'A'} ${lower(open)} ${open.reason}.`, button: 'Add one' }
    : unasked
      ? { action: 'ask', kind: unasked.kind, title: `Talk to ${article(lower(unasked))} ${lower(unasked)} about your land`, detail: 'Contact them yourself, then note here that you asked.', button: 'See who is listed' }
      : null;
  return {
    notice: HELPER_NOTICE,
    crew, seatsFilled: crew.filter((seat) => seat.filled).length, seatsTotal: crew.length, nextStep,
    others: groups.filter((group) => !FIRST_KINDS.includes(group.kind)),
    groups, waiting, requests, myParcels,
    statuses: HELP_STATUSES.map((status) => ({ status, label: HELP_STATUS_LABELS[status] })),
    kinds: HELPER_KINDS.map((kind) => ({ kind, label: HELPER_KIND_LABELS[kind] })),
    empty: !listed.length,
    firstKinds: FIRST_KINDS.filter((kind) => !listed.some((helper) => helper.kind === kind))  // MS5
      .map((kind) => ({ kind, label: HELPER_KIND_LABELS[kind], reason: FIRST_KIND_REASONS[kind] })),
  };
}
