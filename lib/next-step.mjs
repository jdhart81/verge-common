// One next step for a member, shown under the living picture. Invariants (tests in
// tests/next-step.test.mjs):
//  NS1 there is one step or none, and it is read from the co-op's records in a fixed order: your
//      land, a second neighbour, a first project, then the crew;
//  NS2 a step names a kind of thing to do. It never names a person, a business or a place;
//  NS3 an archived co-op has no next step;
//  NS4 a step only opens a tab. Following it changes nothing by itself.
import { helpersScreen } from './local-helpers-view.mjs';

/** The step for this viewer. `view` is memberView(...).state. */
export function nextStep(view, { steward = false } = {}) {
  if (!view || view.visibility === 'archived') return null;                        // NS3
  const mine = (view.parcels ?? []).some((parcel) => parcel.mine === true && parcel.status !== 'withdrawn');
  if (!mine) return { id: 'land', tab: 'parcels', title: 'Add your land', detail: 'Describe it or draw it. Only you and your stewards see it.', button: 'Add my land' };
  const neighbours = (view.members ?? []).filter((member) => member.status === 'active').length;
  if (neighbours < 2) return { id: 'neighbour', tab: 'members', title: 'Invite a neighbour', detail: 'A co-op starts with two. One more piece of land is where a corridor begins.', button: 'Invite someone' };
  if (!(view.projects ?? []).length) return { id: 'project', tab: 'projects', title: 'Start your first project', detail: 'A hedge, a woodland or a field to restore. Pick one place to begin.', button: 'Start a project' };
  const crew = helpersScreen(view, { steward }).nextStep;
  if (crew) return { id: `crew-${crew.action}`, tab: 'helpers', title: crew.title, detail: crew.detail, button: 'Open the crew' };
  return null;
}
