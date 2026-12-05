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
  return {
    notice: HELPER_NOTICE,
    groups, waiting, requests, myParcels,
    statuses: HELP_STATUSES.map((status) => ({ status, label: HELP_STATUS_LABELS[status] })),
    kinds: HELPER_KINDS.map((kind) => ({ kind, label: HELPER_KIND_LABELS[kind] })),
    empty: !listed.length,
    firstKinds: FIRST_KINDS.filter((kind) => !listed.some((helper) => helper.kind === kind))  // MS5
      .map((kind) => ({ kind, label: HELPER_KIND_LABELS[kind], reason: FIRST_KIND_REASONS[kind] })),
  };
}
