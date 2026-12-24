// Land and the co-op around it: how a member's woods reach the co-op's corridor, and which
// outlines other members may see. A walk through the site as two new neighbors (24 December 2026)
// found that woods added through the short start never reached the corridor, that nobody could see
// two pieces of land side by side, and that the name of a member's land reached every member.
// Invariants (tests in tests/shared-land.test.mjs):
//  SL1 woods go to the co-op's one shared corridor project, never to a project of their own. The
//      first woodland project that is not cancelled or completed is used; one is made only when
//      there is none;
//  SL2 a shared project never carries the name of anyone's land: its name is fixed here;
//  SL3 only the member who recorded the land can move it, and moving it is not consent. Consent
//      is still recorded and reviewed on its own (LC1 to LC3, CP3);
//  SL4 nothing is lost by moving. If another record ties the land to its present project, the
//      move is refused with the reason. The project the short start made for that land alone is
//      removed only when nothing at all refers to it;
//  SL5 an outline is shown to other members only after its owner chooses that, one piece at a
//      time, and the owner can stop at any time, also while the co-op is paused. Nobody else,
//      a steward included, can choose it for them;
//  SL6 what other members receive for a shared piece is its outline and whether it is woods:
//      no name, reference, owner, area record or id. The co-op's history still says who changed
//      their choice, so the screen says that people may work out whose it is. For the rest they learn one count. Land of a
//      member who has blocked the viewer, or whom the viewer has blocked, is only counted;
//  SL7 stewards see what they already saw (every record, to review it), and nothing more.

export const CORRIDOR_PROJECT = Object.freeze({
  name: 'Our woodland corridor',
  summary: 'The woods our members want to join into one corridor that grows old, one piece of land at a time.',
});
export const FIELDS_PROJECT = Object.freeze({
  name: 'Our fields, yards and hedges',
  summary: 'The fields, yards and hedges our members care for.',
});
export const sharedRegion = (region) => {
  const text = String(region ?? '').trim();
  return text && text !== 'Not set yet' ? text.slice(0, 120) : 'Across the co-op';
};

const open = (project) => !['cancelled', 'completed'].includes(project?.status);

/** SL1: the co-op's shared project for woods, or for fields and yards; undefined when none. */
export function sharedProject(projects, land = 'woods') {
  const list = (Array.isArray(projects) ? projects : []).filter(open);
  return land === 'woods'
    ? list.find((project) => project.kind === 'woodland')
    : list.find((project) => project.kind === 'landscape' && project.name === FIELDS_PROJECT.name);
}

/** The latest outline of a parcel that is not withdrawn or rejected, or null. */
export function drawnRing(parcel) {
  if (!parcel || parcel.status === 'withdrawn') return null;
  const boundary = (parcel.boundaries ?? []).at(-1);
  const ring = boundary?.status === 'rejected' ? null : boundary?.geometry?.coordinates?.[0];
  return Array.isArray(ring) && ring.length >= 4 ? ring : null;
}

/**
 * SL1 to SL4: move a member's own woods into the shared corridor project. Changes `s`.
 * `newProject` makes the project when there is none; `fail(message, status)` throws.
 */
export function moveWoodsToCorridor(s, userId, parcelId, { newProject, fail }) {
  const parcel = (s.parcels ?? []).find((x) => x.id === parcelId);
  if (!parcel) fail('Record not found.', 404);
  if (parcel.createdBy !== userId) fail('Only the member who recorded this land can add it to the corridor.', 403);
  if (parcel.status === 'withdrawn') fail('This land was withdrawn from the co-op.');
  const from = (s.projects ?? []).find((x) => x.id === parcel.projectId);
  if (from?.kind === 'woodland') fail('This land is already part of the corridor project.', 409);
  // SL4: a record that names both the land and its present project would lose its meaning
  for (const [key, records] of Object.entries(s)) {
    if (!Array.isArray(records) || ['parcels', 'projects', 'audit'].includes(key)) continue;
    if (records.some((r) => r?.projectId === parcel.projectId && JSON.stringify(r).includes(parcel.id)))
      fail('Other records tie this land to its present project, so it cannot be moved. Ask a steward to look at those records first.', 409);
  }
  const target = sharedProject(s.projects) ?? newProject();
  parcel.projectId = target.id;
  if (from && soloProject(s, from)) s.projects = s.projects.filter((x) => x !== from);
  return target;
}

/** SL4: whether a project was made by the short start for one piece of land and nothing uses it. */
function soloProject(s, project) {
  if (project.kind !== 'landscape' || project.status !== 'proposed' || project.visibility !== 'members') return false;
  if (project.summary !== `Care for ${project.name}.`) return false;
  return !Object.entries(s).some(
    ([key, records]) =>
      !['projects', 'audit'].includes(key) && records && typeof records === 'object' && JSON.stringify(records).includes(project.id),
  );
}

/** SL5: the owner's choice for one piece of land. Changes `s`. */
export function setOutlineShared(s, userId, parcelId, shared, { fail }) {
  const parcel = (s.parcels ?? []).find((x) => x.id === parcelId);
  if (!parcel) fail('Record not found.', 404);
  if (parcel.createdBy !== userId) fail('Only the member who recorded this land can choose who sees its outline.', 403);
  if (typeof shared !== 'boolean') fail('Choose whether other members see this outline.');
  if (!shared) {
    delete parcel.outlineShared;
    return;
  }
  if (!drawnRing(parcel)) fail('Draw this land first.');
  parcel.outlineShared = true;
}

/**
 * SL6, SL7: what one viewer learns about the co-op's land beyond the records they already hold.
 * `blocked(owner)` says whether the viewer and that owner have blocked each other.
 */
export function sharedLandView(s, userId, { steward = false, blocked = () => false } = {}) {
  const kinds = new Map((s.projects ?? []).map((project) => [project.id, project.kind]));
  const drawn = (s.parcels ?? []).filter(drawnRing);
  const others = [];
  let hidden = 0;
  if (!steward)
    for (const parcel of drawn) {
      if (parcel.createdBy === userId) continue;
      if (parcel.outlineShared === true && !blocked(parcel.createdBy))
        others.push({ ring: drawnRing(parcel).map(([x, y]) => [x, y]), woods: kinds.get(parcel.projectId) === 'woodland' });
      else hidden += 1;
    }
  return { total: drawn.length, hidden, others };
}

/** SL3: this member's own drawn land that is not in the corridor project yet. */
export function landOutsideCorridor(view) {
  const kinds = new Map((view?.projects ?? []).map((project) => [project.id, project.kind]));
  return (view?.parcels ?? [])
    .filter((parcel) => parcel.mine === true && drawnRing(parcel) && kinds.get(parcel.projectId) !== 'woodland')
    .map((parcel) => ({ id: parcel.id, name: parcel.name || 'my land' }));
}
