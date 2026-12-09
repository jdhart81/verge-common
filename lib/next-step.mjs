// One next step for a member, shown under the living picture. Invariants (tests in
// tests/next-step.test.mjs):
//  NS1 there is one step or none, and it is read from the co-op's records in a fixed order: for
//      a steward, a waiting request to join (NL4); then a first place when the co-op has none, your land, its outline, a first plan for it, a second
//      neighbor, then the crew;
//  NS2 a step names a kind of thing to do. It never names a person, a business or a place;
//  NS3 an archived co-op has no next step;
//  NS4 a step only opens a tab. Following it changes nothing by itself;
//  NS5 a step never opens a screen the member cannot finish: land is recorded under a place, so
//      the land step waits until the co-op has one, and the plan step waits for an outline.
import { helpersScreen } from './local-helpers-view.mjs';

/** The step for this viewer. `view` is memberView(...).state. */
export function nextStep(view, { steward = false } = {}) {
  if (!view || view.visibility === 'archived') return null;                        // NS3
  // NL4: someone is waiting. A steward answers a request to join before anything else.
  if (steward && (view.members ?? []).some((member) => member.status === 'pending'))
    return { id: 'request', tab: 'members', title: 'Answer a request to join', detail: 'A neighbor has asked to join. Until a steward approves, they see nothing of the co-op.', button: 'See the request' };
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
